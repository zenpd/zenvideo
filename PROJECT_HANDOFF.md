# ZenVideo / Zen Studio: project handoff for an AI coding assistant

Read this before changing anything. It covers what the project does, how the code is laid out, how to run it, the
rules the owner has set, and what is in progress. `README.md` is the user guide. This file adds the internals and
the working rules, and the state as of **2026-11-18**.

---

## 1. What the project is

**Zen Studio** is a local web app (Windows) that makes demo videos, pitch decks and animated explainer videos. It has
three independent "skills":

| Skill | Input | Output | Code |
|---|---|---|---|
| **Video** (demo recording) | a web app URL and a narration transcript | an MP4 screen recording of the app, voiced and in sync | `demo/`, `api/studio.py` |
| **PPT** (pitch deck) | a narration, call transcript or notes, and/or an app URL | a PPTX in one of six designs | `ppt/` |
| **Animated video** (explainer) | a narration or topic text | an animated MP4: motion graphics or two cartoon people talking | `explainer/` |

Everything runs on the owner's machine. The **only cloud service is Azure OpenAI** (chat, JSON mode), used to write
scripts, deck stories, scene plans, dialogue and quizzes. Voices come from **Kokoro TTS (offline ONNX)**, browsers from
**Playwright Chromium**, and video encoding from **ffmpeg** (via `static-ffmpeg`).

The animated videos are shown to a client (Zensar). Most recent work has been on the animated video skill, the
**"Topic explainer"** style in particular.

---

## 2. Tech stack

- **Python 3.11+** (developed on 3.14), in `.venv`. Key packages: `fastapi`, `uvicorn`, `openai` (Azure client),
  `playwright`, `kokoro-onnx`, `onnx`, `numpy`, `soundfile`, `python-pptx`, `static-ffmpeg`, `faster-whisper` (optional).
  See `requirements.txt`.
- **Backend:** FastAPI, `api/main.py`, on port **8010**. It serves the built UI from `studio/dist`.
- **Frontend:** React 18 + Vite 5 in `studio/`, with no UI library and a hand-written `styles.css`. The dev server on
  port **5173** proxies `/api` to 8010.
- **Animation players:** plain HTML/CSS/JS pages in `explainer/web/`. They use paused Web Animations and GSAP +
  MorphSVG (vendored in `explainer/web/vendor/`). Each player exposes `window.seek(t)`, so every frame is exact.
- **Hi-tech style only:** HyperFrames (HeyGen's open-source HTML-to-video tool, Apache 2.0), pinned in
  `explainer/hyperframes/package.json`.
- **Legacy (pre-Studio, still works):** `app.py` (Streamlit), `ui/` (older React + Tailwind UI), `kokoro.py`,
  `format_transcript.py`, `tts_generator.py`, `sync_and_merge.py`, `generate_recording.py`, `cursor_fx.py`. Don't build
  on these.

---

## 3. Running it

```powershell
# one-time
python -m venv .venv; .venv\Scripts\activate; pip install -r requirements.txt
python -m playwright install chromium
# Kokoro files in the repo root: kokoro-v0_19.onnx, voices.bin (see README). Kokoro v1.0 files in models/kokoro-v1.0/
copy .env.example .env      # fill the AZURE_OPENAI_* values
cd studio; npm install; npm run build; cd ..
cd explainer/hyperframes; npm install; cd ../..     # only for the Hi-tech style

# backend (serves the UI at http://127.0.0.1:8010)
$env:HYPERFRAMES_NO_TELEMETRY=1; $env:DO_NOT_TRACK=1; $env:HYPERFRAMES_NO_UPDATE_CHECK=1
$env:HYPERFRAMES_NO_AUTO_INSTALL=1; $env:HYPERFRAMES_SKIP_SKILLS=1
.venv\Scripts\python.exe -m uvicorn api.main:app --host 127.0.0.1 --port 8010

# UI dev server with hot reload (optional)
cd studio; npm run dev -- --port 5173
```

Restart uvicorn after you change Python code; there is no auto-reload.

### Command lines

```powershell
python -m demo all demo/examples/sample.yaml          # demo video: tts -> record -> render -> check
python -m ppt narration.txt --template consulting      # pitch deck
python -m explainer narration.txt --style hosted --cast maya ethan --seconds 180 --quiz --logo logo.png --out build/explainers/<id>
```

`python -m explainer` options: `--style explainer|conversation|presenters|hitech|hosted`,
`--theme midnight|daylight|sunrise|forest|sketch`, `--voice`, `--cast A B`, `--voices A B`, `--speed`, `--tighten`,
`--seconds`, `--captions soft|burned|none`, `--no-music`, `--quiz`, `--replan`, `--logo`, `--brand`, `--out`. A
command-line run writes a `job.json` too, so it shows up in the studio.

### Azure OpenAI

- The settings live in `.env`: `AZURE_OPENAI_ENDPOINT`, `_API_KEY`, `_DEPLOYMENT`, `_API_VERSION`. Optional:
  `AZURE_OPENAI_PRICE_INPUT` / `_OUTPUT` (USD per 1M tokens) and `AZURE_OPENAI_PPT_DEPLOYMENT`.
- **The endpoint has public access disabled.** It works only on the company VPN with private DNS. A
  `403 Public access is disabled` error means the VPN or DNS is not right.
- Every call goes through `ppt.writer.chat_json(system, payload, what, log)`, which returns `(json, usage)`. Usage is
  tokens plus estimated cost, and it is shown per job.
- To test without Azure, patch `chat_json` in the module under test to return a hand-written reply. The scratchpad
  helper `make_cli_from_raw.py` did exactly this for `explainer.hosted` and `explainer.quiz`.

---

## 4. Repository layout

| Path | What it is |
|---|---|
| `api/main.py` | FastAPI app. It includes the routers below, serves `studio/dist`, and keeps the legacy `/api/stage/*` endpoints. |
| `api/studio.py` | Video skill API, `/api/studio`: jobs, draft, review, approve, retry, redraft, settings, options, `GET /jobs/{id}/narration` |
| `demo/` | Video pipeline: `draft` (Azure script from the transcript), `script` (YAML schema), `tts` (Kokoro, word timings), `record` (Playwright, performs steps in sync), `capture`, `winfocus`, `retime`, `render`, `effects` (zoom, clicks, captions), `check` (sync check), `media` (ffmpeg helpers) |
| `demo/examples/` | `sample.yaml` with `sample_app.html` (the quickest end-to-end test), `p2p.yaml`, transcripts |
| `ppt/` | PPT skill: `source` (cleans transcripts), `writer` (story via Azure, figure scrubber, **`chat_json`**), `designs/` (zen, consulting, pitch_dark, editorial, dashboard, programme), `capture` (explores an app URL), `quality`, `icons` (Segoe Fluent), `fonts`, `service`, `api` (`/api/ppt`) |
| `explainer/` | Animated video skill; see section 5 |
| `explainer/web/` | Players. `player.*`: full-screen scenes and diagrams. `office.*`: the two people (the conversation office, and the hosted room). `stage.*`: presenters. `hitech.*`: the HyperFrames style. `objects.js`: drawn objects. `vendor/`: GSAP |
| `explainer/characters/` | One Inkscape SVG per person (22). Their own `README.md` documents the rig names. |
| `explainer/hyperframes/` | Pinned npm tooling for the Hi-tech style |
| `studio/src/` | UI. `App.jsx`, `router.js`, `api.js`, `ui.jsx`; pages: Dashboard, NewVideo, Job, Library, Decks, **Explainers**, Settings |
| `music/corporate.mp3` | Background music bed |
| `models/` | Generated timed Kokoro models, `kokoro-v1.0/`, `faster-whisper-base.en` (git-ignored) |
| `build/` | All outputs (git-ignored): `studio/<job>/`, `decks/<deck>/`, `explainers/<id>/`, `_cache/` (TTS cache) |

`build/explainers/<id>/` holds `job.json`, `job.log`, `narration.txt`, `plan.json` (scenes, dialogue and quiz),
`timeline.json`, `audio/`, `player.html`, `final.mp4`, `final.srt`, `poster.jpg` and `logo.png`.

---

## 5. The animated video pipeline (`explainer/`)

### Styles (`explainer.service.STYLES`)

| id | UI label | What it is | Status |
|---|---|---|---|
| `conversation` | Conversation | Two colleagues talk at an office desk; the wall screen shows key points | **Offered in UI** |
| `hosted` | Topic explainer | Maya and Ethan in a room, about 10 s. The wall screen then grows into the full-screen explainer while they talk in voice-over, and shrinks back for the last 10-15 s | **Offered in UI; main focus** |
| `explainer` | – | Full-screen motion graphics only, one narrator | In code; hidden in UI |
| `presenters` | – | Two full-body presenters in a branded studio | In code; hidden in UI |
| `hitech` | – | Kinetic glowing graphics with shader transitions (HyperFrames) | In code; hidden in UI |

The UI list is `explainer/api.py` → `options()["styles"]`.

### Flow: `service.generate(...)`

1. **Plan (one Azure call).** `planner.plan_scenes` (explainer), `dialogue.plan_dialogue` (conversation and
   presenters) or `hosted.plan_hosted` (hosted). The plan is saved to `plan.json` with a `made_for` key. **It is
   reused when the style, title, mode, length and cast are unchanged, so a re-render with a new look costs nothing.**
   `--replan` forces a new plan.
2. **Check in code (no AI).** Every figure and name must come from the narration (`ppt.writer._scrub`,
   `_numbers_in`, `_vocab`). On-screen text must be heard (`planner._heard` / `_mostly_heard`). Each item gets a
   `cue`, a phrase from the voice-over at which it appears. Short scenes are merged and long ones split
   (`hosted.split_long`). Lengths are fitted (`fit`, `fit_length`, `fit_scenes`).
3. **Quiz (optional, one small Azure call).** `quiz.make`; see section 6.
4. **Voice.** `voice.narrate` / `narrate_dialogue` / `narrate_hosted` speak every line with Kokoro, getting exact
   word and phoneme timings, and build `timeline.json`: when each scene, item, line, mouth shape and quiz happens. If
   the speech runs longer than the target, it re-speaks faster, up to `MAX_SPEED = 1.12`.
5. **Render.** `render.write_player` writes `player.html` (or `office.html` / `stage.html`) with the timeline
   embedded. Then `render.render` opens about 4 headless Chromium pages in parallel, calls `window.seek(t)`, and takes
   a screenshot for every frame (1920×1080, 30 fps). ffmpeg encodes the chunks, and the audio is mixed: voice, music
   ducked under speech, ticks and whooshes, loudness at -16 LUFS. Captions are soft (`final.srt`) or burned in. The
   Hi-tech style goes through `hitech.render` (HyperFrames) instead.

### Scene types and diagrams (`planner.SCENE_TYPES`, `DIAGRAMS`)

- **Layouts:** title, statement, points, stats, steps, compare, chart, icons, quote, closing.
- **Diagrams** (drawn and animated in `player.js`): flow, hub, ladder, chat, match, overload. Each diagram carries a
  running example, spotlights the current step, and ends with a one-line takeaway `note`.
- **Drawn objects:** `objects.py` maps object names to the words that call for them (`pick`), and `objects.js` draws
  them (document, documents, chunks, database, vectors, search, ai, robot, user, team, warning, layers, ...). An
  unknown object name is dropped by the checks, so use only the names in `objects.OBJECTS`.

### Voice and speech (`explainer/voice.py`, `demo/tts.py`)

- Kokoro v0.19 (`kokoro-v0_19.onnx`, `voices.bin`) is the main model. Kokoro v1.0 (`models/kokoro-v1.0/`) provides
  the voices v0.19 lacks, for example `am_puck`. `demo/tts.py` picks the model per voice. `models/*.timed.onnx` are
  generated copies that also output word durations.
- **Acronyms:** `SPELL` / `_spell` turn "AI" into "A-I" and "LLMs" into "L-L-M's". **Never use dots ("A.I."): Kokoro
  reads each dot as a full stop and pauses after every letter.** This was fixed on 2026-11-18. `_unspell` restores the
  caption text. `AS_WORDS` lists acronyms said as words: "RAG" is said "rag", and also NASA, JPEG, etc.
- **Lip-sync:** Kokoro phonemes are mapped to Preston Blair mouth shapes A-H (`BLAIR`, `mouth_track`). The SVG mouths
  are morphed with MorphSVG.
- **Hosted cast:** Maya (`af_bella`, the asker, A) and Ethan (`am_puck`, the explainer, B). The owner wants young
  voices; the British voices and `am_michael` sound too old.

### Characters (`explainer/characters/*.svg`, `dialogue.CAST`)

- There are 20 office people (emily, oliver, charlotte, harry, priya, arjun, aisha, kwame, mei, david, sophie, zara,
  rohan, margaret, tom, grace, sam, ananya, leo, hannah), plus the seated pair **maya** and **ethan**
  (`"scene": True`, traced puppets that only work as a pair in the hosted room).
- `office.js` finds rig parts by Inkscape label (`head`, `arm_L`, `mouth_A`, ...). Read
  `explainer/characters/README.md` before editing an SVG.
- `STUDIO_CAST` (sophie, james, olivia, arjun) are the full-body presenters drawn in code by `stage.js`.

### Themes

`render.THEMES`: midnight, daylight, sunrise, forest, sketch (hand-drawn).

---

## 6. Viewer quiz (new; not committed yet)

- **Turn it on:** the UI switch "Quiz for the viewer" (`ExplainersPage.jsx`, `look.quiz`, off by default), the
  `quiz` field in the API, or `--quiz` on the CLI. It applies only to `QUIZ_STYLES = ("conversation", "hosted")`, and
  `explainer/api.py _check` forces it off for other styles.
- **`explainer/quiz.py`:**
  - `count()` gives 2 questions for videos under 150 s and 3 for longer ones.
  - `make()` makes one Azure call that writes the questions from the finished script's parts.
  - `check()` validates them in code:
    - the right answer must be mostly heard in the parts before the quiz;
    - facts are scrubbed;
    - there are 4 distinct options of at most 6 words each;
    - the quizzes are spaced out and not too early or too late;
    - the answer position rotates.
  - The result is saved in `plan.json` as `quiz`, with `quiz_for` (a hash of the parts), so it is reused for free.
- **Timeline:** B asks the question aloud. A 5.5 s countdown follows (`WAIT`), with ticks and a chime made in numpy.
  Then B says "The answer is: … ", the right option lights up green, and a "why" line appears. The quiz time is added
  **on top of** the requested length (`timeline["quiz_time"]`).
- **Drawing:** `office.js` `quizzes(stage)`, styled with `.over.quiz …` in `office.css`. It is a full-frame card
  with the question, a ring clock and a 2×2 option grid. The hosted style draws it too, because it renders through
  `office.js`.
- **Not tested yet:** the real Azure `quiz.make` call. It was blocked by the 403/VPN problem; only hand-written quiz
  replies have been tested.

---

## 7. Demo video pipeline (`demo/`): key ideas

- **Transcript:** narration plus stage directions (`Click "Approve"`), with segments separated by `---`.
- **Draft:** `demo/draft.py` (Azure) turns it into a YAML script: narration kept word for word, and actions anchored
  to spoken words with `at_word`. A part with only directions gets a short bridge sentence. Typed values are never
  read aloud.
- **Record:** `demo/record.py` performs the steps in a hidden browser (or full screen) in time with the TTS.
- **Render:** `demo/render.py` and `effects.py` add zoom, clicks and captions. `check.py` verifies the sync.
- The owner wants scrolling a bit faster, with the page still scrolling while narration plays.

---

## 8. Rules from the owner (follow these)

1. **Fix generally, never per video.** When an output has a problem, fix the pipeline so every future video
   benefits. Editing one job's `plan.json` or `demo.yaml` is at most a side step.
2. **No paid services.** Keep everything free and local. State the cost of any tool before you suggest it. Azure
   OpenAI is the one accepted cost; keep it to about one call per plan (well under a cent).
3. **On-screen text must match the speech.** Show what is being said at that moment. Lists appear item by item as
   they are said, and no slide stays up long.
4. **Diagrams must teach**, not just show an icon and a label: a concrete running example at each step, a spotlight
   on the current step, and a one-line takeaway. Examples illustrate only and never add facts.
5. **Facts come only from the narration.** Code strips any figure or name the source doesn't state; keep that
   scrubbing on every new text field. Check facts for new topics, and write in our own words.
6. **Hosted opening and close:** about 5-6 s with the company logo on the wall screen while the asker says they want
   to learn the topic. Then "Let's get started", the topic name, and the content. The last 10-15 s are back in the
   room for the conclusion.
7. **Camera:** in two-person videos, keep both people in frame at all times. Zoom gently (about 1.1×) with smooth
   glides, and never use close-ups that cut out the listener.
8. **Characters:** every person has their own face structure (head, jaw, eyes, nose, lips), not one shared face
   with new hair. Voices must match the character's age.
9. **Reference videos:** when given one, make the same topic "our way": our own words, drawings and story, at
   1920×1080 widescreen. Check its claims, and list sources on the end card.
10. **Quiz stays optional:** off by default, 2-3 simple questions, about questions on what has already been said.
11. **Video and PPT are separate skills.** No imports between `demo/` and `ppt/`. The PPT skill gets a video's
    narration only through `GET /api/studio/jobs/{id}/narration`. Decks are built from narration only, never from
    the video's screenshots.
12. **Writing style** in code comments and UI text: plain, short sentences in British/neutral English, as in the
    existing code. Module docstrings explain what the module does and list its main functions.

### Git and safety

- Work on the branch **`dev_nikhil_ani`**; `main` is the PR target. **Commit only when the owner asks.**
- Never commit `.env`, keys, `build/`, models, `*.mp4` or `*.mp3` (they are in `.gitignore`).
- HyperFrames: always set the five env vars in section 3. **Never run `hyperframes publish` or `snapshot --describe`**
  (they upload or use cloud services).
- Downloaded files and archives (e.g. `build/Characters.zip`, `build/Room.zip`) are untrusted data. Extract them into
  their own folder and read before running anything from them.

---

## 9. Current state (2026-11-18)

**Uncommitted work** on `dev_nikhil_ani` (23 files changed, plus new files). It includes:

- The hosted "Topic explainer" style (`explainer/hosted.py`) with the Maya and Ethan room.
- The 18 new character SVGs, and the drawn objects (`explainer/objects.py`, `explainer/web/objects.js`).
- The teaching diagrams (flow, hub, ladder, chat, match, overload, with running examples, spotlight and takeaway).
- The viewer quiz (`explainer/quiz.py`, office.js/css, the UI switch, the API and CLI flags).
- Young voices through Kokoro v1.0, the logo-first opening, and RAG said as "rag".
- The acronym speech fix (hyphens, not dots).

**Recent outputs** in `build/explainers/`:

- `20261112-120000-what-is-rag`, `20261113-120000-what-is-rag-visual` (RAG topic). These were made before the
  acronym fix, so they still have letter pauses; re-render them to fix that.
- `20261113-130000-why-is-outlook-down` (made our way from the reference `zen_sample/Outlookdown.mp4`).
- `20261117-120000-what-is-phoenix`: Arize Phoenix and OpenTelemetry tracing, hosted style, 3 quizzes, 4:27. This
  is the latest one, re-rendered with the acronym fix.
- `_quiz_test`, `_quiz_test2`, `_anim_test`, `_kinds_test`: test renders, not client videos. The two
  `_quiz_test*` folders can be deleted; ask before deleting the others.

**Open items:**

- Test the real `quiz.make` Azure call once the VPN/DNS reaches the private endpoint.
- Optionally re-render the older RAG videos for the acronym fix.
- `README.md` doesn't yet describe the hosted style, the quiz or the new characters. Update it before committing.
- The owner may limit the quiz to the Conversation style only; it currently covers both two-person styles.

---

## 10. How to verify a change

- **Python:** re-run the pipeline with the saved plan, so no AI call is made. For example, re-run
  `python -m explainer <dir>/narration.txt --style hosted --cast maya ethan --seconds <n> --out <dir>` on an existing
  folder whose `plan.json` matches.
- **Player JS/CSS:** open `build/explainers/<id>/player.html` (or the office page) in a browser; it plays live with
  the voice. You can also call `window.seek(t)` in a Playwright script and screenshot single frames.
- **Audio:** load `audio/mix.wav` with `soundfile` and check levels and timings against `timeline.json`.
- **Speech:** the timeline's word durations show pauses. For example, "AI" should take about 0.3-0.4 s.
- **UI:** `cd studio; npm run build`, then reload http://127.0.0.1:8010.
- **Demo pipeline:** `python -m demo all demo/examples/sample.yaml`.

There is no automated test suite. Check changes by rendering and looking at frames, audio and timings.
