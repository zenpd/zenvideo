"""
ZenVideo Studio API: app URL + transcript -> drafted script -> human review -> recorded, rendered, checked video.

Jobs live in build/studio/<id>/ (job.json, job.log, transcript.txt, demo.yaml, en/final.mp4 ...), so the dashboard
survives restarts. Only one recording runs at a time. Takes record a hidden browser by default (Settings ->
recording mode 'background'); 'screen' mode runs the app full screen and captures the monitor.
"""

import asyncio
import datetime
import json
import logging
import os
import re
import shutil
import subprocess
import tempfile
import threading
import time
import traceback
from typing import Literal
import uuid
from pathlib import Path

import yaml
from fastapi import APIRouter, HTTPException, Request
from fastapi.responses import FileResponse
from pydantic import BaseModel, Field
from sse_starlette.sse import EventSourceResponse

from demo import media
from demo.draft import DraftError, azure_config, draft_script, scan_app
from demo.script import ScriptError, load
from demo.tts import timing_available, whisper_model_path

ROOT = Path(__file__).resolve().parent.parent
JOBS_DIR = ROOT / "build" / "studio"
TRASH_DIR = JOBS_DIR / ".trash"
ARCHIVE_RETENTION_DAYS = 30
MUSIC_DIR = ROOT / "music"
STAGES = ["script", "review", "narration", "recording", "render", "check"]
FILES = {"final.mp4": "en/final.mp4", "final.srt": "en/final.srt", "poster.jpg": "poster.jpg", "demo.yaml": "demo.yaml"}
# Pitch decks made inside a video job before decks became the PPT skill's (ppt/); still downloadable.
LEGACY_DECK = re.compile(r"deck(-[a-z-]+)?\.pptx")

router = APIRouter(prefix="/api/studio")
_lock = threading.RLock()
_production = threading.Lock()
_jobs: dict[str, dict] = {}
_archived: dict[str, dict] = {}
_logs: dict[str, list[str]] = {}
_archive_expiry_timers: dict[str, threading.Timer] = {}
_logger = logging.getLogger(__name__)


def _now() -> str:
    return datetime.datetime.now().isoformat(timespec="seconds")


def _dir(job_id: str) -> Path:
    return JOBS_DIR / job_id


def _archive_timestamp(job: dict) -> datetime.datetime:
    archived_at = datetime.datetime.fromisoformat(job["archived_at"])
    return archived_at.astimezone() if archived_at.tzinfo is None else archived_at


def _archive_seconds_left(job: dict) -> float:
    expires_at = _archive_timestamp(job) + datetime.timedelta(days=ARCHIVE_RETENTION_DAYS)
    return (expires_at - datetime.datetime.now().astimezone()).total_seconds()


def _archive_days_left(job: dict) -> int:
    seconds_left = _archive_seconds_left(job)
    if seconds_left <= 0:
        return 0
    return max(1, int((seconds_left + 86399) // 86400))


def _schedule_archive_expiry(job_id: str, delay: float) -> None:
    timer = threading.Timer(max(0, delay), lambda: _expire_archived_job(job_id, timer))
    timer.daemon = True
    _archive_expiry_timers[job_id] = timer
    timer.start()


def _expire_archived_job(job_id: str, timer: threading.Timer) -> None:
    with _lock:
        if _archive_expiry_timers.get(job_id) is not timer:
            return
        job = _archived.get(job_id)
        if job is None:
            _archive_expiry_timers.pop(job_id, None)
            return
        seconds_left = _archive_seconds_left(job)
        if seconds_left > 0:
            _schedule_archive_expiry(job_id, seconds_left)
            return
        archive_path = TRASH_DIR / job_id
        if not archive_path.exists():
            _archived.pop(job_id, None)
            _archive_expiry_timers.pop(job_id, None)
            return
        try:
            shutil.rmtree(archive_path)
        except OSError:
            _logger.exception("Could not permanently remove expired archived job %s", job_id)
            _schedule_archive_expiry(job_id, 3600)
            return
        _archived.pop(job_id, None)
        _archive_expiry_timers.pop(job_id, None)


def _save(job: dict) -> None:
    job["updated"] = _now()
    (_dir(job["id"]) / "job.json").write_text(json.dumps(job, indent=2), encoding="utf-8")


def _update(job_id: str, **fields) -> dict:
    with _lock:
        job = _jobs[job_id]
        job.update(fields)
        _save(job)
        return job


def _stage(job_id: str, name: str, status: str) -> None:
    with _lock:
        job = _jobs[job_id]
        st = job["stages"][name]
        st["status"] = status
        st["started" if status == "running" else "ended"] = _now()
        if status == "running":
            job["stage"], job["progress"] = name, 0.0
        _save(job)


def _log(job_id: str, msg: str) -> None:
    line = f"[{datetime.datetime.now():%H:%M:%S}] {msg}"
    with _lock:
        _logs.setdefault(job_id, []).append(line)
    with open(_dir(job_id) / "job.log", "a", encoding="utf-8") as f:
        f.write(line + "\n")


def _load_jobs() -> None:
    JOBS_DIR.mkdir(parents=True, exist_ok=True)
    if TRASH_DIR.exists():
        for archived_path in TRASH_DIR.iterdir():
            if not archived_path.is_dir() or not (archived_path / "job.json").is_file():
                continue
            job = json.loads((archived_path / "job.json").read_text(encoding="utf-8"))
            try:
                archived_at = _archive_timestamp(job)
            except (KeyError, TypeError, ValueError):
                archived_at = datetime.datetime.fromtimestamp(archived_path.stat().st_mtime).astimezone()
            normalized_archived_at = archived_at.isoformat(timespec="seconds")
            if job.get("archived_at") != normalized_archived_at:
                job["archived_at"] = normalized_archived_at
                (archived_path / "job.json").write_text(json.dumps(job, indent=2), encoding="utf-8")
            seconds_left = _archive_seconds_left(job)
            if seconds_left <= 0:
                try:
                    shutil.rmtree(archived_path)
                except OSError:
                    _logger.exception("Could not permanently remove expired archived job %s", job["id"])
                    _archived[job["id"]] = job
                    _schedule_archive_expiry(job["id"], 3600)
                continue
            _archived[job["id"]] = job
            _schedule_archive_expiry(job["id"], seconds_left)
    for f in JOBS_DIR.glob("*/job.json"):
        job = json.loads(f.read_text(encoding="utf-8"))
        if job["status"] in ("drafting", "queued", "producing"):
            job["status"], job["error"] = "failed", "Interrupted: the server was restarted while this job was running."
            for st in job["stages"].values():
                if st["status"] == "running":
                    st["status"] = "failed"
            _save(job)
        _jobs[job["id"]] = job
        log_file = f.parent / "job.log"
        _logs[job["id"]] = log_file.read_text(encoding="utf-8").splitlines() if log_file.exists() else []


_load_jobs()


# ── helpers ──────────────────────────────────────────────────────────────────

_voices: list[dict] | None = None


def _voice_list() -> list[dict]:
    global _voices
    if _voices is None:
        from demo.tts import _get_kokoro
        accents = {"a": "US", "b": "UK"}
        _voices = [{"id": v, "label": f"{v.split('_', 1)[1].title()} ({accents.get(v[0], v[0])}, "
                                      f"{'female' if v[1:2] == 'f' else 'male'})"}
                   for v in sorted(_get_kokoro().get_voices()) if "_" in v]
    return _voices


def _summary(job_id: str) -> dict:
    """Segments + actions of the current script for the review screen."""
    path = _dir(job_id) / "demo.yaml"
    if not path.exists():
        return {}
    try:
        with tempfile.TemporaryDirectory() as td:
            demo = load(path, build_dir=td)
    except ScriptError as e:
        return {"error": str(e)}
    segs, words = [], 0
    for s in demo.segments:
        text = s.say.get(demo.languages[0], "") if s.say else ""
        words += len(text.split())
        segs.append({
            "index": s.index, "id": s.id, "say": text, "silent": s.silent,
            "actions": [{"kind": a.kind, "label": a.describe(), "where": a.where, "at_word": next(iter(a.at_word.values()), None),
                         "until_word": next(iter(a.until_word.values()), None)} for a in s.actions],
        })
    return {"segments": segs, "actions": sum(len(s["actions"]) for s in segs), "estimated_seconds": round(words / 150 * 60)}


def _poster(job_id: str) -> None:
    video = _dir(job_id) / "en" / "final.mp4"
    dur = media.duration(video)
    media.run_ffmpeg(["-ss", f"{min(dur * 0.3, dur - 1):.2f}", "-i", video, "-frames:v", "1", "-vf", "scale=640:-2",
                      "-q:v", "3", _dir(job_id) / "poster.jpg"])


def _fail(job_id: str, stage: str, exc: Exception) -> None:
    msg = str(exc).strip() or exc.__class__.__name__
    _log(job_id, f"ERROR: {msg}")
    _log(job_id, traceback.format_exc().strip().splitlines()[-1])
    _stage(job_id, stage, "failed")
    _update(job_id, status="failed", error=msg.splitlines()[0][:500])


# ── workers ──────────────────────────────────────────────────────────────────

def _draft_worker(job_id: str) -> None:
    job = _jobs[job_id]
    _stage(job_id, "script", "running")
    try:
        transcript = (_dir(job_id) / "transcript.txt").read_text(encoding="utf-8")
        draft_script(job["url"], transcript, job["options"], _dir(job_id) / "demo.yaml", lambda m: _log(job_id, m))
        _stage(job_id, "script", "done")
        _stage(job_id, "review", "running")
        _update(job_id, status="review", error=None)
        _log(job_id, "Waiting for review: check the steps, then start recording.")
    except Exception as e:
        _fail(job_id, "script", e)


def _production_worker(job_id: str) -> None:
    _update(job_id, status="queued")
    if not _production.acquire(blocking=False):
        _log(job_id, "Another video is recording - this one will start when it finishes.")
        _production.acquire()
    stage = "narration"
    try:
        _update(job_id, status="producing", error=None)
        demo = load(_dir(job_id) / "demo.yaml", build_dir=_dir(job_id))
        demo.capture = _settings()["recording_mode"]
        _update(job_id, recording_mode=demo.capture)
        lang = demo.languages[0]
        log = lambda m: _log(job_id, m)  # noqa: E731
        prog = lambda p: _update(job_id, progress=round(min(max(p, 0.0), 1.0), 3))  # noqa: E731

        from demo.check import run_check
        from demo.record import run_record
        from demo.render import run_render
        from demo.tts import run_tts
        for stage, fn in (("narration", run_tts), ("recording", run_record), ("render", run_render)):
            _stage(job_id, stage, "running")
            fn(demo, lang, log=log, progress=prog)
            _stage(job_id, stage, "done")

        stage = "check"
        _stage(job_id, stage, "running")
        passed = run_check(demo, lang, log=log)
        check = json.loads((demo.lang_dir(lang) / "check.json").read_text(encoding="utf-8"))
        _stage(job_id, stage, "done" if passed else "failed")
        _poster(job_id)
        render = json.loads((demo.lang_dir(lang) / "render.json").read_text(encoding="utf-8"))
        _update(job_id, status="done" if passed else "failed", check=check, duration=round(render["duration"], 1),
                progress=1.0, error=None if passed else "The sync check failed - see the results below.")
    except Exception as e:
        _fail(job_id, stage, e)
    finally:
        _production.release()


# ── API ──────────────────────────────────────────────────────────────────────

class CheckUrl(BaseModel):
    url: str


class NewJob(BaseModel):
    url: str
    transcript: str = Field(min_length=20)
    title: str = ""
    voice: str = "af_sky"
    speed: float = Field(1.1, ge=0.5, le=2.0)
    music: str = ""
    zoom: bool = True
    burn_subtitles: bool = True
    highlight_words: bool = True


class ScriptBody(BaseModel):
    yaml: str


SETTINGS_FILE = JOBS_DIR / "settings.json"
DEFAULT_SETTINGS = {"monthly_minutes_target": 30, "recording_mode": "background"}


class SettingsBody(BaseModel):
    monthly_minutes_target: int | None = Field(None, ge=1, le=10000)
    recording_mode: Literal["background", "screen"] | None = None


def _settings() -> dict:
    try:
        return {**DEFAULT_SETTINGS, **json.loads(SETTINGS_FILE.read_text(encoding="utf-8"))}
    except (OSError, ValueError):
        return dict(DEFAULT_SETTINGS)


@router.get("/settings")
def get_settings():
    return _settings()


@router.put("/settings")
def put_settings(body: SettingsBody):
    data = {**_settings(), **body.model_dump(exclude_none=True)}
    SETTINGS_FILE.write_text(json.dumps(data, indent=2), encoding="utf-8")
    return data


@router.get("/options")
def options():
    return {
        "voices": _voice_list(),
        "music": [{"id": p.name, "label": p.stem.replace("-", " ").replace("_", " ").title()}
                  for p in sorted(MUSIC_DIR.glob("*.mp3"))],
        "azure_configured": azure_config() is not None,
        "whisper_installed": whisper_model_path() is not None,
        "word_timing": "exact" if timing_available() else ("whisper" if whisper_model_path() else "estimated"),
        "sample_transcript": (ROOT / "demo" / "examples" / "p2p_transcript.txt").read_text(encoding="utf-8"),
        "defaults": NewJob(url="https://x", transcript="x" * 20).model_dump(exclude={"url", "transcript"}),
    }


@router.post("/check-url")
def check_url(body: CheckUrl):
    t0 = time.perf_counter()
    try:
        scan = scan_app(body.url.strip())
    except Exception as e:
        raise HTTPException(400, f"Could not open the app: {str(e).splitlines()[0]}")
    return {"title": scan.get("title"), "nav": scan["nav"], "pages": len(scan["pages"]),
            "seconds": round(time.perf_counter() - t0, 1)}


@router.get("/jobs")
def list_jobs():
    with _lock:
        return sorted(_jobs.values(), key=lambda j: j["created"], reverse=True)


@router.get("/archive")
def list_archived_jobs():
    with _lock:
        return [
            {**job, "retention_days_left": _archive_days_left(job)}
            for job in sorted(_archived.values(), key=lambda j: j.get("archived_at", j["created"]), reverse=True)
        ]


@router.post("/jobs")
def create_job(body: NewJob):
    url = body.url.strip()
    if not re.match(r"^https?://", url):
        raise HTTPException(422, "The app URL must start with http:// or https://")
    job_id = datetime.datetime.now().strftime("%Y%m%d-%H%M%S-") + uuid.uuid4().hex[:4]
    _dir(job_id).mkdir(parents=True)
    (_dir(job_id) / "transcript.txt").write_text(body.transcript, encoding="utf-8")
    opts = body.model_dump(exclude={"url", "transcript"})
    if opts["music"]:
        music = (MUSIC_DIR / opts["music"]).resolve()
        if music.parent != MUSIC_DIR.resolve() or not music.exists():
            raise HTTPException(422, "Unknown background music track")
        opts["music"] = str(music)
    job = {
        "id": job_id, "title": body.title.strip() or "Untitled video", "url": url, "created": _now(),
        "status": "drafting", "stage": "script", "progress": 0.0, "error": None, "options": opts,
        "stages": {s: {"status": "pending"} for s in STAGES}, "duration": None, "check": None,
        "transcript_words": len(body.transcript.split()),
    }
    with _lock:
        _jobs[job_id] = job
        _logs[job_id] = []
        _save(job)
    _log(job_id, f"Job created for {url}")
    threading.Thread(target=_draft_worker, args=(job_id,), daemon=True).start()
    return job


def _get(job_id: str) -> dict:
    with _lock:
        if job_id not in _jobs:
            raise HTTPException(404, "No such job")
        return _jobs[job_id]


@router.get("/jobs/{job_id}")
def get_job(job_id: str):
    job = dict(_get(job_id))
    path = _dir(job_id) / "demo.yaml"
    job["script"] = path.read_text(encoding="utf-8") if path.exists() else None
    job["summary"] = _summary(job_id)
    job["files"] = {name: (_dir(job_id) / rel).exists() for name, rel in FILES.items()}
    job["legacy_decks"] = sorted(f.name for f in (_dir(job_id) / "en").glob("deck*.pptx") if LEGACY_DECK.fullmatch(f.name))
    if job["status"] in ("review", "failed", "queued") or not job.get("recording_mode"):
        job["recording_mode"] = _settings()["recording_mode"]   # what the next take will use
    return job


@router.put("/jobs/{job_id}/script")
def save_script(job_id: str, body: ScriptBody):
    job = _get(job_id)
    if job["status"] != "review":
        raise HTTPException(409, "The script can only be edited while the job is waiting for review")
    try:
        yaml.safe_load(body.yaml)
        with tempfile.TemporaryDirectory() as td:
            tmp = Path(td) / "demo.yaml"
            tmp.write_text(body.yaml, encoding="utf-8")
            load(tmp, build_dir=td)
    except (yaml.YAMLError, ScriptError) as e:
        raise HTTPException(422, str(e))
    (_dir(job_id) / "demo.yaml").write_text(body.yaml, encoding="utf-8")
    _log(job_id, "Script edited during review")
    return get_job(job_id)


@router.post("/jobs/{job_id}/approve")
def approve(job_id: str):
    job = _get(job_id)
    if job["status"] != "review":
        raise HTTPException(409, "Only a job waiting for review can be started")
    _stage(job_id, "review", "done")
    for s in ("narration", "recording", "render", "check"):
        job["stages"][s] = {"status": "pending"}
    threading.Thread(target=_production_worker, args=(job_id,), daemon=True).start()
    return get_job(job_id)


@router.post("/jobs/{job_id}/retry")
def retry(job_id: str):
    job = _get(job_id)
    if job["status"] not in ("failed", "done"):
        raise HTTPException(409, "Only a finished or failed job can be recorded again")
    if job["stages"]["script"]["status"] != "done":
        for s in STAGES:
            job["stages"][s] = {"status": "pending"}
        _update(job_id, status="drafting", error=None)
        threading.Thread(target=_draft_worker, args=(job_id,), daemon=True).start()
    else:
        for s in ("review", "narration", "recording", "render", "check"):
            job["stages"][s] = {"status": "pending"}
        _stage(job_id, "review", "running")
        _update(job_id, status="review", error=None)
    return get_job(job_id)


@router.post("/jobs/{job_id}/redraft")
def redraft(job_id: str):
    job = _get(job_id)
    if job["status"] not in ("review", "failed"):
        raise HTTPException(409, "Only a job in review or a failed job can be redrafted")
    for s in STAGES:
        job["stages"][s] = {"status": "pending"}
    _update(job_id, status="drafting", error=None, check=None)
    _log(job_id, "Redrafting the script")
    threading.Thread(target=_draft_worker, args=(job_id,), daemon=True).start()
    return get_job(job_id)


@router.get("/jobs/{job_id}/narration")
def job_narration(job_id: str):
    """What the video says: the narration as spoken (the script's segments, stage directions already removed),
    parts separated by '---'. Other skills (e.g. the PPT skill's pitch deck) build on it."""
    job = _get(job_id)
    narration = ""
    try:
        demo = load(_dir(job_id) / "demo.yaml", build_dir=_dir(job_id))
        lang = demo.languages[0]
        narration = "\n\n---\n\n".join(s.say[lang] for s in demo.segments if s.say.get(lang))
    except Exception:  # noqa: BLE001 - no usable script yet: fall back to the transcript the user gave
        pass
    transcript = _dir(job_id) / "transcript.txt"
    if not narration and transcript.exists():
        narration = transcript.read_text(encoding="utf-8")
    if not narration.strip():
        raise HTTPException(404, "This video has no narration yet")
    return {"id": job_id, "title": job["title"], "url": job["url"], "status": job["status"], "narration": narration}


@router.delete("/jobs/{job_id}")
def delete_job(job_id: str):
    with _lock:
        job = _get(job_id)
        if job["status"] in ("drafting", "queued", "producing"):
            raise HTTPException(409, "This job is still running")
        TRASH_DIR.mkdir(parents=True, exist_ok=True)
        archive_path = TRASH_DIR / job_id
        if archive_path.exists():
            raise HTTPException(409, "This video is already in the archive")
        previous_archived_at = job.get("archived_at")
        job["archived_at"] = datetime.datetime.now().astimezone().isoformat(timespec="seconds")
        _save(job)
        try:
            os.replace(_dir(job_id), archive_path)
        except OSError as e:
            if previous_archived_at is None:
                job.pop("archived_at", None)
            else:
                job["archived_at"] = previous_archived_at
            _save(job)
            _logger.exception("Could not archive job %s", job_id)
            raise HTTPException(500, "Could not move this video to the archive") from e
        _jobs.pop(job_id, None)
        _logs.pop(job_id, None)
        _archived[job_id] = job
        _schedule_archive_expiry(job_id, _archive_seconds_left(job))
    return {"archived": job_id}


@router.post("/jobs/{job_id}/restore")
def restore_deleted_job(job_id: str):
    with _lock:
        trash_path = TRASH_DIR / job_id
        if job_id not in _archived or not trash_path.is_dir():
            raise HTTPException(404, "No archived video with this ID")
        job_path = _dir(job_id)
        if job_path.exists():
            raise HTTPException(409, "A video with this ID already exists")
        os.replace(trash_path, job_path)
        try:
            job = json.loads((job_path / "job.json").read_text(encoding="utf-8"))
            job.pop("archived_at", None)
            (job_path / "job.json").write_text(json.dumps(job, indent=2), encoding="utf-8")
        except (OSError, ValueError) as e:
            os.replace(job_path, trash_path)
            _logger.exception("Could not restore archived job %s", job_id)
            raise HTTPException(500, "Could not restore this video") from e
        timer = _archive_expiry_timers.pop(job_id, None)
        if timer:
            timer.cancel()
        _jobs[job_id] = job
        _archived.pop(job_id, None)
        log_file = job_path / "job.log"
        _logs[job_id] = log_file.read_text(encoding="utf-8").splitlines() if log_file.exists() else []
    return get_job(job_id)


@router.delete("/archive/{job_id}")
def permanently_delete_archived_job(job_id: str):
    with _lock:
        archive_path = TRASH_DIR / job_id
        if job_id not in _archived or not archive_path.is_dir():
            raise HTTPException(404, "No archived video with this ID")
        try:
            shutil.rmtree(archive_path)
        except OSError as e:
            _logger.exception("Could not permanently delete archived job %s", job_id)
            raise HTTPException(500, "Could not permanently delete this video") from e
        _archived.pop(job_id, None)
        timer = _archive_expiry_timers.pop(job_id, None)
        if timer:
            timer.cancel()
    return {"permanently_deleted": job_id}


@router.get("/jobs/{job_id}/files/{name}")
def job_file(job_id: str, name: str):
    _get(job_id)
    if name not in FILES and not LEGACY_DECK.fullmatch(name):
        raise HTTPException(404, "Unknown file")
    path = _dir(job_id) / FILES.get(name, f"en/{name}")
    if not path.exists():
        raise HTTPException(404, "Not generated yet")
    return FileResponse(path, filename=None if name == "poster.jpg" else f"{job_id}-{name}")


@router.get("/jobs/{job_id}/events")
async def job_events(job_id: str, request: Request):
    _get(job_id)

    async def stream():
        sent_logs, last = 0, None
        while not await request.is_disconnected():
            with _lock:
                job = json.dumps(_jobs.get(job_id))
                lines = _logs.get(job_id, [])[sent_logs:]
                sent_logs += len(lines)
            if job != last:
                last = job
                yield {"event": "job", "data": job}
            for line in lines:
                yield {"event": "log", "data": line}
            await asyncio.sleep(0.5)

    return EventSourceResponse(stream())
