# ZenGuide: a project-wide strategy for helpful nudges



ZenGuide is a small, optional guide inside Zen Studio. It notices the step a creator is already on and offers one useful, nearby suggestion—then lets the creator decide what to do.

It does **not** operate the app, approve scripts, start recordings, or replace existing workflow and error messages. It explains the next step and gets out of the way.

> **Team pitch:** Zen Studio already knows whether an app URL was checked, a script is ready, a recording is running, or a video failed. ZenGuide turns that existing information into calm, timely help across the whole creator journey—without creating a second workflow.

## What the real product does today

Zen Studio takes an app URL and narration, drafts on-screen steps, asks the creator to review them, then generates narration, records the app, renders the video, and checks audio/video sync. The interface also includes a dashboard, Library, Settings, and a separate manual Screen Recorder.

The strategy is to improve the experience at those existing moments—not to add a new dashboard, separate help center, browser extension, or autonomous agent.

## Implementation update: multiple nudge styles, used sparingly

ZenGuide guidance appears on hover or keyboard focus and disappears as soon as the pointer leaves the trigger or the user moves focus away. Inline status and recovery cues use a small hover/focus trigger; their full message appears only while that trigger or its popup is active. The **Generate script** and **Start recording** controls get local spotlights while hovered or focused: the rest of the page dims, the button is outlined, and the overlay does not intercept input. App-page suggestion chips insert a draft action only when the creator selects one. The Library gets a status dot only while scripts need review, and roadmap cards use a “New” badge alongside “Coming soon.”

The **Zen Guide core** is a standalone, application-independent JavaScript package in `packages/zen-guide`. A separate Zen Studio adapter maps form and workflow state into the core's generic signal contract; another application can provide a different adapter and reuse the same engine. The core ranks contextual signals and returns at most one suggestion. It does not inspect the DOM, call an AI service, transmit data, or perform the suggested action. Users can dismiss a suggestion for the browser session.

| Surface | Nudge techniques in use | Why this is appropriate |
|---|---|---|
| New video form | Hover/focus tips for the app URL and transcript; a settings-panel outline and inline option groups shown on hover or keyboard focus; live section/action counts; selectable app-page chips; **Ctrl+Enter** shortcut | Shows optional settings as one grouped, in-context guide instead of attaching a nudge to every control |
| Zen Guide core + app adapter | The reusable core selects one suggestion from normalized signals; each host application maps its own state into those signals | Keeps the decision engine independent of Zen Studio while retaining local, context-aware guidance |
| Dashboard | First-video checklist with a progress ring and links to create a video, Library, and Notifications; failure-cause grouping and a link to a representative job; “New” labels on roadmap cards | Makes onboarding and real failure patterns visible without guessing at user activity |
| Review | A hover/focus review checklist and a dimmed-page spotlight on **Start recording** | Builds confidence while keeping approval fully under creator control |
| Recording progress | Existing pulsing stage tracker and progress bar, plus an approximate remaining-time estimate only after recent progress can support one | Reassures the creator without presenting a fabricated ETA |
| Before recording | A confirmation dialog summarizing segment/action counts, approximate runtime, and recording mode | Makes the consequence clear; the creator must explicitly confirm before recording begins |
| Archive and recovery | **Archive** removes a video from the Library but retains it for 30 days; **Undo** and a persistent Archive page let users restore it, see days remaining, or permanently delete it sooner | Supports quick undo, transparent retention, and deliberate cleanup |
| Activity and notifications | WARN/ERROR summary chips; clickable in-app completion/failure toasts; system notifications only if the browser permission was already granted; notification entries link to the affected job | Provides a route back to the relevant video without requesting permission or making recovery automatic |
| Failed job | Plain-language recovery guidance with expandable technical details and explicit retry path | Keeps diagnostics available and explains recovery without retrying automatically |
| Completed job | Ready banner, **New video** next step, MP4/SRT/YAML downloads, and a hover preview in Library | Celebrates completion and makes useful next actions easy to find |
| Timing health | Estimated-word-timing badges on affected videos, a Settings link to the server setup, and **Review this step** links for reported late actions | Makes real sync warnings actionable while preserving the original check results |
| Dashboard monthly usage | A note at 80% of target and a distinct message at/above 100%, linking to Settings | Clarifies that the monthly target is a tracking goal, not a blocking quota |
| Screen Recorder | A brief route suggestion with a user-controlled **New video** link when manual capture is unavailable | Makes the alternative clear without pretending the unavailable tool works |
| Library and Settings | A sidebar dot only when at least one script needs review; existing empty states, status badges, filters, and recording-mode explanation | The dot signals an actionable review without adding noise when the queue is clear |

Stage Run buttons and file dependency chips belong to the separate pipeline UI and are not present in this Zen Studio interface. ZenGuide avoids auto-started tours, overlays that block the interface, social-proof claims, auto-selected settings, and prompts without a relevant state.

### UX principles behind the selection

The implementation follows established guidance: keep tips contextual and user-triggered; make essential instructions visible rather than tooltip-only; validate at the right moment with specific, recoverable errors; use progress/status messaging for actual state changes; and use checklists only when they help with a meaningful review task. For Zen Studio, a lightweight review checklist is useful because creators must inspect generated actions before recording, while a forced multi-step tour would add friction to a short sequential flow.

- [GOV.UK Design System: Validation](https://design-system.service.gov.uk/patterns/validation/) recommends actionable field-level errors and preserving user-entered answers during recovery.
- [GOV.UK Design System: Task list](https://design-system.service.gov.uk/components/task-list/) explains that task lists suit longer workflows where users need to track progress; they should not be added without a need.
- [W3C WAI: Status Messages (WCAG 2.2)](https://www.w3.org/WAI/WCAG22/Understanding/status-messages.html) covers progress, waiting, errors, and other status messages that should be conveyed accessibly without moving focus.
- [Nielsen Norman Group: Tooltip Guidelines](https://www.nngroup.com/articles/tooltip-guidelines/) recommends brief, user-triggered tooltip content and keeping task-critical instructions outside tooltips.
- [Nielsen Norman Group: Progressive Disclosure](https://www.nngroup.com/articles/progressive-disclosure/) supports keeping primary options clear and secondary explanations available on request.

## The creator journey—and where nudges help

| Moment | What a creator may wonder | Example nudge | Existing signal to use |
|---|---|---|---|
| **Dashboard** | “What should I do next?” | “One recent run needs attention. Review the failed video to see where it stopped.” | Existing job status and recent-job list |
| **New video: app URL** | “Which address should I enter?” | “Paste the app address Zen Studio should open.” | URL field and existing app-check result |
| **New video: narration** | “How should I describe the actions?” | “Write what viewers should hear. Put actions such as `Click ‘Reports’` on their own lines; use `---` to start a new section.” | Existing word, section, and stage-direction counts |
| **Script review** | “Will this start recording right away?” | “Check that each proposed action matches the real app. Nothing records until you choose **Start recording**.” | Existing review state and approval action |
| **Recording mode** | “Can I keep using my computer?” | “Background mode records in a hidden browser. Full-screen mode captures the display, so keep the mouse and keyboard clear.” | Selected mode and existing Settings description |
| **Progress** | “Is it stuck? Should I do something?” | “Recording is underway. No action is needed.” | Existing stage, status, and progress |
| **Failure** | “What failed, and what happens if I retry?” | “Open Activity for detail. Retry returns this video to review first; check the affected step before recording again.” | Existing failed stage, error, and retry behavior |
| **Ready to share** | “Where is my video?” | “Preview the video, check sync results, then download the MP4 or captions.” | Existing completed state, sync check, and downloads |
| **Library** | “What does this status mean?” | “Failed runs can be opened to inspect the error and retry. Ready videos are available to preview and download.” | Existing job statuses and filters |
| **Screen Recorder** | “Is this the right way to make an app demo?” | “For a narrated app walkthrough, use **New video**. Screen Recorder is for a manual screen capture.” | Existing page and device-availability message |
| **Settings** | “What changes when I select this mode?” | Explain the consequence beside the selected mode, the first time it is chosen or changed. | Existing recording-mode choice and server configuration |

These are examples, not mandatory final copy. Test the wording with creators and keep each message specific to the state actually on screen.

## The nudging types we should use in ZenGuide

We should not use all nudges everywhere. We should apply only the types that fit the current moment and the real state of the product. Below is the recommended mix for Zen Studio, expressed as real visual and interaction techniques rather than only text ideas.

### 1) Visual nudging techniques that fit Zen Studio

| Technique | What it looks like | Best use in Zen Studio | Example |
|---|---|---|---|
| **Focus highlight / field glow** | A subtle border or soft glow around the relevant field | Empty title, empty app URL, transcript box waiting for helpful structure | The title field gets a thin purple outline when blank |
| **Inline helper card** | A short box directly beneath the field or section | App URL instructions, transcript format help, review confirmation | A small card with “Why this matters?” and “Got it” |
| **Microcopy status text** | Very small explanatory text under the field | Voice, background music, effects, recording mode | “Optional, but it helps future viewers find this video.” |
| **Status pill or badge** | Compact label next to a section or stage | Ready, failed, in progress, needs attention | “Needs review” next to the job status |
| **Empty-state prompt** | A helpful message shown when the field or section is empty | Blank title, no transcript text, no app URL supplied | “Add the app URL before generating the script.” |
| **Inline checklist / mini-step rail** | A small step indicator near the actions the user must check | Review stage before recording | Step 1: Verify actions, Step 2: Start recording |
| **Inline CTA suggestion** | A small CTA button next to a helpful suggestion | “Use New video” from Screen Recorder | “Go to New video” with a route button |
| **Recovery banner** | A prominent but non-blocking status box | Failed job, retry flow, error summary | Red banner with “Retry” and a short explanation |
| **Progress milestone indicator** | Stage circle or step-state row | Script, review, narration, recording, render, sync check | A current-stage step stays active while others are done |
| **Contextual icon + label** | Small icon plus a sentence near the relevant section | Continuation after a full stage completes | “Ready — preview the video and download assets” |
| **Tooltip / hover helper** | Small popup near icon or label | Voice, music, effects explanation | Hovering the info icon reveals a 1-line description |
| **Dismissible help card** | Small message that can be closed or hidden | New user first run or first time a setting is chosen | “Got it” and “Hide tips” |
| **Progress step animation** | Gentle movement or active state on a target step | Recording progress or render progress | A small pulse or moving indicator while active |
| **Directional cue** | Arrow or pointer toward the relevant field | Highlighting a not-yet-filled setting | Small arrow to the right of a blank field |

These are the real visual techniques we should consider. They keep the product feeling guided without becoming noisy or gimmicky.

### 2) What type of nudge to use where

| Nudge type | Best use in Zen Studio | Real technique to apply | Example |
|---|---|---|---|
| **Attention nudging** | Highlight the next field or control that matters | Focus highlight, glow, border, directional cue | The title field gets a soft purple ring when blank |
| **Instructional nudging** | Explain what the user should enter or how to format the content | Inline helper card, microcopy under the field | “Paste the app URL. Keep the app running while recording.” |
| **Decision-support nudging** | Explain optional settings before the user chooses | Tooltip, icon + label, microcopy | “Voice and pace affect the narration. You can keep the current settings.” |
| **Correction nudging** | Help fix a missing or weak input | Empty-state prompt, recovery banner, inline validation text | “Check the app address or confirm the app is running.” |
| **Recovery nudging** | Help after a failure or interruption | Recovery banner, status badge, route CTA | “Recording failed. Retry opens the script review first.” |
| **Progress/status nudging** | Reduce uncertainty while work is running | Progress milestone indicator, active step animation, status pill | “Recording is underway. No action is needed.” |
| **Completion nudging** | Point to the next action after a successful result | Status pill, inline CTA, success banner | “Preview the video and check sync results before sharing.” |
| **Default/choice nudging** | Recommend a sensible starting point without forcing a choice | Default chip, selected-state label, helper text | “Background recording is ideal for app demos.” |
| **Framing nudging** | Reword technical settings in human terms | Microcopy, callout box, icon label | “Make the narration sound natural.” |
| **Timing nudging** | Show help only when it is relevant | Triggered helper card, empty-state logic, state-aware banner | Show title help only when the title is blank |
| **Confidence/assurance nudging** | Reassure the user they are on the right path | Inline status label, confirmation text, step CTA | “You are ready to proceed.” |

This is the right mix for Zen Studio because it stays helpful, clear, and respectful of creator control.

### Where these nudges should appear

The same New video screen can show multiple nudge types, but in a very controlled way:

- **App URL** → attention + instruction + correction
- **Narration / transcript** → instruction + correction + timing
- **Title** → attention + default/optional guidance
- **Voice / music / effects** → decision-support + framing + default
- **Review page** → confidence + instruction + completion
- **Recording/progress page** → progress + assurance + timing
- **Failed job page** → recovery + correction + completion
- **Ready page** → completion + status + decision support
- **Settings page** → default + framing + decision support
- **Screen Recorder** → correction + route-to-right-tool guidance

### Example surfaces that already match these nudge types

The following screenshots were created as concept overlays before implementation. They illustrate the visual direction; the live UI now includes a selected subset of these ideas, implemented as short, non-blocking hints and inline notes.

| Nudge type(s) | Surface | Screenshot |
|---|---|---|
| Attention + instruction + correction | App URL and transcript on the New video form | ![New video concept with app URL and transcript guidance](./ZenStudio-Guided-Experience-Proposed.png) |
| Instruction + correction + timing | Transcript structure guidance | ![Transcript guidance concept](./ZenGuide-02-Transcript-Proposed.png) |
| Confidence + instruction + completion | Review state before recording | ![Review checkpoint concept](./ZenGuide-03-Review-Proposed.png) |
| Progress + assurance + timing | Active recording / in-progress state | ![Progress nudge concept](./ZenGuide-04-Progress-Proposed.png) |
| Recovery + correction + completion | Failed job | ![Failure recovery concept](./ZenGuide-04-Failure-Proposed.png) |
| Completion + status + decision support | Ready / completed job | ![Ready-to-share concept](./ZenGuide-04-Ready-Proposed.png) |
| Default + framing + decision support | Recording mode in Settings | ![Settings recording-mode consequence concept](./ZenGuide-06-Settings-Proposed.png) |
| Correction + route guidance | Screen Recorder tool routing | ![Screen Recorder routing concept](./ZenGuide-07-Recorder-Proposed.png) |

### Technique visuals for the new nudging section

These images show the actual visual techniques we discussed: focus highlight, field glow, inline helper cards, microcopy, status pill or badge, and empty-state prompts. They are concept mockups on the real New video page, not shipped UI.

| Technique | Visual example |
|---|---|
| Field glow / focus highlight | ![Title field glow example](./ZenGuide-Technique-01-Title-Field-Glow.png) |
| Inline helper card | ![App URL helper card example](./ZenGuide-Technique-02-App-Url-Helper.png) |
| Empty-state prompt | ![Transcript empty-state example](./ZenGuide-Technique-03-Transcript-Empty-State.png) |
| Status badge + microcopy | ![Voice status badge and microcopy example](./ZenGuide-Technique-04-Status-Pill-Microcopy.png) |
| Step status / ready-state banner | ![Ready status and message example](./ZenGuide-Technique-05-Status-Field-Progress.png) |

These are the exact techniques we can reuse on the actual app pages. The idea is not to add a lot of extra UI, but to use the smallest helpful signal at the point where the creator needs it.

### The key rule: use nudges only where they actually help

We should not show every nudge type on every screen. The goal is to make the flow feel guided, not noisy.

- Use **Attention** only when the user is likely to miss the field.
- Use **Instruction** only when the form or process is ambiguous.
- Use **Recovery** only after a failed stage or a clear error.
- Use **Progress** only while work is running.
- Use **Completion** only when the job is ready or has succeeded.
- Use **Decision support** only where the setting changes the result.

This keeps the nudging clean and trustworthy.

## Real app screenshots and proposed experience

Screenshots below were captured from the running Zen Studio at `http://127.0.0.1:8010`. “Proposed” screenshots add browser-only concept overlays and remain illustrations, not exact captures of the current implementation. Names and app addresses are anonymized. The screenshots do not submit forms or change jobs.

### 1. Dashboard: surface a useful next step, not another alert

The dashboard already summarizes production and recent videos. A single status-aware suggestion can point a creator to a failed or unfinished run, without competing with the existing metrics.

| Current app | Proposed concept |
|---|---|
| ![Current dashboard](./ZenGuide-01-Dashboard-Before.png) | ![Dashboard with an optional attention nudge](./ZenGuide-01-Dashboard-Proposed.png) |

**Trigger:** show only when there is a relevant job that needs attention. Do not show a generic welcome card every time someone visits.

### 2. New video: guide people while they enter the inputs

This is the best first release surface: it is where a creator starts the main workflow and where simple clarifications can prevent avoidable confusion.

| Current app | Proposed URL guidance |
|---|---|
| ![Current New video form](./ZenStudio-Guided-Experience-Before.png) | ![New video form with an app URL nudge](./ZenStudio-Guided-Experience-Proposed.png) |

The proposed URL message explains what to paste and when the app must be available. The transcript card below illustrates an additional hint based on statistics the form already shows—not a score or an AI judgment of the writing.

![Transcript form with a proposed structure hint](./ZenGuide-02-Transcript-Proposed.png)

**Trigger examples:** when the URL is empty, explain the field; after the existing check reports a problem, explain the next correction; when transcript counts are available, offer a brief structure suggestion. Do not infer success from a click, or label a transcript “good” or “bad.”

### 3. Script review: make the human checkpoint unmistakable

Review is the trust checkpoint. Help creators compare drafted actions with the real app and explain what approval does. Keep **Redraft**, **Edit script**, and **Start recording** in the existing flow.

![Illustrative review state with an approval checkpoint nudge](./ZenGuide-03-Review-Proposed.png)

**This is an illustrative reconstruction, not a screenshot of a live review job.** No job was in review when the app was inspected. The screen is based on the real review components and demonstrates the recommendation: spell out that recording starts only after the creator chooses it.

### 4. In progress: clarify status and whether action is needed

Use the existing stage and progress information to explain what is happening. Keep routine progress quiet; reserve an interruption for a meaningful failure or a user decision.

![Illustrative active recording state with a stage-aware nudge](./ZenGuide-04-Progress-Proposed.png)

**This is an illustrative reconstruction.** No job was actively producing when the app was inspected. Its labels and stage are illustrative; the nudge must use live job state rather than a timer or guess.

### 5. Failure and completion: make recovery and delivery clear

Failed and completed job pages already have the most relevant information—stage progress, error/activity, retry, preview, sync results, and downloads. Add context alongside those controls, not in place of them.

| Real failed-job screen | Same screen with proposed recovery guidance |
|---|---|
| ![Real failed job in Zen Studio](./ZenGuide-04-Failure-Before.png) | ![Failed job with proposed recovery nudge](./ZenGuide-04-Failure-Proposed.png) |

| Real completed-job screen | Same screen with proposed ready-to-share guidance |
|---|---|
| ![Real completed job in Zen Studio](./ZenGuide-04-Ready-Before.png) | ![Completed job with proposed download and retry guidance](./ZenGuide-04-Ready-Proposed.png) |

The failure concept explains the existing retry path: a failed run with a script returns to review, so a creator can adjust the steps before another recording. The completion concept points to preview, sync checks, and downloads; it also clarifies that **Record again** begins a fresh review rather than silently reusing approval.

### 6. Library: explain status where people choose what to open

The Library is where creators return to find work. A concise status explanation can help them choose the right next action without adding a new workflow.

| Current app | Proposed status guidance |
|---|---|
| ![Current Library](./ZenGuide-05-Library-Before.png) | ![Library with proposed status guidance](./ZenGuide-05-Library-Proposed.png) |

**Trigger:** show the relevant explanation only when it can help with the current list or filter. Do not repeat the dashboard's failed-job alert on every page.

### 7. Settings and Screen Recorder: explain consequences and route correctly

Settings guidance should explain a real consequence at the point of choice. The manual Screen Recorder is distinct from scripted app-demo production, so its guidance should route creators to the right tool rather than imply both recording paths are interchangeable.

| Current Settings | Proposed recording-mode explanation |
|---|---|
| ![Current Settings page](./ZenGuide-06-Settings-Before.png) | ![Settings with a recording-mode consequence cue](./ZenGuide-06-Settings-Proposed.png) |

| Current Screen Recorder | Proposed route to scripted app demos |
|---|---|
| ![Current Screen Recorder page](./ZenGuide-07-Recorder-Before.png) | ![Screen Recorder with a route to New video](./ZenGuide-07-Recorder-Proposed.png) |

The Screen Recorder concept offers **New video** for creators who want narrated app steps. It must not promise manual capture works when the server reports it is unavailable.

## How it fits together

The simplest reliable design is a small UI layer that reads Zen Studio’s existing state and chooses at most one relevant hint. The existing API and job flow stay in charge.

```mermaid
flowchart LR
    A[Existing page, form, and job state] --> B[ZenGuide state adapter]
    B --> C[Small, explicit trigger rules]
    C --> D[One optional inline hint]
    D --> E[Creator decides]
    E --> A
    D --> F[Local dismiss / pause preference]
    A --> G[Existing Studio API and job workflow]
```

| Part | Plain-language explanation | Boundary |
|---|---|---|
| Existing page and job state | Provides facts such as a URL-check result, transcript counts, recording mode, stage, or error. | Never scrape pixels or infer a state that Zen Studio does not report. |
| Application adapter | Converts the host application's existing state into generic signals such as `error`, `input`, `review`, `in_progress`, or `completed`. | Product-specific code stays outside the reusable package. |
| Zen Guide core | Ranks signals and returns one presentation-ready suggestion. | Deterministic, app-independent, no DOM access, network calls, or actions. |
| Host UI | Presents the returned nudge using the host application's components and styling. | Does not block the page or hide controls; user controls any linked action. |
| Local preference | Remembers choices such as dismiss or pause on the device. | Store preference only—not URLs, transcript text, or job contents. |
| Existing API and workflow | Continues to create and run jobs and report their state. | No parallel job, approval, or progress system. |

### The existing workflow remains the source of truth

```mermaid
flowchart LR
    A[App URL + narration] --> B[Draft script]
    B --> C[Creator reviews / edits]
    C -->|Creator starts| D[Narration]
    D --> E[Browser recording]
    E --> F[Render video]
    F --> G[Audio/video sync check]
    G --> H[Ready: preview / download]
    D -->|Failure| X[Failed: inspect / retry]
    E -->|Failure| X
    F -->|Failure| X
    G -->|Failure| X
    X -->|Retry with script| C
    X -->|Retry script draft| B
```

ZenGuide should follow these existing transitions. In particular, it should not claim a retry always resumes at the failed step, and it should not suggest recording has started before the creator explicitly starts it.

## Rollout: small, testable, and reversible

| Phase | Scope | Ready to move on when… |
|---|---|---|
| **1. Validate the moments** | Show creators the screenshots. Ask where they hesitate, what they misunderstand, and which suggestions feel intrusive. Agree on the first hint copy. | The team has a small, ranked list of real user uncertainties. |
| **2. Pilot the creation flow** | Add optional URL and transcript guidance using the existing form state. Include a persistent way to pause or turn off tips. | Creators can complete the form with guidance on or off; no existing validation or action changes. |
| **3. Add workflow guidance** | Extend to review, recording mode, progress, failure, and ready states. Reuse existing job statuses and error details. | Every message matches a real state and every next step respects the current workflow. |
| **4. Tune or stop** | Compare a limited pilot with a baseline; remove or rewrite hints people repeatedly dismiss. | Evidence shows less confusion without added errors or interruptions. |

**Suggested MVP:** New video URL and transcript hints, plus a small “Guide” control to pause or resume help. Do not begin with every screen at once; build and validate the guide pattern on the primary creation flow, then extend it across the journey.

## How to tell if it helps

First establish a baseline, then compare the pilot. Treat improvement targets as hypotheses rather than promises.

| Measure | What it tells us |
|---|---|
| Form-to-script completion | Whether more creators get through the first creation step |
| Time to a valid app check and script draft | Whether creators reach a usable draft with less hesitation |
| Review edits and return-to-review behavior | Whether creators understand and use the approval checkpoint |
| First-run completion and retry outcomes | Whether workflow guidance helps people recover and finish |
| Hint dismissals, pauses, and repeat visits | Whether each hint is useful, noisy, or misplaced |
| Existing error rates and support questions | Whether help reduces confusion without causing regressions |

Do not optimize for hint clicks or time spent reading tips. The goal is a creator who understands the workflow and can finish a video—not more interaction with guidance.

## Trust, accessibility, and privacy rules

- **Creator stays in control:** never click, approve, edit, retry, or start a recording for them.
- **Explain, do not judge:** suggestions are supportive; transcript counts are context, not a quality score.
- **Use the state already available:** no new service is needed to decide which hint to show.
- **Keep content local:** do not send app URLs, transcripts, scripts, or page contents to a guidance service. Store only minimal local display preferences.
- **Make it optional:** allow dismissal and pause/resume; a dismissed tip must not return on every render.
- **Keep it accessible:** keyboard-operable controls, clear focus, screen-reader announcements only for meaningful changes, sufficient contrast, and no reliance on color alone.
- **Respect motion and layout:** avoid flashing or forced tours; do not cover focused inputs, sticky actions, or small-screen controls.
- **Fail open:** if guide state is missing or fails, the ordinary Zen Studio flow still works.
- **Be honest about capability:** show recording-mode and device limitations from the real app state; do not promise an unavailable capture path.

## Out of scope for this proposal

- A generative AI guidance agent or an agent that operates the target app
- A browser extension or guidance over arbitrary third-party websites
- A new server-side analytics or guidance service
- A second job/progress/approval workflow
- Interactive guidance embedded in exported videos
- Automatic action on errors or approval

These would add materially different product, privacy, and safety decisions and should not be implied by this strategy.

## Simple explanation to share with the team

> Zen Studio already knows what step a video is on. We can use that knowledge to give people one small hint exactly where they might need it: what to enter, what to review, whether they need to wait, and how to recover or download. The hint never takes control. We start with the New video form, measure whether it helps, and expand only when the evidence says it is useful.

**Decision requested:** approve a small, optional ZenGuide pilot for the New video form, with the rules and boundaries in this plan. The screenshots are visual proposals—not shipped product behavior.
