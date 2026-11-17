import { useEffect, useRef, useState } from "react";
import Icon from "../icons.jsx";
import { api } from "../api.js";
import { STAGES, duration, hasEstimatedWordTiming, host, relativeTime } from "../format.js";
import { useJob } from "../hooks.js";
import { navigate } from "../router.js";
import { Alert, ConfirmDialog, GuideHint, GuideNote, LogViewer, PageHead, PanelHead, Progress, Spinner, StageTracker, StatusBadge, Tabs, useToast } from "../ui.jsx";
import GuideAgent from "../GuideAgent.jsx";

const ACTION_ICON = {
  click: "click", fill: "keyboard", press: "keyboard", hover: "cursor", scroll: "scroll", scroll_to: "scroll",
  wait_for: "hourglass", wait: "clock", goto: "open", focus: "zoom", select: "list", upload: "upload",
};

function friendly(action) {
  const label = action.label;
  const pick = (key) => (label.match(new RegExp(`${key}='([^']+)'`)) || [])[1];
  const target = pick("name") || pick("text") || pick("placeholder") || pick("label") || pick("testid") || pick("css");
  const value = (label.match(/'value': '([^']+)'/) || [])[1];
  const by = (label.match(/'by': (-?\d+)/) || [])[1];
  switch (action.kind) {
    case "click": return target ? `Click “${target}”` : "Click";
    case "fill": return `Type “${value || "…"}”${target ? ` into ${target}` : ""}`;
    case "press": return `Press ${(label.match(/'key': '([^']+)'/) || [])[1] || "key"}`;
    case "hover": return target ? `Point at “${target}”` : "Point";
    case "scroll": return by ? `Scroll ${Number(by) < 0 ? "up" : "down"} ${Math.abs(by)} px` : "Scroll";
    case "scroll_to": return target ? `Scroll to “${target}”` : "Scroll";
    case "wait_for": return target ? `Wait for “${target}”` : "Wait";
    case "goto": return "Open page";
    case "select": return `Choose “${(label.match(/'option': '([^']+)'/) || [])[1] || "…"}”${target ? ` in ${target}` : ""}`;
    case "upload": {
      const file = ((label.match(/'path': '([^']+)'/) || [])[1] || "").split(/[\/]/).pop();
      return `Upload “${file || "file"}”${target ? ` to ${target}` : ""}`;
    }
    default: return label;
  }
}

function failureGuidance(error, stage, hasScript) {
  const message = error || "";
  if (/no visible element|not found|strict mode violation/i.test(message)) {
    return hasScript
      ? "A scripted step could not find the expected control. Retry returns this job to review, where you can check the app state and adjust the drafted step before recording again."
      : "A scripted step could not find the expected control. Check that the app is on the expected screen, then retry script drafting.";
  }
  if (/page\.goto/i.test(message) || (stage === "recording" && /timeout|timed out/i.test(message))) {
    return "The app did not finish loading in time. Check that the URL is correct, the app is running and reachable, and any required sign-in is available to the recorder; then retry.";
  }
  if (/connection refused|net::err_|name_not_resolved|dns/i.test(message)) {
    return "Zen Studio could not connect to the app. Confirm it is running and reachable from the recording machine, then retry.";
  }
  const stageLabel = STAGES.find((item) => item.key === stage)?.label?.toLowerCase() || "job";
  return `The ${stageLabel} step did not complete. Check the Activity log for details, resolve the issue, then use Retry.`;
}

function Segments({ summary }) {
  if (summary?.error) return <Alert intent="error" title="The script has a problem">{summary.error}</Alert>;
  return (
    <ol style={{ listStyle: "none", margin: 0, padding: 0 }} aria-label="Segments">
      {(summary?.segments || []).map((seg) => (
        <li key={seg.index} className="segment rise" style={{ animationDelay: `${Math.min(seg.index, 12) * 30}ms` }}>
          <div className="seg-head">
            <span className="seg-num" aria-hidden="true">{seg.index}</span>
            <h3 style={{ font: "700 16px/22px var(--font)" }}><span className="sr-only">Segment {seg.index}: </span>{seg.id}</h3>
            {seg.silent && <span className="badge b-blue plain">No narration</span>}
            <span className="meta" style={{ marginLeft: "auto" }}>{seg.actions.length} action{seg.actions.length === 1 ? "" : "s"}</span>
          </div>
          {!seg.silent && (
            <p className="narration"><Icon name="mic" size={18} /><span>{seg.say}</span></p>
          )}
          {seg.actions.length > 0 && (
            <ul style={{ listStyle: "none", margin: 0, padding: 0 }}>
              {seg.actions.map((a, i) => (
                <li key={i} id={a.where ? `action-${a.where.replace(/[^\w-]/g, "-")}` : undefined} className="action" title={a.label}>
                  <Icon name={ACTION_ICON[a.kind] || "list"} size={18} />
                  <span className="grow">{friendly(a)}</span>
                  {a.at_word && <span className="badge b-violet plain">on “{a.at_word}”{a.until_word ? ` → “${a.until_word}”` : ""}</span>}
                </li>
              ))}
            </ul>
          )}
        </li>
      ))}
    </ol>
  );
}

function ReviewPanel({ job, onChanged }) {
  const toast = useToast();
  const [tab, setTab] = useState("steps");
  const [draft, setDraft] = useState(job.script || "");
  const [busy, setBusy] = useState(null);
  const [confirmStart, setConfirmStart] = useState(false);
  const [error, setError] = useState(null);
  useEffect(() => setDraft(job.script || ""), [job.script]);

  const dirty = draft !== (job.script || "");
  const minutes = Math.max(1, Math.round(((job.summary?.estimated_seconds || 60) * 1.25) / 60));

  const act = async (kind, fn, ok) => {
    setBusy(kind);
    setError(null);
    try {
      await fn();
      if (ok) toast(ok);
      onChanged();
    } catch (e) {
      if (kind === "save") setError(e.message);
      else toast(e.message, "error");
    } finally {
      setBusy(null);
    }
  };

  return (
    <section className="panel rise" aria-labelledby="review-title">
      <PanelHead icon="list" tone="violet" title={<span id="review-title">Review the drafted steps</span>}
        subtitle={`${job.summary?.segments?.length || 0} segments · ${job.summary?.actions || 0} actions · about ${minutes} min to record`} />
      <GuideNote type="confidence" label="Review checklist">
        <ul className="guide-review-checks">
          <li>Confirm each action matches the real app</li>
          <li>Check the recording mode and estimated time</li>
        </ul>
      </GuideNote>
      {job.recording_mode === "screen" ? (
        <Alert intent="warn" title="Recording takes over this computer's screen">
          For about {minutes} min the app runs full screen while it's captured. Close notifications and
          don't use the mouse or keyboard until it finishes.
        </Alert>
      ) : (
        <Alert intent="info" title="Records in the background">
          The app runs in a hidden browser for about {minutes} min. You can keep using this computer while it records.
        </Alert>
      )}
      <div style={{ margin: "20px 0 16px" }}>
        <Tabs label="Script view" value={tab} onChange={setTab}
          tabs={[{ value: "steps", label: "Steps", icon: "list" }, { value: "yaml", label: "Script (YAML)", icon: "code" }]} />
      </div>
      {tab === "steps" ? (
        <div role="tabpanel" aria-label="Steps"><Segments summary={job.summary} /></div>
      ) : (
        <div role="tabpanel" aria-label="Script (YAML)" className="stack" style={{ gap: 12 }}>
          <label htmlFor="yaml" className="sr-only">Script YAML</label>
          <textarea id="yaml" className="textarea code" value={draft} onChange={(e) => setDraft(e.target.value)} spellCheck={false} />
          {error && <Alert intent="error" title="Not saved">{error}</Alert>}
          <div className="row">
            <button type="button" className="btn" disabled={!dirty || busy} onClick={() => act("save", () => api.saveScript(job.id, draft), "Script saved")}>Save changes</button>
            <button type="button" className="btn btn-ghost" disabled={!dirty} onClick={() => setDraft(job.script || "")}>Discard</button>
          </div>
        </div>
      )}
      <div className="row" style={{ marginTop: 20, paddingTop: 16, borderTop: "1px solid var(--border)", flexWrap: "wrap" }}>
        <span className="muted" style={{ flex: 1, minWidth: 220 }}>
          {dirty ? "Save or discard your edits before recording." : "Everything look right? Recording starts immediately."}
        </span>
        <button type="button" className="btn btn-lg" disabled={!!busy} onClick={() => act("redraft", () => api.redraft(job.id), "Redrafting the script…")}>
          <Icon name="refresh" size={18} />Redraft
        </button>
        <GuideHint inline type="completion" spotlight message="When your review is complete, choose Start recording to approve this script and begin the recording stage.">
          <button type="button" className="btn btn-primary btn-lg" disabled={dirty || !!busy || !!job.summary?.error}
            onClick={() => setConfirmStart(true)}>
            <Icon name="play" size={18} />Start recording
          </button>
        </GuideHint>
      </div>
      <ConfirmDialog
        open={confirmStart}
        title="Start recording?"
        confirmLabel="Start recording"
        body={`This will approve the current script and begin recording ${job.summary?.segments?.length || 0} segments with ${job.summary?.actions || 0} actions. Estimated run time: about ${minutes} minute${minutes === 1 ? "" : "s"} based on narration; actual time can vary. Recording mode: ${job.recording_mode === "screen" ? "full screen (avoid using the mouse and keyboard)" : "background (you can keep using this computer)"}.`}
        onConfirm={() => {
          setConfirmStart(false);
          void act("start", () => api.approve(job.id), "Recording starts now");
        }}
        onClose={() => setConfirmStart(false)}
      />
    </section>
  );
}

function WorkingPanel({ job, logs }) {
  const stage = STAGES.find((x) => x.key === job.stage);
  const determinate = ["narration", "recording", "render"].includes(job.stage) && job.status === "producing";
  const progressSamples = useRef({ stage: null, values: [] });
  const [remainingSeconds, setRemainingSeconds] = useState(null);
  useEffect(() => {
    if (!determinate || !Number.isFinite(job.progress)) {
      progressSamples.current = { stage: job.stage, values: [] };
      setRemainingSeconds(null);
      return;
    }
    const now = Date.now();
    if (progressSamples.current.stage !== job.stage) {
      progressSamples.current = { stage: job.stage, values: [{ progress: job.progress, at: now }] };
      setRemainingSeconds(null);
      return;
    }
    const values = [...progressSamples.current.values, { progress: job.progress, at: now }]
      .filter((sample) => now - sample.at <= 20000);
    progressSamples.current = { stage: job.stage, values };
    const first = values[0];
    const last = values[values.length - 1];
    const progressPerSecond = first && last && (last.at - first.at) >= 5000
      ? (last.progress - first.progress) / ((last.at - first.at) / 1000)
      : 0;
    setRemainingSeconds(progressPerSecond > 0.002 && job.progress < 1
      ? Math.round((1 - job.progress) / progressPerSecond)
      : null);
  }, [determinate, job.progress, job.stage]);

  const text = {
    drafting: "Scanning your app and drafting the steps with Azure OpenAI…",
    queued: "Waiting for another recording to finish…",
    producing: {
      narration: "Generating the voice-over…",
      recording: job.recording_mode === "screen"
        ? "Recording your app. Please don't use this computer's mouse or keyboard."
        : "Recording your app in a hidden browser. You can keep working.",
      render: "Adding zoom, captions and music…",
      check: "Verifying audio/video sync…",
    }[job.stage],
  }[job.status];
  return (
    <section className="panel rise" aria-labelledby="working-title" aria-busy="true">
      <div className="row" style={{ marginBottom: 16 }}>
        <span className="spinner" aria-hidden="true" />
        <div style={{ flex: 1 }}>
          <h2 id="working-title" className="section-title">{stage?.label || "Working"}</h2>
          <p className="muted">{text}</p>
        </div>
        {determinate && <strong style={{ font: "750 20px/28px var(--font)" }}>{Math.round((job.progress || 0) * 100)}%</strong>}
      </div>
      <GuideHint type="status" message={job.stage === "recording"
        ? job.recording_mode === "screen"
          ? "Your app is being recorded full screen. Avoid using the mouse or keyboard until this stage finishes."
          : "Your app is being recorded in a hidden browser. You can keep using this computer; no action is needed."
        : text || "Zen Studio is working on this video. No action is needed right now."}>
        <Progress value={determinate ? job.progress || 0 : null} large label={`${stage?.label || "Job"} progress`} />
      </GuideHint>
      {remainingSeconds != null && (
        <p className="meta stage-eta" role="status">
          About {remainingSeconds < 60 ? `${remainingSeconds} sec` : `${Math.ceil(remainingSeconds / 60)} min`} left in this stage · estimate based on recent progress
        </p>
      )}
      <details className="disclosure" open style={{ marginTop: 16 }}>
        <summary><Icon name="chevronRight" size={16} />Activity</summary>
        <LogViewer lines={logs} />
      </details>
    </section>
  );
}

function CheckResults({ check, job }) {
  const stepsRef = useRef(null);
  if (!check) return null;
  const lateActions = check.results.find((result) => result.check === "word-anchored actions on time" && !result.ok);
  const reviewTargets = [...new Set((lateActions?.detail || "").match(/segments\[\d+\]\.actions\[\d+\]/g) || [])];
  const reviewStep = (target) => {
    if (!stepsRef.current) return;
    stepsRef.current.open = true;
    requestAnimationFrame(() => {
      document.getElementById(`action-${target.replace(/[^\w-]/g, "-")}`)?.scrollIntoView({
        behavior: window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth",
        block: "center",
      });
    });
  };
  return (
    <section className="panel" aria-labelledby="check-title">
      <PanelHead icon="checkCircle" tone="turq" title={<span id="check-title">Sync check</span>}
        action={<span className={`badge ${check.passed ? "b-green" : "b-red"}`}>{check.passed ? "Passed" : "Failed"}</span>} />
      <ul style={{ listStyle: "none", margin: 0, padding: 0 }}>
        {check.results.map((r) => (
          <li key={r.check} className="check-row">
            <span style={{ color: r.ok ? "var(--green)" : r.level === "warn" ? "var(--yellow-800)" : "var(--red)", flexShrink: 0 }}>
              <Icon name={r.ok ? "checkCircle" : r.level === "warn" ? "alert" : "xCircle"} size={18} />
            </span>
            <span>
              <strong style={{ font: "650 13px/18px var(--font)", display: "block" }}>{r.check}</strong>
              <span className="meta">{r.detail}</span>
              {r === lateActions && reviewTargets.map((target) => (
                <button key={target} type="button" className="btn btn-ghost review-step-link" onClick={() => reviewStep(target)}>
                  Review this step
                </button>
              ))}
            </span>
          </li>
        ))}
      </ul>
      {hasEstimatedWordTiming(job) && (
        <Alert intent="warn" title="Word timing is estimated">
          Captions and word-timed actions may drift. <a href="#/settings">View timing setup</a> for the server option that enables word alignment.
        </Alert>
      )}
      {lateActions && reviewTargets.length > 0 && (
        <details ref={stepsRef} className="disclosure timing-steps">
          <summary><Icon name="chevronRight" size={16} />Drafted steps</summary>
          <Segments summary={job.summary} />
        </details>
      )}
    </section>
  );
}

/** Pitch decks made from this video by the PPT skill (they use the video's narration, no screenshots). */
function DeckPanel({ job }) {
  const [decks, setDecks] = useState(null);
  useEffect(() => {
    api.decks(job.id).then(setDecks).catch(() => setDecks([]));
  }, [job.id]);
  const legacy = job.legacy_decks || [];
  return (
    <section className="panel rise" aria-labelledby="deck-title">
      <PanelHead icon="presentation" tone="violet" title={<span id="deck-title">Pitch deck</span>}
        subtitle="Slides that pitch this app, written from the video's narration" />
      <div className="stack" style={{ gap: 8 }}>
        {(decks || []).map((d) => (
          <a key={d.id} className="btn" href={`#/decks/${d.id}`} style={{ justifyContent: "space-between" }}>
            <span className="row" style={{ gap: 8, minWidth: 0 }}>
              <Icon name="presentation" size={18} />
              <span style={{ overflow: "hidden", textOverflow: "ellipsis" }}>{d.title}</span>
            </span>
            <span className="meta">{d.status === "running" ? "Generating…" : `${Object.keys(d.decks || {}).length} design${Object.keys(d.decks || {}).length === 1 ? "" : "s"}`}</span>
          </a>
        ))}
        {legacy.map((name) => (
          <a key={name} className="btn btn-ghost" href={api.fileUrl(job.id, name)} download>
            <Icon name="download" size={18} />Earlier deck ({name})
          </a>
        ))}
        <button type="button" className="btn btn-primary" onClick={() => navigate(`/decks/new?video=${job.id}`)}>
          <Icon name="sparkles" size={18} />{decks?.length ? "Create another pitch deck" : "Create pitch deck"}
        </button>
      </div>
    </section>
  );
}

function DonePanel({ job, logs }) {
  return (
    <>
    {job.status === "done" && (
      <div className="ready-banner" role="status">
        <span className="ready-check"><Icon name="check" size={20} strokeWidth={2.8} /></span>
        <div className="grow">
          <strong>Your video is ready</strong>
          <p>Preview your video or download the available files.</p>
        </div>
      </div>
    )}
    <div className="grid-2">
      <div className="stack">
        <section className="panel rise" aria-label="Video player" style={{ padding: 14 }}>
          <video className="player" controls preload="metadata"
            poster={job.files?.["poster.jpg"] ? api.fileUrl(job.id, "poster.jpg") : undefined} src={api.fileUrl(job.id, "final.mp4")}>
            <track kind="captions" srcLang="en" label="English" src={api.fileUrl(job.id, "final.srt")} />
          </video>
        </section>
        <details className="disclosure panel">
          <summary><Icon name="chevronRight" size={16} />Activity log</summary>
          <LogViewer lines={logs} />
        </details>
      </div>
      <div className="stack">
        <section className="panel rise" aria-labelledby="dl-title">
          <PanelHead icon="download" tone="blue" title={<span id="dl-title">Downloads</span>} />
          <GuideNote type="completion" label="Ready to share">
            Preview the video, check the sync results, then download the MP4, captions, or script.
          </GuideNote>
          <div className="stack" style={{ gap: 8 }}>
            <a className="btn btn-primary" href={api.fileUrl(job.id, "final.mp4")} download><Icon name="download" size={18} />Video (MP4)</a>
            <a className="btn" href={api.fileUrl(job.id, "final.srt")} download><Icon name="captions" size={18} />Captions (SRT)</a>
            <a className="btn" href={api.fileUrl(job.id, "demo.yaml")} download><Icon name="fileText" size={18} />Script (YAML)</a>
          </div>
        </section>
        <DeckPanel job={job} />
        <section className="panel rise" aria-labelledby="details-title">
          <PanelHead icon="info" tone="violet" title={<span id="details-title">Details</span>} />
          <dl className="facts" style={{ margin: 0 }}>
            <dt className="meta">Length</dt><dd style={{ margin: 0 }}>{duration(job.duration)}</dd>
            <dt className="meta">App</dt><dd style={{ margin: 0 }}><a href={job.url} target="_blank" rel="noreferrer">{host(job.url)}</a></dd>
            <dt className="meta">Voice</dt><dd style={{ margin: 0 }}>{job.options?.voice}</dd>
            <dt className="meta">Created</dt><dd style={{ margin: 0 }}>{relativeTime(job.created)}</dd>
          </dl>
        </section>
        <CheckResults check={job.check} job={job} />
      </div>
    </div>
    </>
  );
}

export default function JobPage({ id }) {
  const toast = useToast();
  const { job, logs, error, refresh } = useJob(id);
  const [confirm, setConfirm] = useState(false);

  if (error) return <Alert intent="error" title="Couldn't load this video">{error}</Alert>;
  if (!job) return <div style={{ paddingTop: 80 }}><Spinner label="Loading…" /></div>;

  const running = ["drafting", "queued", "producing"].includes(job.status);
  const retry = async () => {
    try {
      await api.retry(job.id);
      toast(job.status === "done" ? "Back to review: check the steps, then record again" : "Retrying…", "info");
      refresh();
    } catch (e) {
      toast(e.message, "error");
    }
  };
  const remove = async () => {
    setConfirm(false);
    try {
      await api.remove(job.id);
      toast("Video moved to Archive. You can restore it there anytime.", "info", {
        label: "Undo",
        onClick: async () => {
          try {
            await api.restoreJob(job.id);
            toast("Video restored");
            navigate(`/videos/${job.id}`);
          } catch (e) {
            toast(e.message, "error");
          }
        },
      });
      navigate("/videos");
    } catch (e) {
      toast(e.message, "error");
    }
  };

  return (
    <>
      <PageHead
        crumbs={[{ label: "Library", to: "/videos" }, { label: job.title }]}
        title={<span className="row" style={{ gap: 14, flexWrap: "wrap" }}>{job.title}<StatusBadge status={job.status} /></span>}
        subtitle={`${host(job.url)} · created ${relativeTime(job.created)}`}
        actions={<>
          {job.status === "failed" && (
            <GuideHint inline type="recovery" message={job.script
              ? "Retry returns this video to script review so you can check the steps before recording again."
              : "Retry will try drafting the script again."}>
              <button type="button" className="btn" onClick={retry}><Icon name="refresh" size={18} />Retry</button>
            </GuideHint>
          )}
          {job.status === "done" && (
            <GuideHint inline type="decision" message="Record again starts a fresh review before another take; your finished video remains available.">
              <button type="button" className="btn" onClick={retry}><Icon name="refresh" size={18} />Record again</button>
            </GuideHint>
          )}
          <button type="button" className="btn" disabled={running} onClick={() => setConfirm(true)}><Icon name="archive" size={18} />Archive</button>
        </>}
      />
      <GuideAgent page="job" context={{ job }} />
      {job.status === "done" ? (
        <GuideHint type="status" message={job.check?.passed
          ? "All production stages are complete and the sync check passed."
          : "Production is complete. Review the sync check results before sharing."}>
          <StageTracker job={job} />
        </GuideHint>
      ) : <StageTracker job={job} />}
      <div className="stack" style={{ marginTop: 24 }}>
        {job.status === "failed" && (
          <div>
            <Alert intent="error" title={`${STAGES.find((x) => x.key === job.stage)?.label || "Job"} failed`}
            action={(
              <button type="button" className="btn" onClick={retry}>Retry</button>
            )}>
              <p>{failureGuidance(job.error, job.stage, Boolean(job.script))}</p>
              {job.error && (
                <details className="disclosure" style={{ marginTop: 8 }}>
                  <summary>Technical details</summary>
                  <code style={{ display: "block", marginTop: 8, overflowWrap: "anywhere" }}>{job.error}</code>
                </details>
              )}
            </Alert>
            <GuideNote type="recovery" label="What happens next">
              {job.script
                ? "Retry returns this video to script review, where you can check or adjust the steps before recording again."
                : "Retry starts script drafting again; review the new draft before recording."}
            </GuideNote>
          </div>
        )}
        {job.status === "review" && <ReviewPanel job={job} onChanged={refresh} />}
        {running && <WorkingPanel job={job} logs={logs} />}
        {(job.status === "done" || (job.status === "failed" && job.files?.["final.mp4"])) && <DonePanel job={job} logs={logs} />}
        {job.status === "failed" && !job.files?.["final.mp4"] && (
          <section className="panel" aria-labelledby="log-title">
            <h2 id="log-title" className="section-title" style={{ marginBottom: 12 }}>Activity log</h2>
            <LogViewer lines={logs} />
          </section>
        )}
      </div>
      <ConfirmDialog open={confirm} title="Move this video to Archive?" confirmLabel="Move to Archive"
        body={`“${job.title}”, its script and generated files will be kept in the Archive. You can restore it anytime or permanently delete it from there.`}
        onConfirm={remove} onClose={() => setConfirm(false)} />
    </>
  );
}
