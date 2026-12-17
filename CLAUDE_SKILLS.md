# Claude Code skills in this workspace

A skill is a packaged set of instructions that Claude loads for one kind of task. Type `/<name>` in the chat to run one, or just describe the task: Claude picks the matching skill itself.

This list is the skills available in this Claude Code session (VS Code, zenvideo repo) on 2026-11-18. The repo has no project skills of its own (there is no `.claude/skills` folder).

## Code and review

| Skill | What it does | Example |
|---|---|---|
| `/code-review` | Reviews the current changes, a branch or a PR for bugs. Effort levels run from `low` (few, high-confidence findings) to `max`. `--fix` applies the fixes, `--comment` posts them on the PR. | `/code-review medium` |
| `/simplify` | Cleans up changed code: reuse, simpler logic, efficiency. It does not hunt for bugs. | `/simplify` |
| `/security-review` | A security review of the pending changes on the branch. | `/security-review` |
| `/init` | Writes a `CLAUDE.md` that documents the codebase for future sessions. | `/init` |
| `/run` | Starts the app (server, CLI, browser page) to see a change working. | `/run the studio` |

## Documents and files

| Skill | What it does |
|---|---|
| `docs` | Editable documents you can share and comment on: reports, proposals, guides, notes. They export to Word, PDF, Markdown or Google Docs. |
| `docx` | Creates or edits Word files (.docx, .dotx), including tracked changes and templates. |
| `pptx` | Creates, reads or edits PowerPoint decks (.pptx, .potx). |
| `xlsx` | Creates, cleans or edits spreadsheets (.xlsx, .csv, .tsv), with formulas and charts. |
| `pdf` | Reads, merges, splits, fills, watermarks or OCRs PDFs, and makes new ones. |
| `google-workspace` | Creates or changes Google Docs, Sheets and Slides. The Google connectors must be signed in first. |

## Pages, charts and diagrams (Artifacts)

| Skill | What it does |
|---|---|
| `artifact-design` | Design rules for web pages Claude publishes as private claude.ai Artifacts. |
| `artifact-diagramming` | Drawing clear diagrams (inline SVG) that show how something really works. |
| `artifact-capabilities` | Pages with live behaviour: shared data, polls, sign-up sheets, file uploads, asking Claude a question. |
| `dataviz` | Charts, graphs and dashboards in any library (matplotlib, plotly, d3...), with consistent, accessible colours. |

## Claude Code setup

| Skill | What it does | Example |
|---|---|---|
| `/update-config` | Changes `settings.json`: permissions, environment variables and hooks (automatic actions such as "after every edit, run X"). | "allow npm commands" |
| `/keybindings-help` | Changes keyboard shortcuts. | "rebind ctrl+s" |
| `/fewer-permission-prompts` | Finds the read-only commands you approve often and adds them to the allowlist. | `/fewer-permission-prompts` |
| `/plugin-authoring` | Builds a mod for Claude itself: a side panel, status line, slash command or hook. | |

## Automation

| Skill | What it does | Example |
|---|---|---|
| `/loop` | Runs a prompt again and again on an interval in this session. | `/loop 5m check the render` |
| `/schedule` | Cloud agents that run on a schedule (cron), or once at a set time. | "every Monday at 9, summarise new commits" |
| `workflow-authoring` | Reference for multi-agent workflow scripts. Used only when you ask for a workflow. | |

## Building with AI

| Skill | What it does |
|---|---|
| `claude-api` | Reference for the Claude API and Anthropic SDK: model IDs, prices, streaming, tool use, caching. It stays out of the way when the project uses another provider (this repo uses Azure OpenAI). |
| `skill-creator` | Creates and tests new skills. Use it to package our own steps, for example "make an explainer video" or "make a pitch deck", as a project skill. |

## Personal

| Skill | What it does |
|---|---|
| `/morning` | A morning brief page, or sets it up as a weekday task. |
| `import-memory` | Imports a memory export from another AI assistant into Claude's memory. |

## Skill files inside this repo's libraries (not loaded)

Some installed packages ship their own skill files for AI agents. Claude Code does not load them on its own here, but they can be copied into `.claude/skills/` to turn them on:

- `explainer/hyperframes/node_modules/hyperframes/dist/skills/`: `hyperframes`, `hyperframes-cli`, `media-use`
- `.venv/Lib/site-packages/playwright/.../skills/`: `playwright-cli`, `playwright-component-testing`, `playwright-trace`
- `.venv/Lib/site-packages/fastapi/.agents/skills/fastapi`
- `.venv/Lib/site-packages/streamlit/.agents/skills/developing-with-streamlit`

Note: these come from downloaded packages, so read one before turning it on. Our explainer pipeline sets `HYPERFRAMES_SKIP_SKILLS=1`, which keeps HyperFrames from installing its skills automatically.
