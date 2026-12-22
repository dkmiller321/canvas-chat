# PRD: Canvas Chat — LLM chat with documents and diagrams

Sep 24, 2026

## Overview

Canvas Chat (working title) is a self-hosted web app where you chat with an LLM and it produces editable documents and diagrams beside the conversation. It is a fresh build from an empty repo, recreating the core behaviour of three open-source products rather than extending any of them.

| Reference product | What we recreate | What we skip |
| --- | --- | --- |
| Open WebUI | Chat UI: conversations, history, streaming, model picker, markdown and code rendering | Plugins, RAG pipelines, multi-backend admin, branding |
| Open Canvas (LangChain) | Side-by-side canvas: the LLM writes a document, you edit it, you highlight text and ask for changes, versions | LangGraph Studio setup, reflection agent, code-only artifacts (later) |
| Excalidraw | Hand-drawn style whiteboard: draw, edit, export | Real-time collaboration rooms, libraries marketplace |

**The problem.** Chat UIs produce walls of text you then copy elsewhere to edit, and diagram tools know nothing about the conversation. The value is one place where the LLM drafts a document or diagram, you refine it by hand or by asking, and both of you always work from the same current version.

## Goals and non-goals

Version 1 succeeds when one user can go from a prompt to a polished, exported document or diagram without leaving the app.

**Goals**

1. A chat experience on par with Open WebUI for daily use: streaming, history, markdown, code blocks, model choice.
2. A document canvas on par with Open Canvas: AI drafts, manual edits, highlight-to-edit, version history.
3. A diagram canvas on par with Excalidraw's single-user editor: AI-generated diagrams you can then edit freely.
4. The LLM always sees the current state of the artifact, including your manual edits.
5. Export to the formats people actually send: Markdown, PDF and DOCX for documents; PNG and SVG for diagrams.
6. Runs with one `docker compose up` on a laptop.

**Non-goals for v1**

- Real-time multi-user collaboration (no Yjs, no shared cursors).
- Public hosting, billing, or multi-tenant scale.
- RAG over uploaded file libraries, web search, or plugin marketplaces.
- Mobile-native apps; the web app must be usable on mobile but is not optimised for it.
- Long-term memory across chats (a candidate for v2).

## Users and user stories

The primary user is you: a technical person running the app locally, writing plans, specs and architecture diagrams. v1 is single-user with no login; multi-user accounts are out of scope.

| # | As a user, I want to… | So that… |
| --- | --- | --- |
| U1 | chat with a model and see the reply stream in | it feels as fast as Open WebUI |
| U2 | return to a past conversation from a sidebar | I can pick work back up |
| U3 | ask for a document and have it open in a canvas beside the chat | I get an editable draft, not a wall of text |
| U4 | edit the document by hand and then ask the AI to continue | it builds on my changes, not its old draft |
| U5 | highlight a passage and ask to rewrite, shorten or expand it | I change one part without regenerating everything |
| U6 | use quick actions (change length, reading level, tone, add emoji, translate) | common edits are one click |
| U7 | ask for a diagram and get an editable Excalidraw drawing | I can fix the layout myself |
| U8 | ask the AI to change an existing diagram (add a node, restyle) | it modifies my drawing instead of redrawing it |
| U9 | step back through versions of any artifact | I can undo an AI change I didn't like |
| U10 | export a document as PDF or DOCX and a diagram as PNG or SVG | I can send it to someone |
| U11 | open several artifacts from one conversation | a plan and its diagram live together |

## Functional requirements

Priority: P0 = v1 must have, P1 = v1 should have, P2 = later.

### Chat

| ID | Requirement | Priority |
| --- | --- | --- |
| C1 | Streaming replies token by token, with a stop button | P0 |
| C2 | Markdown rendering with syntax-highlighted code blocks and copy buttons | P0 |
| C3 | Conversation sidebar: new, rename, delete, search by title | P0 |
| C4 | Model picker per conversation (any OpenAI-compatible or OpenRouter model) | P0 |
| C5 | Auto-generated conversation titles | P1 |
| C6 | Edit and resend a user message; regenerate the last reply | P1 |
| C7 | Tool activity shown inline ("Writing document…", "Updating diagram…") | P0 |
| C8 | Image and file attachments as model input | P2 |

### Document canvas (Open Canvas parity)

| ID | Requirement | Priority |
| --- | --- | --- |
| D1 | Canvas panel opens beside the chat when a document is created; resizable split, collapsible | P0 |
| D2 | Rich-text editor (headings, lists, tables, code, links) that reads and writes Markdown | P0 |
| D3 | AI creates a document via a tool call; content streams into the canvas live | P0 |
| D4 | AI edits an existing document with targeted find-and-replace edits, not full rewrites | P0 |
| D5 | Highlight text → floating "Ask AI" box → edit applies to that selection only | P0 |
| D6 | Quick actions: length, reading level, tone, translate, add emoji, fix grammar | P1 |
| D7 | User-defined custom quick actions | P2 |
| D8 | Code artifacts with a code editor and language selection | P2 |
| D9 | Diff view showing what the AI changed before accepting | P1 |

### Diagram canvas (Excalidraw parity)

| ID | Requirement | Priority |
| --- | --- | --- |
| G1 | Embedded Excalidraw editor with its full single-user toolset | P0 |
| G2 | AI creates a diagram by writing Mermaid, converted to editable Excalidraw elements | P0 |
| G3 | AI creates freeform diagrams via Excalidraw's element skeleton API | P1 |
| G4 | AI modifies an existing diagram (add, remove, relabel, restyle elements) using a compact element summary | P1 |
| G5 | Manual drawing changes autosave as new versions | P0 |
| G6 | Selecting elements and asking the AI about them scopes the request to that selection | P2 |

### Artifacts and versions

| ID | Requirement | Priority |
| --- | --- | --- |
| A1 | Every artifact belongs to a conversation; one conversation can hold many | P0 |
| A2 | Every AI or manual change creates an immutable version, tagged with its author (user or AI) | P0 |
| A3 | Version switcher: view, restore, or branch from any version | P0 |
| A4 | Artifacts appear as clickable cards in the chat that reopen the canvas | P0 |
| A5 | The current artifact state is sent to the model on every turn | P0 |

### Export

| ID | Requirement | Priority |
| --- | --- | --- |
| E1 | Documents: Markdown and PDF | P0 |
| E2 | Documents: DOCX | P1 |
| E3 | Diagrams: PNG and SVG (Excalidraw's built-in export) and `.excalidraw` JSON | P0 |
| E4 | Embed a diagram inside a document | P2 |

### Accounts

| ID | Requirement | Priority |
| --- | --- | --- |
| U-1 | Single user, no login; the app binds to localhost by default | P0 |
| U-2 | Settings page sets the default model and the cheaper task model | P1 |
| U-3 | Multi-user accounts with per-user data isolation | P2 |

## Non-functional requirements

| Area | Requirement |
| --- | --- |
| Latency | First streamed token visible under 1 s after the provider responds; canvas opens within 300 ms of the tool call starting |
| Canvas performance | Documents up to ~20,000 words and diagrams up to ~500 elements stay responsive |
| Reliability | A dropped stream never loses a saved artifact version; partial AI edits are discarded, not half-applied |
| Security | API keys only on the server; app listens on 127.0.0.1 unless explicitly configured; no login in v1 |
| Deployment | One `docker compose up`: app and Postgres. No other required services in v1 |
| Configuration | All settings from environment variables, validated once at startup |
| Testability | E2E tests written before features; they run against a scripted mock model (MOCK_LLM=1) so results are deterministic; a small smoke suite hits the real model; unit tests for tools and edit logic |
| Accessibility | Keyboard-navigable chat and canvas; WCAG AA colour contrast; light and dark themes |
| Cost control | Title generation and quick actions can use a cheaper model than the main chat |

### Licensing

We copy **functionality**, not code, by default. Where code is reused it must be under a permissive licence, with attribution kept.

| Project | Licence | Implication |
| --- | --- | --- |
| Open WebUI | Custom BSD-3 variant with a branding clause | Do not reuse its code; recreate the UX independently |
| Open Canvas | MIT | Patterns and code may be reused with attribution |
| Excalidraw | MIT | Embed the `@excalidraw/excalidraw` package directly |
| Tiptap (core) | MIT | Use only the free core extensions; Pro extensions are paid |

## Technical architecture

One TypeScript codebase: a Next.js app serves the UI and the API, calls the LLM through the Vercel AI SDK, and stores everything in Postgres.

```mermaid
flowchart LR
  B[Browser<br/>Chat + Canvas] -->|SSE stream| API[Next.js route handlers<br/>AI SDK streamText]
  API -->|tool calls| T[Artifact tools]
  API --> LLM[OpenRouter / OpenAI-compatible]
  T --> DB[(Postgres)]
  API --> DB
```

The browser streams chat over SSE; tool calls write artifact versions to Postgres and stream the new content to the open canvas.

### Stack

| Layer | Choice | Why |
| --- | --- | --- |
| Framework | Next.js (App Router) + TypeScript | UI and API in one repo, streaming built in |
| LLM | Vercel AI SDK with the OpenRouter provider | Streaming, tool calling and `useChat` hooks without a separate agent service |
| UI kit | Tailwind + shadcn/ui | Fast, owned components, no lock-in |
| Document editor | Tiptap (core) with Markdown import/export | Headless, extensible, supports selection-based AI edits |
| Diagram editor | `@excalidraw/excalidraw` + `@excalidraw/mermaid-to-excalidraw` | The real Excalidraw editor, plus reliable AI generation via Mermaid |
| Database | Postgres + Drizzle ORM | Typed schema and migrations |
| Auth | None in v1 | Not needed in v1 (single user, local only) |
| Export | Server-side Markdown → PDF (headless Chromium) and `docx` library | PDF and DOCX without a separate service |
| Tests | Vitest for logic, Playwright for end-to-end | Covers tools and the P0 user stories |

### Data model

| Table | Key columns | Notes |
| --- | --- | --- |
| `settings` | key, value | Default model, task model |
| `conversations` | id, title, model, updated_at | Sidebar list |
| `messages` | id, conversation_id, role, parts (JSON), created_at | Stores AI SDK message parts, including tool calls |
| `artifacts` | id, conversation_id, kind (`document` \| `diagram`), title, current_version_id | One row per artifact |
| `artifact_versions` | id, artifact_id, version_no, content, author (`user` \| `ai`), created_at | Immutable. Documents store Markdown; diagrams store Excalidraw scene JSON |

### Agent tools

| Tool | Input | Effect |
| --- | --- | --- |
| `create_document` | title, markdown | New document artifact, version 1, opens the canvas |
| `edit_document` | artifact_id, list of {find, replace} | Applies exact-match edits; fails the whole call if any find is missing, so the model retries |
| `rewrite_selection` | artifact_id, selected text, instruction | Used by highlight-to-edit and quick actions |
| `create_diagram` | title, mermaid (or element skeleton) | Converted to Excalidraw elements in the browser, saved as version 1 |
| `update_diagram` | artifact_id, operations (add, remove, relabel, restyle by element id) | Applied to the current scene, saved as a new version |

### Context the model gets each turn

- The system prompt and the conversation history.
- For each artifact in the conversation: its id, kind, title and version number.
- The full current content of the artifact open in the canvas: Markdown for documents, a compact element list (id, type, label, position, connections) for diagrams, never the raw scene JSON.

## Milestones

Build in eight stages, one per working session, and don't start a stage until the previous one runs end to end.

| Stage | Scope | Done when |
| --- | --- | --- |
| 0. Skeleton | Repo, Next.js, Tailwind, shadcn, Drizzle, Postgres in Compose, env validation, CI running tests | `docker compose up` serves an empty page and migrations run |
| 1. Chat | `useChat` + `streamText` via OpenRouter, markdown and code rendering, stop button (C1, C2, C4) | A streamed reply renders in the browser |
| 2. Persistence | Conversations, messages, sidebar (C3, U-1) | Refreshing the page keeps history and the sidebar lists past chats |
| 3. Document canvas | Split pane, Tiptap, `create_document`, artifact tables, versions (D1–D3, A1–A5) | Asking for a document opens it in the canvas and saves version 1 |
| 4. Document editing | `edit_document`, highlight-to-edit, quick actions, diff view (D4–D6, D9) | A manual edit, then an AI edit, produces versions 2 and 3 with the manual edit intact |
| 5. Diagram canvas | Excalidraw panel, `create_diagram` via Mermaid, autosave (G1, G2, G5) | Asking for a flowchart produces an editable drawing |
| 6. Diagram editing | `update_diagram`, compact element context, skeleton-API diagrams (G3, G4) | "Add a cache between API and DB" modifies the existing drawing |
| 7. Export and polish | Markdown, PDF, DOCX, PNG, SVG export; titles; regenerate; themes (E1–E3, C5, C6) | Each export opens correctly in its target app |

## Success metrics, risks and open questions

### Success metrics

| Metric | Target for v1 |
| --- | --- |
| AI document edits that apply without a retry | ≥ 90% |
| AI-generated diagrams that render without errors | ≥ 95% |
| Manual edits lost after an AI edit | 0 |
| Time from prompt to an exported PDF or PNG | under 2 minutes |
| You choose it over Open WebUI and a separate diagram tool for a week | Yes |

### Risks

| Risk | Likelihood | Mitigation |
| --- | --- | --- |
| Find-and-replace edits fail when the model misquotes text | High | Exact-match check, return the failing snippet to the model, allow one automatic retry, fall back to a full rewrite for short docs |
| Markdown ↔ Tiptap round-trips lose formatting | Medium | Limit v1 to Markdown-representable nodes; round-trip tests on sample docs |
| LLM-written Excalidraw layouts look messy | High | Default to Mermaid conversion; use raw skeletons only for freeform sketches |
| Diagram JSON is too large for the context window | Medium | Send a compact element summary, never the raw scene |
| Scope creep into collaboration, RAG or plugins | High | Non-goals list; any addition needs a new stage in this PRD |
| Excalidraw bundle size slows first load | Low | Lazy-load the diagram canvas only when a diagram opens |

### Open questions

- [ ] Product name: keep "Canvas Chat" or choose another?
- [x] Accounts: decided, single user with no login in v1
- [ ] Should cross-chat memory (like Honcho in agent-home) move from v2 into v1?
- [ ] Is PDF export enough for v1, with DOCX moved to P2?
- [ ] Which default model, and which cheaper model for titles and quick actions?

### References

- [Open WebUI](https://github.com/open-webui/open-webui)
- [Open Canvas](https://github.com/langchain-ai/open-canvas)
- [Excalidraw](https://github.com/excalidraw/excalidraw)
- [Mermaid to Excalidraw](https://github.com/excalidraw/mermaid-to-excalidraw)

## Addendum A — v1.1 parity stages (Sep 24, 2026)

Requested by the owner after v1 delivery: bring document and diagram editing up to Open Canvas and mainstream editors. These stages extend the milestones table; the non-goals are unchanged. New scenarios are E2E-28 onward in `docs/E2E_TESTS.md`.

| Stage | Scope | Done when |
| --- | --- | --- |
| 8. Artifact essentials | New blank document/diagram, rename, delete, copy Markdown, **branch from version** (closes the A3 gap), raw-Markdown view, word count, outline | A branched copy of v1 exists beside the original, and blank artifacts can be created without the AI |
| 9. Formatting | Formatting toolbar, "/" slash menu, task lists, table row/column controls | Bold, lists, task items and tables round-trip to Markdown |
| 10. Code artifacts (D8) | `create_code` tool, CodeMirror editor, language picker, code quick actions, code export | The AI writes a script into a code canvas and edits it in place |
| 11. Diagram embeds (E4) | Insert a live diagram into a document; PDF, DOCX and Markdown exports include it | A document shows the current drawing and its exports contain the image |
| 12. Diagram selection edits (G6) | Select shapes, then Ask AI to change only those | Only the selected shapes change |
| 13. Diagram styles and layout | Style presets (Colourful, Monochrome, Clean, Sketchy), AI restyle, Tidy-up auto-layout | One click restyles the whole drawing; tidy-up removes overlaps and keeps connections |
| 14. More diagram types | Editable sequence, class, state, ER and mind-map diagrams; Mermaid source view and edit | Each type converts to editable shapes, not an image |
| 15. Diagram files and library | Import `.excalidraw`, a persisted shape library, transparent and dark exports | An imported file becomes a new version; library items survive a reload |

New requirements:

| ID | Requirement | Priority |
| --- | --- | --- |
| D10 | Formatting toolbar and "/" slash menu for every block the Markdown round-trip supports | P1 |
| D11 | Task lists and table editing controls | P1 |
| D12 | Blank artifacts, rename, delete, copy, raw-Markdown view, word count, outline | P1 |
| G7 | Style presets, AI restyle and tidy-up layout | P1 |
| G8 | Sequence, class, state, ER and mind-map diagrams stay editable | P1 |
| G9 | Import `.excalidraw`, persisted library, transparent/dark export | P2 |

D8 (code artifacts), E4 (embed a diagram) and G6 (selection-scoped diagram requests) move from P2 into this addendum. D7 (custom quick actions) stays P2.

## Addendum B — v1.2 diagram formats (Sep 25, 2026)

Requested by the owner: "I don't want it to be just Mermaid." Diagrams can now be written in a neutral graph format and in three more diagram languages. Every format becomes the same editable Excalidraw shapes. New scenarios are E2E-50 onward in `docs/E2E_TESTS.md` §5.

| Stage | Scope | Done when |
| --- | --- | --- |
| 16. Diagram formats (G10) | `create_diagram` accepts a neutral **graph** (nodes, edges, groups, direction) and **source** in Graphviz DOT, PlantUML or D2, as well as Mermaid and element skeletons. The source panel edits any of these languages and redraws from it. | Each format becomes editable shapes with its labels, and groups become frames around their members |

| ID | Requirement | Priority |
| --- | --- | --- |
| G10 | Diagrams from a neutral graph, Graphviz DOT, PlantUML and D2, with the source viewable and editable | P1 |

Supported language subsets are listed in `docs/DECISIONS.md` #23. Unsupported syntax fails with a line-numbered error that the model sees and can correct.

## Addendum C — v1.3 model evals (Dec 13, 2026)

Requested by the owner: "a feature that allows users to easily run evals", narrowed the same day to one use case, **deciding whether to switch models**. Every user has to pick a default model and a task model from the several hundred on OpenRouter, and today the only way to judge one is to use it for days. This addendum adds a built-in test suite that runs the app's own tasks against one or more models and shows pass rate, speed and cost side by side.

It also measures two v1 success metrics that have never been measured (edits that apply without a retry, diagrams that render without errors), and it gives the open question about the default and task models a way to be answered. The non-goals are unchanged.

Scenarios E2E-53 onward and mock scripts S30 onward go in `docs/E2E_TESTS.md` §6. They must be written before any code: stages 17 and 18 are not ready to build until they exist.

### Terms

| Term | Meaning |
| --- | --- |
| Suite | The list of cases that ships with the app. Its version number changes whenever a case or a check changes. |
| Case | A starting state (nothing, a document or a diagram), a request, and code checks on the result |
| Attempt | One execution of a case on one model. Each case gets several attempts, because model output varies. |
| Run | The suite executed on one to four models |

### User stories

| # | As a user, I want to… | So that… |
| --- | --- | --- |
| U12 | test a model I'm considering against the one I use now | I know before switching whether it handles my documents and diagrams |
| U13 | see what a run will cost before it starts, and cap it | testing never surprises me with a bill |
| U14 | open a failed attempt and see what the model sent | I can judge whether that failure matters to me |
| U15 | make a tested model my default or task model from the results | acting on the result is one click |

### How a run works

1. The user opens **Evals** from the sidebar. The current default model is already selected.
2. They add up to three more models: any model in `ALLOWED_MODELS`, or any OpenRouter model id. A typed id is checked against OpenRouter's public model list, and must exist and support tool calling.
3. The page shows how many model calls the run will make and an estimated cost for each model. The user can untick task groups, change the number of attempts per case and change the spending cap.
4. The user starts the run. Progress is shown per model. Cancel stops the run within a few seconds and keeps the attempts that finished.
5. The results show the models side by side. Any attempt can be opened.
6. A tested model can be made the default or the task model.

### Stages

| Stage | Scope | Done when |
| --- | --- | --- |
| 17. Eval engine and suite | The built-in suite (cases, starting states, checks) for the ten task groups below; a runner that executes it with the live prompts and tools in a sandbox; run and result storage; cost recording, the spending cap and cancel; the run API | A run on the two mock models stores one result for every model, case and attempt, with the pass counts the mock scripts define, and adds no rows to `conversations`, `messages`, `artifacts` or `artifact_versions` |
| 18. Evals page | `/evals`: model selection, estimate, live progress and cancel, comparison table, attempt detail, run history, set as default or task model | Testing two models from the page ends in a side-by-side table; a failed attempt opens to show the failed check and what the model sent; one click makes a tested model the default |

### Requirements

| ID | Requirement | Priority |
| --- | --- | --- |
| M1 | A built-in suite covers every AI entry point of the app (see "The built-in suite"). It needs no setup and contains no user data. | P0 |
| M2 | A case runs through the same instructions, tool definitions, context format, retry limits and deadlines as the live feature it mirrors. The code is shared, not copied. | P0 |
| M3 | Runs are sandboxed. Starting states exist only in memory and results only in the eval tables. A run never reads or writes the user's conversations or artifacts. | P0 |
| M4 | Every attempt is scored by code checks alone. Its outcome is pass, fail (with the failed check and a reason) or not run. | P0 |
| M5 | Each case gets N attempts per model: 3 by default, 1 to 10 allowed | P0 |
| M6 | One run tests one to four models. A model is any `ALLOWED_MODELS` entry, or any OpenRouter id that exists and supports tool calling. | P0 |
| M7 | Before a run starts, the page shows the number of model calls and an estimated cost per model, from OpenRouter's published prices. It shows "unknown" when no price is available. | P0 |
| M8 | A spending cap per run, $2.00 by default. A run whose estimate is above the cap cannot start. A run stops when its recorded cost reaches the cap. Recorded cost is what OpenRouter reports for each call. | P0 |
| M9 | A run can be cancelled, and finished attempts are kept. Closing the page does not stop a run. Only one run is active at a time. | P0 |
| M10 | A comparison table: for each model and task group, passes out of attempts; for each model, median time per attempt and total cost | P0 |
| M11 | Attempt detail: outcome, failed check and reason, the model's text and tool calls, time, tokens and cost | P0 |
| M12 | The edit groups report "applied first try" separately from "applied after a retry" | P0 |
| M13 | A tested model can be set as the default or the task model from the results. For a model outside `ALLOWED_MODELS`, the page shows the line to add to `.env` instead. | P1 |
| M14 | Run history: list, reopen and delete past runs. Results from different suite versions never appear in one table. | P1 |
| M15 | The user chooses which task groups a run includes | P1 |
| M16 | A model's latest results are reused instead of re-run when the suite version, groups and attempts match | P2 |

### The built-in suite

Each group mirrors one way the app calls a model. "Role" says which setting the group informs: the default model (main) or the cheaper task model.

| Group | Mirrors | Role | Starting state | An attempt passes when |
| --- | --- | --- | --- | --- |
| Chat answer | Chat reply (C1) | Main | None, or an open document | The model answers in text and calls no tool |
| Create document | `create_document` (D3) | Main | None | One document is created, with a title, a single top-level heading and the sections asked for |
| Edit document | `edit_document` (D4) | Main | A document | The edit applies, the requested change is present, and every other line is unchanged |
| Rewrite selection | Highlight-to-edit (D5) | Main | A document and a selected passage | The passage is replaced, the rest is unchanged, and no tool-call markup leaks into the text |
| Quick actions | Quick actions (D6) | Task | A document | A rewrite is returned, the headings survive, and the action's own check holds (for example, "shorter" cuts the word count by at least 20%) |
| Title | Auto title (C5) | Task | A first message | The title is a single short line with no Markdown |
| Create code | `create_code` (D8) | Main | None | One code artifact is created in the language asked for, with no Markdown fence around the code |
| Create diagram | `create_diagram` (G2, G3, G8, G10) | Main | None | The diagram passes the app's own validation and contains the nodes, connections and groups asked for |
| Edit diagram | `update_diagram` (G4) | Main | A diagram | The operations apply, existing shapes keep their ids, and the requested change is present |
| Edit selected shapes | "Ask AI" on shapes (G6) | Main | A diagram and selected shapes | The operations stay inside the selection, and the requested change is present |

- **Size.** At least three cases per group, and 30 or more in total. The cases and their thresholds are code, versioned with the suite.
- **Real failures.** The cases include the failures found in real-model testing on Sep 25, 2026: misquoted find text, invalid Mermaid, a group with no members, a whole-diagram restyle when only some shapes are selected, and a whole-document rewrite.
- **Diagram kinds.** Diagram cases ask for flowcharts, architecture diagrams with groups, and class, state and ER diagrams. The model may answer in any accepted format (Mermaid, graph, DOT, PlantUML, D2 or element skeletons). Sequence diagrams are left out, because the app converts them only in the browser and the server cannot check them.
- **Starting states** are written for the suite. Nothing from the user's conversations is ever sent in a run.

### Scoring and results

- **Pass** means every check held within the live feature's own limits, including the retry the live feature allows.
- **Fail** covers what the user would experience as a failure: a failed check, a malformed tool call, no tool call where one was needed, or a timeout at the live feature's deadline.
- **Not run** covers what is not the model's answer: a rate limit, a network error or a provider error that persists after one retry, and attempts that a cancel or the cap prevented. Not-run attempts are left out of pass rates and shown as a count.
- Pass rates are always shown as counts ("7 of 9"), because the samples are small. The page does not name a winner.
- For each model after the first, one factual line compares it with the first: how many more or fewer attempts passed, how many times faster or slower it was, and how many times the cost.

### Cost and limits

- The estimate is the number of calls, times each case's prompt size plus a fixed allowance for output, times the published price. It is labelled as an estimate.
- At most four model calls are in flight at once.
- An attempt ends as soon as its checks can be decided, so no call is made only to collect a closing remark.
- The run executes inside the app's server process. There is no queue and no new service. A run that is still marked as running when the server starts is marked as interrupted.

### Data model

| Table | Key columns | Notes |
| --- | --- | --- |
| `eval_runs` | id, suite_version, models (JSON), groups (JSON), attempts_per_case, cost_cap, status (`running` \| `done` \| `cancelled` \| `capped` \| `interrupted`), created_at, finished_at | One row per run |
| `eval_results` | id, run_id, model, case_id, attempt_no, outcome (`pass` \| `fail` \| `not_run`), failed_check, reason, first_try, duration_ms, input_tokens, output_tokens, cost, transcript (JSON) | One row per attempt. Immutable. |

Cases live in code, not in the database. `POST /api/test/reset` also clears both tables.

The only change to existing code paths is that the tool definitions take an artifact store: the Postgres one in the app, an in-memory one in a run. The existing E2E suite guards that change.

### Non-functional requirements

| Area | Requirement |
| --- | --- |
| Testability | With `MOCK_LLM=1`, the mock answers every case deterministically: `mock/alpha` passes every case and `mock/beta` fails a fixed, documented subset. Mock calls report fixed token counts and a fixed price, so the estimate, the recorded cost and the cap can be asserted. Nothing is fetched from OpenRouter in mock mode; the model list is a fixed mock list. One `@smoke` scenario runs a single group on the real task model. |
| Duration | A full run on one model at default settings finishes within 10 minutes when the model answers a call in under 10 s |
| Security | The API key stays on the server. A typed model id is validated before any call is made with it. |
| Dependencies | No new runtime dependency |

### Out of scope

- Cases or suites written by the user, and saving a chat turn as a case.
- Scoring by a judge model or by a human.
- Side-by-side chat with several models.
- Scoring real conversations, and reliability statistics from real use.
- Comparing prompt variants.
- Scheduled runs, CI runs, and exporting or sharing results.
- Sequence diagram checks.
- Changing `ALLOWED_MODELS` from the UI. It stays in `.env`.

### Success metrics

| Metric | Target |
| --- | --- |
| Time from opening the Evals page to a finished comparison of two models | Under 15 minutes, with no setup beyond choosing the models |
| Rows a run writes to conversations, messages, artifacts or artifact versions | 0 |
| Agreement with hands-on experience | On `inclusionai/ling-3.0-flash-vl`, if it is still available, "Edit selected shapes" scores clearly below that model's other groups, as found by hand on Sep 25, 2026 |
| Repeatability | Two runs of the same model at default settings differ by under 10 points in overall pass rate |
| Estimate accuracy | The recorded cost of a completed run is no more than twice its estimate |

### Risks

| Risk | Likelihood | Mitigation |
| --- | --- | --- |
| The suite is too easy or too hard to separate models | Medium | Build cases from real failures; check the result against the Sep 25 findings; version the suite so cases can be tuned |
| Small samples are read as real differences | High | Counts instead of bare percentages; three attempts per case; no automatic winner |
| A run costs more than expected | Medium | Estimate, cap, cancel, a limit on calls in flight, and the live deadlines and output caps |
| Rate limits on free or small providers | Medium | Four calls at once at most; provider errors are retried once and then counted as not run, never as a fail |
| Eval prompts drift from the live ones | Medium | Shared code (M2), and a unit test that fails if a run builds its instructions or tools differently from the live feature |
| A diagram that fails only in the browser passes on the server | Low | Only kinds the server can validate are in the suite; the page states this limit |
| OpenRouter's model list or prices are unavailable | Low | Allowed models can still be tested; the estimate shows "unknown"; the cap still applies to recorded cost |

### Open questions

- [ ] Are a $2.00 cap and three attempts per case the right defaults?
- [ ] Should a tested model be addable to the allowed list from the UI? This addendum keeps `ALLOWED_MODELS` in `.env`.
- [ ] Is the page called "Evals" or "Model tests"?
- [ ] Which comes next: saving a chat turn as a case, side-by-side chat, or reliability statistics from real use?

## Addendum D — v1.4 modules and video (Dec 14, 2026)

**Status: accepted by the owner on Dec 14, 2026.** The scenarios are in `docs/E2E_TESTS.md` §7. The open questions at the end are still open; the build uses the defaults written here until the owner answers them.

Requested by the owner: to keep using Canvas Chat as "a project to build on when I have new ideas and features", to make it modular with one feature area in each module, and to bring in the ClipGen project "so I have a way to generate videos in canvas chat". The modules the owner named were normal chat, generate diagrams, run evals and generate videos.

This addendum does two things. It gives the app a module structure, so that a new feature is added beside the existing ones and not woven through them. And it adds the first feature built on that structure: video clips, ported from the owner's ClipGen project (`../ClipGen`), a separate storefront app that turns a typed idea into a 5-second clip.

The non-goals are unchanged, with one clarification. A module is part of this repository and is built with the app. Plugins loaded at run time, third-party modules and a marketplace stay non-goals.

Scenarios E2E-67 onward and the mock scripts for stills and video go in `docs/E2E_TESTS.md` §7. They must be written before any code.

### Terms

| Term | Meaning |
| --- | --- |
| Core | What every module uses: the shell (sidebar, settings page, themes), the database, the env, the model provider, and the artifact store with its versions |
| Module | One feature area with its own folder, tables, pages and API. It is built into the app, not loaded at run time. |
| Page module | A module that is reached from its own sidebar entry and adds nothing to chat. Evals and Video are page modules. |
| Clip | One idea taken through to a video: the idea, its two prompts, its still and its video |
| Still | The image a clip starts from. It is the video's first frame. |
| Video attempt | One video job for a clip. A clip gets at most two. |

### User stories

| # | As a user, I want to… | So that… |
| --- | --- | --- |
| U16 | add my next idea as its own module | the features I already rely on don't change when I do |
| U17 | switch off a feature I'm not using | the sidebar shows only what I use |
| U18 | type an idea and see a still before any video is made | I only pay for a clip I already like the look of |
| U19 | see what a still and a clip will cost before I start them, and cap my spending | generating never surprises me with a bill |
| U20 | watch progress, then play and download the clip | I can use it anywhere |
| U21 | find and reopen every clip I've made | I don't lose a clip when I close the tab |
| U22 | choose the image model and the video model, with their prices | I can trade quality against cost |
| U23 | add a picture of my own subject | the clip shows my subject and not a look-alike |

### Part 1: Modules

**Where the code is today.** Evals is already close to a module: it has its own page, API routes, tables and folders. But the shell names it by hand in three places: the sidebar link, the startup step and the test reset. Chat, documents, code and diagrams are one body of code. More than 30 source files outside the diagram code refer to diagrams, among them the chat view, the canvas panel, the model's context, document export and the eval checks.

#### The modules

| Module | Owns | Sidebar | Can be switched off |
| --- | --- | --- | --- |
| Chat | Conversations, messages, the document and code canvases, quick actions, document export | New chat and the conversation list | No |
| Diagrams | The diagram tools, the diagram canvas, formats, styles and layout, embeds, the shape library, diagram export | None: a diagram is made in a chat | No |
| Evals | The suite, runs and results, `/evals` | Evals | Yes |
| Video | Clips, stills, video jobs, media files, spend, `/video` | Video | Yes |

- **Diagrams stay inside conversations.** The Diagrams module adds its tools and its canvas to chat. It is not a separate workspace, and every artifact still belongs to a conversation (A1).
- **Until stage 23, Diagrams is part of the Chat module in code.** Separating the two is the largest change in this addendum, and Video does not depend on it, so it comes last.
- **Declared links between modules.** Chat uses Diagrams for diagrams embedded in documents and their export. Evals uses Chat and Diagrams, because a case runs the live feature's own code (M2). Video uses no other module.

#### Requirements

| ID | Requirement | Priority |
| --- | --- | --- |
| MOD1 | The app has one list of modules, in code. Every feature belongs to exactly one module or to core. | P0 |
| MOD2 | A module declares in one place: its id and name; its sidebar entry, if it has a page; the model tools and artifact kinds it adds to chat, if any; what it does when the server starts; and what it clears on a test reset. | P0 |
| MOD3 | The shell builds the sidebar, the startup sequence and the test reset from the module list. No shell file names a module's feature directly. | P0 |
| MOD4 | A page module's code lives in its own folder, `src/modules/<id>/`, and its tables are defined there. Route files stay under `src/app/`, where Next.js needs them, and only wire the module up. Code outside the folder uses the module through its route files and the module list only. A page module may import core, and Chat or Diagrams where a link is declared above; it never imports another page module. A unit test enforces this. | P0 |
| MOD5 | Moving existing features into modules changes no behaviour. Every route, API shape, table, fixed string and `data-testid` stays as it is, and no existing spec is edited. | P0 |
| MOD6 | A page module can be switched off in `.env` with `DISABLED_MODULES`. Its sidebar entry is then gone, its pages and API answer 404, and its startup work does not run. Its tables and data are left alone. | P1 |
| MOD7 | `CLAUDE.md` gains a "Modules" section: the steps to add a module, and the import rule. Its `src/` layout line gains `modules/`. | P1 |
| MOD8 | Chat and Diagrams are separate modules in code. The diagram tools, the diagram artifact kind and its canvas, the diagram part of the model's context, and diagram embeds and their export all come from the Diagrams module through its declaration. The rule and the test of MOD4 then cover both. | P1 |

### Part 2: Video

#### What comes from ClipGen

| ClipGen part | In Canvas Chat |
| --- | --- |
| Idea form: idea, shape, camera move | Kept |
| Prompt rewriting | Kept, on the task model |
| Content screen (refusing real people, copyrighted characters and so on) | Not carried over. It protected a public storefront. The providers' own moderation still applies, and a provider's refusal is shown as a failure with its reason. |
| Free still preview, one regeneration | Kept as the check before the costly step. Stills are unlimited, and each one is charged to the owner. |
| Stripe checkout and webhook | Replaced by the Animate button, which states the cost |
| Video job, one retry, resume after a restart | Kept |
| Order page reached by a secret link | Replaced by the library. The app is single-user on localhost, so there are no tokens. |
| Per-IP limit, refund flag, deletion after 30 days | Dropped. Clips are kept until the owner deletes them. |
| Daily spend cap and spend ledger | Kept. The ledger also records the model. |
| Owner's Models page | Kept as model choice on the Video page, without the owner gate |
| Reference picture | Kept, without the screen |
| Landing page, sample clips, example ideas, legal pages | Dropped |
| SQLite, the custom server script | Replaced by this app's Postgres, Drizzle and startup |

ClipGen itself is not changed, and it stays the project for selling clips. Its code is copied and adapted, not shared between the two repositories. The image and video adapters call OpenRouter's image and video APIs with `fetch`, in the request shapes ClipGen proved on real runs in November 2026.

#### How a clip is made

1. The user opens **Video** from the sidebar. The page shows the form, the spend of the last 24 hours against the cap, and the library of earlier clips.
2. They type an idea, pick a shape and a camera move, and may add one picture. The form says what a still costs.
3. On submit, the app writes two prompts with the task model and then makes a still with the image model. The page shows progress, then the still.
4. If the still is not right, "Try another still" makes a new one. If it is, the Animate button says what the clip will cost, and clicking it starts the video job.
5. The page shows progress while the video model works, usually for a few minutes. Leaving the page does not stop it.
6. The clip plays in the page and can be downloaded. It stays in the library until it is deleted.

#### Clip states

| State | Meaning | What the user can do |
| --- | --- | --- |
| `still_pending` | The prompts are being written or the still is being made | Wait |
| `still_ready` | The still is shown | Try another still, Animate, delete |
| `video_pending` | The clip is waiting in line or its video job is running | Wait |
| `video_ready` | The clip is finished | Play, download, delete |
| `failed` | A step failed. Nothing more is spent on this clip. | See the step and the reason, start again, delete |

A clip is not an artifact in v1.4: it belongs to no conversation and has no versions.

#### Requirements

| ID | Requirement | Priority |
| --- | --- | --- |
| V1 | A Video page at `/video`, opened from the sidebar. It shows the form, the spend of the last 24 hours against the cap, and the library. | P0 |
| V2 | The form takes an idea (required, 3 to 300 characters), a shape (9:16 by default, 16:9 or 1:1) and a camera move (Slow push-in by default, Orbit, Handheld follow or Locked-off). | P0 |
| V3 | One task-model call turns the idea and the camera move into an image prompt and a motion prompt. The app, not the model, adds the camera move's fixed phrase to the motion prompt. A reply the app cannot read is retried once. | P0 |
| V4 | A still is made from the image prompt in the chosen shape and shown on the clip. A still that fails, or takes longer than 60 seconds, ends the clip as failed. | P0 |
| V5 | "Try another still" makes a new still from the same prompts. It can be used any number of times. Each still is charged and replaces the one before. | P0 |
| V6 | Cost is shown before it is spent. The form says what a still costs, and the Animate button says what the clip will cost. Both are estimates from the provider's list prices, and read "price unknown" when there is none. | P0 |
| V7 | A video job is submitted only when the user clicks Animate on that clip. It is one image-to-video job: the video model, the still as the first frame, the motion prompt, `CLIP_SECONDS`, `CLIP_RESOLUTION` and the chosen shape. | P0 |
| V8 | The job is polled until it completes or fails, with a 10-minute timeout. A failure or a timeout is retried once. A second failure ends the clip as failed. | P0 |
| V9 | A double click, a second tab or a server restart never causes a second video job for the same attempt. Jobs in flight are picked up again after a restart. | P0 |
| V10 | A finished clip plays in the page with native controls and downloads as an MP4. | P0 |
| V11 | The library lists every clip, newest first, with its still, idea and state. A clip can be reopened. It can be deleted when no step is running, and deleting removes its files. | P0 |
| V12 | Every text, image and video call is recorded with its model and cost. A step is refused when the spend of the last 24 hours plus that step's estimate would pass the cap. Clips already animating finish. | P0 |
| V13 | State lives on the server. Reloading, or leaving and coming back, shows the current state, and generation continues while the page is closed. | P0 |
| V14 | Outside mock mode, when the image model or the video model is not set or cannot do the job, the page says what is wrong and nothing can be generated. The rest of the app is unaffected. | P0 |
| V15 | A failed clip shows which step failed and the reason the provider gave. "Start again" refills the form with its idea, shape and camera move. | P0 |
| V16 | The Video page shows the image model and the video model in use, each with its list price, and lets the user switch either one (see "Models"). | P1 |
| V17 | The form takes one optional picture of the user's own subject (see "Reference picture"). | P1 |
| V18 | An opened clip shows its two prompts, the models that made it and what each step cost. | P1 |
| V19 | Length and resolution chosen for each clip | P2 |
| V20 | A `generate_video` tool in chat, with the clip shown in the conversation | P2 |

#### Cost and limits

- A still's estimate is the image model's list price for one image. A clip's estimate is the video model's list price per second, times `CLIP_SECONDS`.
- Recorded cost is what the provider reports for the call. When it reports none, the list price is recorded and marked as an estimate.
- The cap is `VIDEO_DAILY_CAP_USD`, $5.00 by default, over the last 24 hours. It is checked before each new clip, each new still and each Animate.
- An automatic retry is not stopped by the cap, because its clip was already approved.
- At most two video jobs are in flight at once. Further clips wait in line, in the order they were approved.
- The work runs inside the app's server process and is driven from the database, as ClipGen's worker is. There is no queue and no new service.
- Audio is not requested.

#### Models

- The image model and the video model each come from the choice saved on the Video page, or else from `IMAGE_MODEL` and `VIDEO_MODEL` in `.env`. The text model is the task model from Settings.
- A model is checked against OpenRouter's public model lists before it is used or saved. No key is sent for the lists. An image model must offer all three shapes and accept a reference image. A video model must accept a first-frame image and offer `CLIP_SECONDS`, `CLIP_RESOLUTION` and all three shapes. A model that fails a check is refused with the reason.
- A saved choice survives a restart. One that no longer passes the checks falls back to the `.env` model.
- When the lists cannot be loaded, a switch is refused and the models in use keep working.
- A switch never disturbs a clip in progress. Every clip records the models that made it, and a submitted job is polled by its job id.

#### Reference picture

- One PNG, JPEG or WebP file. The browser shrinks it before sending (longest side 1536 pixels, re-encoded as JPEG), which also drops camera metadata such as location.
- The server accepts up to 5 MB and decides the type from the file's bytes, not its name.
- The picture goes to the image model as a reference image, together with the image prompt. The still, not the picture, is the clip's first frame. A new still uses the same picture.
- The text model does not see the picture. It is told that one is attached, so the image prompt refers to the subject in it.
- The picture is stored with the clip and deleted with it.

### Stages

| Stage | Scope | Done when |
| --- | --- | --- |
| 19. Module structure | MOD1 to MOD7: the module list; the sidebar, startup and test reset built from it; Evals moved into its own folder as the first page module; switching page modules off | E2E-01 to E2E-66 pass with no spec edited. A unit test fails when code outside a page module reaches into it, or when one page module imports another. With `DISABLED_MODULES=evals`, the Evals link is gone and `/evals` and `/api/evals/suite` answer 404. |
| 20. Video engine | V3, V4, V7 to V9 and V12, in mock mode and in the real adapters; the three tables; media storage; the worker; the clip API. No page. | Through the API with the mock providers: an idea becomes a still; an approved clip becomes an MP4 that downloads; `[flaky-video]` still ends in a clip after one retry; `[fail-video]` ends as failed with two attempts and a reason; a restart in the middle of a job leaves exactly one job per attempt, and the clip finishes; a step over the cap is refused. No row is added to `conversations`, `messages`, `artifacts` or `artifact_versions`. |
| 21. Video page | V1, V2, V5, V6, V10, V11, V13 to V15, V18 | From the sidebar, an idea becomes a still, Animate shows a cost, and the clip plays and downloads. After a reload the clip is in the library. Leaving the page in the middle of a clip and coming back shows it further along. Deleting a clip removes it and its files. |
| 22. Video models and reference picture | V16, V17, and the `@smoke` scenario | Switching the video model changes the model the next clip is made with, and an unsuitable model is refused with the reason. A clip made with a picture gets a still made from it. With a real key and `RUN_VIDEO_SMOKE=1`, one typed idea becomes a real clip at a recorded cost of $0.70 or less. |
| 23. Chat and Diagrams split | MOD8 | Every scenario from E2E-01 onward passes with no spec edited. The boundary test of stage 19 covers Chat and Diagrams. |

### Data model

| Table | Key columns | Notes |
| --- | --- | --- |
| `clips` | id, idea, aspect_ratio, preset, status, failed_step, error, image_prompt, motion_prompt, image_model, video_model, seconds, resolution, has_picture, picture_file, still_file, still_version, video_file, approved_at, created_at, updated_at | `status` is one of the five clip states. Each change of status is one guarded update, so two requests cannot both advance a clip. File columns hold names the app made up, never user input. |
| `clip_attempts` | id, clip_id, attempt_no, provider_job_id, request (JSON), status (`starting` \| `in_progress` \| `completed` \| `failed`), error, started_at, finished_at | Unique on (clip_id, attempt_no), with attempt_no limited to 1 or 2. This enforces V8 and V9. `request` records what was sent, without the image bytes. |
| `media_spend` | id, clip_id, kind (`text` \| `image` \| `video`), model, usd, source (`reported` \| `estimated`), created_at | One row per billed call. A row outlives its clip, so the 24-hour total stays true after a delete. |

The saved model choices are two rows in `settings`. Media files live on disk under `MEDIA_DIR` and are served by the module's API, by clip id. `POST /api/test/reset` also stops the worker's jobs, clears the three tables and the saved model choices, and deletes the media files of the clips it clears. It never empties the whole of `MEDIA_DIR`.

### Configuration

Every new variable is optional, so an existing `.env` keeps working.

| Variable | Default | Meaning |
| --- | --- | --- |
| `DISABLED_MODULES` | empty | Page modules to switch off, comma-separated: `evals`, `video`. Naming `chat` or `diagrams` stops the app at startup with a message. An id that this version has no module for is ignored. |
| `IMAGE_MODEL` | empty | The image model, until one is chosen on the Video page |
| `VIDEO_MODEL` | empty | The video model, until one is chosen on the Video page |
| `CLIP_SECONDS` | 5 | Length of every clip |
| `CLIP_RESOLUTION` | 720p | Resolution of every clip |
| `VIDEO_DAILY_CAP_USD` | 5 | Spending cap over the last 24 hours |
| `MEDIA_DIR` | `./data/media` | Where stills, pictures and clips are written. In Compose it is a named volume. |

### Non-functional requirements

| Area | Requirement |
| --- | --- |
| Testability | `MOCK_LLM=1` also replaces the prompt rewrite and the image and video providers with scripted fakes, and nothing is fetched from OpenRouter. The mocks report fixed costs (rewrite $0.001; a still and a clip at the mock model's list price, which is $0.04 and $0.50 on the default mock models), so the estimate, the recorded spend and the cap can be asserted. Trigger words in the idea script the outcomes: `[flaky-rewrite]`, `[fail-still]`, `[fail-video]`, `[flaky-video]`, `[slow-still]` and `[slow-video]`. The model lists are fixed mock lists that include a model that cannot do the job. The suite runs with its own database and its own `MEDIA_DIR`. |
| Smoke cost | One `@smoke` scenario makes one real clip. It spends real money (about $0.35 on ClipGen's models in November 2026), so it runs only when `RUN_VIDEO_SMOKE=1` is set as well as `RUN_SMOKE=1`. |
| Latency | A still in 30 s median, and failed at 60 s. A clip in 5 min median after Animate, with a 10-minute timeout for each attempt. |
| Reliability | Every approved clip ends as `video_ready` or `failed`. None is left hanging, and a restart never duplicates a video job. |
| Security | The API key stays on the server. Media routes serve only files the app wrote, looked up by clip id. An uploaded picture's type is decided from its bytes. No user input forms a file path. |
| Privacy | The idea goes to the text model. The prompts written from it go to the image and video providers, and the still goes to the video provider with them. The picture goes to the image provider only. Nothing else leaves the machine. |
| Deployment | Still one `docker compose up` with the app and Postgres. Media is on a named volume, so clips survive a rebuild. |
| Accessibility | Form controls have labels and work by keyboard. Status changes are announced in a live region. The player has native controls. |
| Dependencies | No new runtime dependency |

### Out of scope

- Plugins loaded at run time, third-party modules and a marketplace.
- Switching off Chat or Diagrams.
- Clips as artifacts: a clip in a conversation, a clip in a document, versions of a clip (V20 is the first step, later).
- Text-to-video with no still, and using an uploaded picture as the exact first frame.
- Length or resolution chosen for each clip (V19), audio, voice and lip-sync.
- Trimming, stitching, upscaling or any editing after generation.
- Editing the two prompts by hand.
- Cancelling a video job once it is submitted. Whether the provider stops billing a cancelled job is not known.
- Animating a failed clip again from its existing still.
- Video models in Evals.
- Payments, accounts, sharing pages and public hosting.

### Success metrics

| Metric | Target |
| --- | --- |
| Existing behaviour changed by stages 19 and 23 | None: every existing scenario passes with no spec edited |
| Files outside `src/modules/video/` that the Video module needs | Its route files, the module list, the schema file and a migration, the env file, and the media volume in Compose. Anything else is a gap in the module structure, to be fixed in stage 20 and recorded. |
| Idea to still, median | 30 s or less |
| Animate to a clip that plays, median | 5 min or less |
| Approved clips that end as `video_ready` | 90% or more |
| Video jobs submitted without an Animate click | 0 |
| Recorded cost of one clip with two stills, at 5 s and 720p | $0.70 or less |

### Risks

| Risk | Likelihood | Mitigation |
| --- | --- | --- |
| Moving code in stages 19 and 23 breaks something the tests do not cover | Medium | No spec, test id or fixed string changes. A move and a logic change never share a commit. The full suite and the MCP walk run after each stage. |
| The structure is shaped around today's features and does not fit the next one | Medium | Video is built after the structure and is the test of it. Whatever Video needed that the structure lacked is fixed in stage 20 and recorded in `docs/DECISIONS.md`. |
| Separating Chat and Diagrams costs more than it returns | Medium | It is the last stage and nothing depends on it, so it can be re-scoped or dropped after stage 22 without affecting Video. |
| A clip costs more than the page said | Medium | List-price estimates, recorded cost and the 24-hour cap. On ClipGen's real runs, Wan 3.0 billed $0.30 for a clip listed at $0.50. |
| A video model refuses a first frame sent as a base64 data URL | Medium | `alibaba/wan-3.0` accepts it (ClipGen, Nov 24, 2026). Other models are untested. A refusal shows the provider's reason. Hosting stills publicly is out of scope: stop and ask. |
| A clip arrives with sound | High | Known with Wan 3.0, which returned audio when asked not to (ClipGen decision 52). The clip is delivered as the model returns it. Removing the track needs a tool that is not a dependency. |
| OpenRouter's image or video API has changed since ClipGen was built | Medium | Read the current guides before stage 20. Unit tests cover the documented shapes, and the `@smoke` scenario covers a real run. |
| A failed video attempt is still billed | Unknown | ClipGen never answered this. A cost the provider reports for a failed attempt is recorded, and the cap counts it. |
| The test reset deletes the owner's real clips | Medium | The reset route exists only with `MOCK_LLM=1`, and the suite runs with its own database and its own `MEDIA_DIR`. |
| Media cannot be written in the container, which runs as a non-root user | Medium | Final acceptance makes a clip in the container, rebuilds, and plays the clip again. |
| No content screen | Low while the app is single-user on localhost; high if it is ever exposed to other people | The app binds to localhost by default. Before any public deployment, bring ClipGen's screen back. |

### Open questions

- [ ] Is leaving out ClipGen's content screen right for a single-user app, or should it come along?
- [ ] Should stage 23 (separating Chat and Diagrams) stay in v1.4, or wait until Video has been used for a while?
- [ ] Are a $5.00 cap over 24 hours and two video jobs at once the right defaults?
- [ ] Which image and video models does `.env.example` suggest? ClipGen made its example stills with `bytedance-seed/seedream-5-5` and its clips with `alibaba/wan-3.0`.
- [ ] Is the sidebar entry called "Video" or "Clips"?
- [ ] Which comes next after v1.4: a `generate_video` tool in chat, editing the prompts by hand, length and resolution for each clip, or animating a failed clip again?

## Addendum E — v1.5 OpenRouter usage (Dec 14, 2026)

**Status: accepted by the owner on Dec 14, 2026**, by creating the management key and asking for the build. The scenarios are in `docs/E2E_TESTS.md` §8. The open questions at the end are still open, except the first; the build uses the defaults written here until the owner answers them.

Requested by the owner: "a open router tracker so the user, which is me, can see my credits in open router, and then maybe see any other useful information".

This addendum adds one page module, Usage. It shows what OpenRouter reports about the owner's account and key: the balance, what was spent, and which models the money went to. It is the second module built on the structure of Addendum D, and it uses no other module.

The non-goals are unchanged.

Scenarios E2E-87 onward and the mock account go in `docs/E2E_TESTS.md` §8. They must be written before any code.

### What OpenRouter offers

From OpenRouter's API reference, read on Dec 14, 2026.

| Endpoint | Key it needs | What it returns |
| --- | --- | --- |
| `GET /api/v1/key` | The key the app already has | This key's spend today, this week, this month and in all. The key's own limit, what is left of it and when it resets. Free-model requests used today. The key's expiry date. |
| `GET /api/v1/credits` | A management key | Credits bought and credits used, for the whole account. The balance is the difference. |
| `GET /api/v1/activity` | A management key | The last 30 completed UTC days: one row for each day, model and provider, with cost, requests and tokens |

- **The balance needs a second key.** The app's key can make model calls but cannot read the account's balance: OpenRouter answers 403. A management key can read the balance and the activity, and cannot make model calls. The owner creates one at `openrouter.ai/settings/management-keys`, and can make it read-only.
- Without a management key, the page still shows everything in the first row.
- All three are GET requests. The module never writes to OpenRouter.

### Terms

| Term | Meaning |
| --- | --- |
| App key | `OPENROUTER_API_KEY`, the key every model call already uses |
| Management key | A second OpenRouter key that reads account data. It is optional. The owner keeps it in the Windows system variable `openrouter_manager_key`. |
| Balance | Credits bought minus credits used, in US dollars |
| Activity | OpenRouter's record of spend for each day, model and provider |

### User stories

| # | As a user, I want to… | So that… |
| --- | --- | --- |
| U24 | see my OpenRouter balance inside the app | I know whether I can afford the next eval run or clip without opening another site |
| U25 | see what I spent today, this week and this month | I notice a costly day when it happens |
| U26 | see which models the money went to | I know what to move to a cheaper model |
| U27 | be warned when the balance is low | a run doesn't fail halfway for lack of credit |
| U28 | be told what to set up when something is missing | I'm not left with an empty page |

### The page

The user opens **Usage** from the sidebar. The page has three sections.

1. **Balance** (needs the management key). The balance, with credits bought and credits used. Below it, how long the balance lasts at the pace of the last 7 days. A warning when the balance is low.
2. **This key** (the app key). Spend today, this week, this month and in all. The key's limit with what is left and when it resets, or "No limit". Free-model requests used today. The expiry date, when the key has one.
3. **Last 30 days** (needs the management key). A bar for each day, and a table by model with cost, requests, and tokens in and out.

Each section says when its numbers were read. A Refresh button reads them again.

Without a management key, sections 1 and 3 are replaced by one note. It says what the key adds, where to create it, that a read-only key is enough, and which variable to set.

### Requirements

| ID | Requirement | Priority |
| --- | --- | --- |
| T1 | A Usage page at `/usage`, opened from the sidebar. It is a page module and can be switched off with `DISABLED_MODULES=usage`. | P0 |
| T2 | With the app key alone, the page shows this key's spend today, this week, this month and in all. It shows the key's limit, what is left of it and when it resets, or "No limit". When OpenRouter reports them, it shows the free-model requests used today and the key's expiry date. | P0 |
| T3 | With a management key, the page shows the balance, with credits bought and credits used. | P0 |
| T4 | With a management key, the page shows the last 30 days: the spend of each day, and a table by model with cost, requests, and tokens in and out, highest cost first, with totals. | P0 |
| T5 | Without a management key, the page says what the key would add and how to set it up, and shows the rest. | P0 |
| T6 | Both keys stay on the server. No response to the browser contains either key, in whole or in part, except the masked label OpenRouter itself returns. The module sends GET requests only. | P0 |
| T7 | Each section fails on its own. A rejected key, a key without permission, a rate limit or an unreachable OpenRouter is shown in that section in plain words, and the other sections still load. | P0 |
| T8 | Numbers are read when the page opens and when Refresh is clicked. The server keeps each answer for 60 seconds, so a reload does not call OpenRouter again. Refresh always does. Each section shows when its numbers were read. | P0 |
| T9 | A warning is shown when the balance is below `LOW_BALANCE_USD`. A stronger one is shown when it is zero or below, which is when OpenRouter starts refusing calls. | P1 |
| T10 | The balance section says how many days the balance lasts at the average daily spend of the last 7 completed days. It says nothing when that spend is zero. | P1 |
| T11 | The 30 days narrowed to one day by clicking its bar | P2 |
| T12 | The balance shown beside the sidebar entry, on every page | P2 |
| T13 | Activity narrowed to the app key, to tell this app's spend from the rest of the account | P2 |
| T14 | The cost of each chat reply, shown in the conversation | P2 |

#### How the numbers are shown

- Amounts are US dollars. Amounts under $1 are shown to three decimal places, as on the Evals page.
- Days, weeks and months are UTC, as OpenRouter counts them. The page says so.
- The 30 days are completed days, so today is not among them. Today's figure is the app key's "today" in section 2.
- The table by model adds up the rows OpenRouter returns for that model across days and providers.
- A field OpenRouter does not return is left out of the page. It is not shown as zero.

### Stages

| Stage | Scope | Done when |
| --- | --- | --- |
| 24. Usage engine | T2 to T4 and T6 to T8 on the server: the module, its two settings, the OpenRouter account client and its mock, the API. No page. | Through the API with the mock account: the key's numbers come back with the app key alone, and the balance and the 30 days with a management key. A section whose call fails carries its reason while the others answer. A second read within 60 seconds makes no call, and a refresh does. No response contains a key. With `DISABLED_MODULES=usage`, `/usage` and its API answer 404. |
| 25. Usage page | T1, T5, T9 and T10, and the page for T2 to T4, T7 and T8. The `@smoke` scenario. | From the sidebar, the page shows the balance, the key's spend and the 30 days. Without a management key it shows the setup note and the key's spend. A balance under the line shows the warning. With a real key, the key's section loads real numbers. |

### Data model

None. The module has no tables and stores nothing. The 60-second cache is in the server's memory and is empty after a restart. `POST /api/test/reset` empties it and returns the mock account to its default.

### Configuration

Every new variable is optional, so an existing `.env` keeps working. A variable can be set in `.env` or in the system's environment. Windows ignores the case of a variable's name, so the owner's `openrouter_manager_key` is read as `OPENROUTER_MANAGER_KEY`. Compose passes the variable into the container from either place.

| Variable | Default | Meaning |
| --- | --- | --- |
| `OPENROUTER_MANAGER_KEY` | empty | A management key, read-only is enough. With it the page shows the balance and the last 30 days. |
| `LOW_BALANCE_USD` | 2 | The balance below which the page warns |
| `DISABLED_MODULES` | empty | May now also name `usage` |

### Non-functional requirements

| Area | Requirement |
| --- | --- |
| Testability | With `MOCK_LLM=1` the account is a scripted fake and nothing is fetched from OpenRouter. Its default has a management key, a balance of $12.34 and fixed activity, so every number on the page can be asserted. A test-only route picks another script: no management key, a low balance, a negative balance, a key with a limit, a management key without permission, a rejected app key, a rate limit, and OpenRouter unreachable. |
| Smoke cost | One `@smoke` scenario reads the real key's numbers. It costs nothing, so it runs with `RUN_SMOKE=1` alone. |
| Latency | The page shows its numbers within 3 s of opening. The three calls run at the same time, each with a 10-second limit. |
| Load on OpenRouter | At most three calls for one page open, none on a reload within 60 seconds, and one call in flight for each endpoint. The page does not poll. |
| Security | Both keys stay on the server and never appear in a response, an error message or a log line. The module sends GET requests only. |
| Privacy | Only the two keys go to OpenRouter, in request headers. Nothing the user wrote is sent. |
| Deployment | No change: no table, no volume, no new service |
| Accessibility | The chart's numbers are also in a table. Warnings and errors are announced in a live region. |
| Dependencies | No new runtime dependency. The chart is drawn as plain SVG. |

### Out of scope

- Anything that writes to OpenRouter: buying credits, changing a key's limit, creating or deleting keys.
- History beyond OpenRouter's 30 days. It would need the app to store a snapshot each day.
- Alerts outside the page, such as email or desktop notifications.
- Stopping an eval run or a clip because the balance is low.
- The cost of each chat reply (T14), and the balance in the sidebar (T12).
- Filters for organization and workspace accounts.
- Providers other than OpenRouter.

### Success metrics

| Metric | Target | Measured by |
| --- | --- | --- |
| The balance on the page against openrouter.ai at the same moment | The same, to the cent | The owner, after hand-over |
| Calls to OpenRouter for one page open | Three or fewer, and none on a reload within 60 seconds | The builder |
| Responses to the browser that contain a key | 0 | The builder |
| Files outside `src/modules/usage/` that the module needs | Its route files, the module list, the env file, `.env.example`, and one line in Compose that passes the management key into the container. Anything else is a gap in the module structure, to be recorded. | The builder |
| Existing behaviour changed | None: every existing scenario passes with no spec edited | The builder |

### Risks

| Risk | Likelihood | Mitigation |
| --- | --- | --- |
| The app key cannot read `GET /api/v1/key` after all. The reference does not say which kind of key it takes. | Low | The reference's own example uses an ordinary key. The `@smoke` scenario checks it with the real key. If it is refused, the section says so. |
| OpenRouter limits how often these endpoints are read, and gives no numbers | Medium | The 60-second cache, one call in flight for each endpoint, and no polling. A rate limit is shown in its section and tried again only on the next refresh. |
| A management key can do more than the page needs | Medium | The README says to create it read-only. The module sends GET requests only, and the key never leaves the server. |
| The reference has changed since this was written. Its pages had already moved once. | Medium | Read the current reference before stage 24. Unit tests cover the documented shapes, and the `@smoke` scenario a real answer. An unknown field is ignored and a missing one is left off the page. |
| On an organization account, the 30 days include other members' spend | Low | The section is titled as the whole account's spend. Filters are out of scope. |
| The numbers lag openrouter.ai by a few minutes | Low | Each section shows when it was read, and Refresh reads again. |
| Mock mode reaches the owner's real account | Low | Mock mode never fetches. A unit test fails if the account client calls `fetch` with `MOCK_LLM=1`. |

### Open questions

- [x] Will the owner create a management key? Yes: created on Dec 14, 2026, and kept in the system variable `openrouter_manager_key`.
- [ ] Is the sidebar entry called "Usage", "Credits" or "OpenRouter"?
- [ ] Is $2.00 the right line for the low-balance warning?
- [ ] Which comes next after v1.5: the balance in the sidebar (T12), this app's spend apart from the rest of the account (T13), the cost of each chat reply (T14), or a warning on the Evals and Video pages before a step the balance cannot cover?

## Addendum F — v1.6 Workflow tracker (Dec 21, 2026)

**Status: accepted by the owner on Dec 21, 2026**, by asking for the contract and the build in one run. The scenarios are in `docs/E2E_TESTS.md` §9. The open questions at the end are open; the build uses the defaults written here until the owner answers them.

Requested by the owner: a tracker "that shows where each feature of a software project stands in an eight-stage build method while the work is happening", for any repository that reports to it, with Canvas Chat as the first. One rule stands above the rest: "the tracker never takes the agent's word that a stage is done."

This addendum adds one page module, Workflow. It is the third module built on the structure of Addendum D, and it uses no other module.

The non-goals are unchanged. Real-time collaboration stays a non-goal: the page asks its own server for news every few seconds and opens no websocket.

Scenarios E2E-97 onward and the fake GitHub go in `docs/E2E_TESTS.md` §9. They must be written before any code.

### The method

| # | Stage | What is done in it | Its gate: what GitHub must show |
| --- | --- | --- | --- |
| 1 | Specify | The feature's spec is written | The spec file is on the default branch |
| 2 | Prepare | The repository is made ready for an agent | The instruction file and the CI workflow are on the default branch |
| 3 | Define done | The feature's tests are written | The feature's test files were committed before its implementation files |
| 4 | Build | The feature is built | The feature's branch has commits |
| 5 | Verify | The checks run | Every check run of the branch's latest commit passed |
| 6 | Review | Someone other than the builder reads the change | The pull request has an approving review |
| 7 | Close loop | Each miss becomes a test or a rule | Every miss logged for the feature names a merged pull request |
| 8 | Maintain | A scheduled job keeps the repository healthy | The project's upkeep job ran, and when |

### Terms

| Term | Meaning |
| --- | --- |
| Tracked project | One GitHub repository the tracker follows. It has a key, which its hooks send with every event. |
| Feature | One piece of work in a tracked project, followed through the eight stages |
| Convention | What ties a feature to its spec, its tests, its branch and its pull request (see "The convention") |
| Gate | The fact that has to be true for a stage to count as passed |
| Event | One finished tool call in a tracked repository, as its hook reported it: a tool name, a file path, a stage and a time |
| Reporter | The small script a tracked repository's hook runs. It cuts the hook's input down to an event and posts it. |
| Reported | An event from the project says the stage happened. Nothing else confirms it. |
| Verified | GitHub confirms the stage with a fact that cannot be produced by editing a field |
| Evidence | The page on GitHub that shows the fact: a file, a commit, a pull request, a check or a run |
| Miss | Something that got through: what was missed, the stage that should have caught it, and the pull request that adds the test or the rule |
| Token | `GITHUB_TOKEN`, a read-only GitHub token kept on the server. It is optional. |

### User stories

| # | As a user, I want to… | So that… |
| --- | --- | --- |
| U29 | see every feature of a project on one board, in the stage it has reached | I know where the work stands without reading a transcript |
| U30 | tell at a glance what the agent claims from what GitHub confirms | a stage counts as done only when there is a fact behind it |
| U31 | see which gates failed and which are waiting on me | I know what needs me |
| U32 | open the evidence for a gate in one click | I can check it myself |
| U33 | watch what the agent is doing right now | I notice when it stalls or wanders |
| U34 | log a miss against the stage that should have caught it | every miss ends as a test or a rule |
| U35 | see how many misses were logged, how many became rules, and which stage misses most | I know which part of the method to tighten |
| U36 | add a repository by pasting one snippet into its settings | any project of mine can report |
| U37 | be told what a token adds and how to make one | the page is useful before I have set anything up |

### Where the facts come from

| Input | What it gives | What it can prove |
| --- | --- | --- |
| GitHub's REST API, read only | Files, commits, branches, pull requests, check runs, reviews and workflow runs | A stage is **verified** |
| Events from the tracked repository's Claude Code hooks | The live strip, and which stages have had work | A stage is **reported**, never more |
| Misses, typed on the page by the owner | Stage 7, and the loop metrics | Which loops are open. Whether a miss's pull request is merged comes from GitHub. |

Nothing an event says can make a stage verified, and nothing the tracked repository writes into a file can. That is the whole point of the page.

### What GitHub offers

From GitHub's REST API description (`github/rest-api-description`, version 1.1.4), read on Dec 21, 2026. Every call is a GET.

| Endpoint | What the tracker reads from it |
| --- | --- |
| `GET /repos/{owner}/{repo}` | The default branch |
| `GET /repos/{owner}/{repo}/contents/{path}?ref=` | Whether a file is on a branch, and its text when a spec needs a heading in it |
| `GET /repos/{owner}/{repo}/commits?sha=&path=` | The first commit that touched a path |
| `GET /repos/{owner}/{repo}/compare/{base}...{head}` | Which of two commits came first, and how many commits a branch is ahead |
| `GET /repos/{owner}/{repo}/pulls?head=&state=all` | The pull request of a branch |
| `GET /repos/{owner}/{repo}/pulls/{number}` | Whether a miss's pull request is merged |
| `GET /repos/{owner}/{repo}/commits/{ref}/check-runs` | The check runs of a commit |
| `GET /repos/{owner}/{repo}/pulls/{number}/reviews` | The reviews of a pull request |
| `GET /repos/{owner}/{repo}/actions/workflows/{file}/runs?event=schedule` | When the upkeep job last ran |
| `GET /repos/{owner}/{repo}/actions/runs?head_sha=` | The workflow runs of a commit, read only when GitHub refuses its check runs |

- **A token is needed for verification.** Without one GitHub allows 60 calls an hour, which one board uses up in a few reads. So without a token the tracker does not call GitHub at all, and no stage is verified.
- **A read-only token is enough.** A fine-grained personal access token with read access to the repository's Contents, Pull requests and Actions covers every call. For a public repository, a token with no repository permission at all is enough. It is created at `github.com/settings/personal-access-tokens`.
- **Check runs of a private repository.** GitHub's docs, read on Dec 21, 2026, list no fine-grained personal access token for the check-runs call; it answers such a token only for a public repository. When GitHub refuses that one call, the tracker reads the commit's workflow runs instead, which the Actions permission covers. They are the runs of the same CI workflow that stage 2 asks for.
- The module never writes to GitHub.

### What Claude Code's hooks offer

From the hooks reference at `code.claude.com/docs/en/hooks.md`, found through `code.claude.com/docs/llms.txt`, read on Dec 21, 2026.

- Hooks are set in a repository's `.claude/settings.json`, under `hooks`, by event name. `PostToolUse` fires after a tool call succeeds, and its `matcher` picks the tools by name.
- A hook handler is a command (`"type": "command"`), an HTTP request (`"type": "http"`) or one of three others. Both of these receive the hook's whole input.
- That input holds `tool_name`, `tool_input`, `tool_response`, `cwd` and the session's ids. For `Write` and `Edit`, `tool_input` holds the file's absolute path **and its new content**; for `Bash` and `PowerShell` it holds the command.
- A command hook with `args` runs the program directly, with no shell, and `${CLAUDE_PROJECT_DIR}` is replaced by the project's folder. With `"async": true` it runs in the background and cannot slow the agent or change what it does.

**So the tracker's hook is a command, not an HTTP request.** An HTTP hook would post file contents to the tracker. The reporter runs inside the tracked repository, keeps four things, and posts only those.

### The convention

**One key.** A feature has a key, such as `csv-export`. By default the key names everything else:

| Part | Default for a feature with key `K` | What ties it to the feature |
| --- | --- | --- |
| Spec | `specs/K.md` | Its path |
| Tests | `tests/K` | Their path: a file, or a folder with everything under it |
| Implementation | `src/K` | Its path, likewise |
| Branch | `K` | Its name |
| Pull request | The one opened from that branch | GitHub ties a pull request to its branch |

Each part can be set for a feature, so a repository with its own layout still fits. A spec may also name a **marker**, a line of text the spec file must hold, for a repository that keeps many specs in one file. A feature may name up to five test paths and five implementation paths.

A project names three more files, used by every feature: its **instruction file** (`CLAUDE.md` by default), its **CI workflow** (`.github/workflows/ci.yml` by default) and, when it has them, its **upkeep workflow** and its **lessons log**.

**Canvas Chat under the convention.** This repository keeps its specs as addenda of one PRD, numbers its tests by build stage, and builds a version on one branch.

| Part | Canvas Chat, for this addendum |
| --- | --- |
| Key | `v1.6-workflow` |
| Spec | `docs/PRD.md`, with the marker `## Addendum F` |
| Tests | `e2e/stage26.spec.ts` to `e2e/stage29.spec.ts` and `e2e/workflow-helpers.ts`: the scenarios of `docs/E2E_TESTS.md` §9 as specs |
| Implementation | `src/modules/workflow`, `src/app/(app)/workflow` and `src/app/api/workflow` |
| Branch | `v1.6-workflow` |
| Instruction file, CI workflow | `CLAUDE.md`, `.github/workflows/ci.yml` |
| Lessons log | `docs/KIT_FEEDBACK.md` |
| Upkeep workflow | None yet |

Commits here are named `stage N: …`. The Build stage shows the subject of the branch's latest commit, so the card reads "stage 27: …" while the build is at that step, with no setting for it.

### How a stage gets its state

A stage of a feature is in one of five states.

| State | Meaning | Who says so |
| --- | --- | --- |
| Not started | Nothing is known | — |
| Reported | An event says work on the stage happened | The tracked repository |
| Waiting on you | The next move is the owner's | GitHub, or the owner's own list of misses |
| Failed | The gate was tried and did not pass | GitHub |
| Verified | The gate passed | GitHub |

GitHub decides whenever it has something to say. An event only fills in where GitHub is silent, so a reported stage never hides a failed or waiting one, and never shows as verified.

| Stage | Verified when | Failed when | Waiting on you when | Evidence |
| --- | --- | --- | --- | --- |
| 1 Specify | The spec file is on the default branch, and holds the marker if one is set | — | — | The file |
| 2 Prepare | The instruction file and the CI workflow are both on the default branch | — | — | The instruction file |
| 3 Define done | The first commit of the test paths is an ancestor of the first commit of the implementation paths, or there are tests and no implementation yet | Implementation was committed first, in the same commit as the tests, or with no tests at all | — | The tests' first commit |
| 4 Build | The branch is at least one commit ahead of the default branch, or a pull request was opened from it | — | — | The pull request, or the branch's commits |
| 5 Verify | The latest commit has check runs and every one succeeded, was skipped or was neutral | A check run failed, was cancelled or timed out | — | The commit's checks |
| 6 Review | A reviewer's latest review approves, and no reviewer's latest review asks for changes | A reviewer's latest review asks for changes | The pull request is open with no approving review | The pull request |
| 7 Close loop | The feature has misses and every one names a merged pull request | A miss's pull request was closed without merging, or is not on GitHub | A miss has no pull request, or its pull request is open | The lessons log, when the project names one |
| 8 Maintain | The upkeep job's last scheduled run succeeded within `UPKEEP_MAX_AGE_DAYS` | The last run did not succeed, or is older than that | — | The run |

- **Order, not dates.** Stage 3 asks GitHub which of the two commits is the ancestor of the other. A commit's date is written by whoever makes the commit, so it decides nothing.
- **Checks still running** leave Verify as it was, with the count in its detail.
- **Stages 2 and 8 are facts about the project**, so every feature of a project shows the same state for them.
- **Without GitHub's facts**, because there is no token or the read failed, a stage is reported when an event says so, and otherwise not started. Stage 7 is waiting when a miss has no pull request, since that comes from the owner's own list, and reported when every miss names one.
- Every state comes with one sentence that says why, such as "2 of 3 checks passed on `a1b2c3d`; `lint` failed."

**What an event reports.** An event belongs to the feature whose branch the tracked repository was on. Its stage is the one the reporter sent, or else the one its file belongs to:

| The file is… | Stage |
| --- | --- |
| The feature's spec | 1 Specify |
| The project's instruction file or CI workflow | 2 Prepare |
| At or under one of the feature's test paths | 3 Define done |
| At or under one of the feature's implementation paths | 4 Build |
| The project's lessons log | 7 Close loop |
| Anything else | None: the event shows on the strip and reports no stage |

The reporter sends a stage itself in one case: a shell command that runs a test suite is stage 5, Verify. It recognises the command inside the tracked repository and sends the stage, never the command. So "the agent ran the tests" shows as reported, and only GitHub's check runs make Verify verified.

The feature and the stage of an event are worked out when the board is read, from the settings as they are then. A feature added after its first events still shows them.

**The column a card is in.** A card's column says how far the work has got. It does not say the earlier gates passed; each gate is on the card.

- A feature whose pull request is merged is in Maintain, or in Close loop while one of its misses is open.
- Otherwise it is in the furthest of stages 1 to 6 that has a sign of its own: an event of the feature for that stage, or any state but "not started" that comes from the feature and not from the project. Stage 2's project-wide state is not such a sign.
- A miss never moves a card that is not merged. It shows on the card as a gate that is waiting.
- A feature with no sign at all is in Specify.

### The page

The user opens **Workflow** from the sidebar. With several projects, a picker chooses one.

1. **The live strip**, at the top. The latest event: the tool, the file, the stage, the feature and how long ago. It says "Active" while the latest event is under two minutes old, and otherwise since when it has been quiet. The ten latest events can be opened below it.
2. **GitHub's state.** When the facts were read, with a Refresh button. Without a token, a note says what a token adds, how to create a read-only one and which variable to set. A failed read says why in plain words.
3. **The board.** Eight columns, one for each stage, with a card for each feature. A card shows the feature's title and key, its eight gates as marks, and how many gates failed or are waiting on the owner. Opening a card shows each stage with its state, its sentence and a link to its evidence, and the feature's misses.
4. **Loop metrics**, below the board. Misses logged, loops closed, rules and tests added, and a bar for each stage with the misses it should have caught, with the same numbers in a table.
5. **Setup.** The project's settings, the form that adds a feature, and the two things to paste into a tracked repository: the hooks snippet for `.claude/settings.json`, and the reporter script. It names the date the hook format was read from Claude Code's docs.

With no project, the page shows the form that adds one.

### Requirements

| ID | Requirement | Priority |
| --- | --- | --- |
| W1 | A Workflow page at `/workflow`, opened from the sidebar. It is a page module with id `workflow`, and can be switched off with `DISABLED_MODULES=workflow`. | P0 |
| W2 | Tracked projects can be added, listed and removed. A project has a name, a GitHub repository (`owner/name`), a key, and the four project files of the convention. | P0 |
| W3 | Features can be added to a project, changed and removed. A feature's spec, tests, implementation and branch default from its key, and each can be set. | P0 |
| W4 | An ingest endpoint takes events from a tracked repository's hooks. An event holds the project's key, a tool name, and optionally a branch, a file path, a stage and a time. A body with any other field, or over 4 KB, is refused, so file contents and prompt text cannot be stored even by mistake. | P0 |
| W5 | Events are append-only. No route changes or removes one. | P0 |
| W6 | The feature and the stage of an event, the state of each stage, the column of a card and the loop metrics are pure functions of the events, GitHub's facts, the misses and the settings, unit-tested on their own. | P0 |
| W7 | With a token, each stage of each feature is verified, failed or waiting by the rules of "How a stage gets its state", and no stage is ever verified from an event. | P0 |
| W8 | Each stage carries one sentence that says why it is in its state and, where GitHub has a page for it, a link to the evidence. | P0 |
| W9 | Without a token, GitHub is never called. The page says what a token adds and how to create a read-only one, and still shows the reported states. | P0 |
| W10 | The token stays on the server. No response to the browser contains it, in whole or in part. The module sends GET requests to GitHub and nothing else. | P0 |
| W11 | A failed read of GitHub (a rejected token, a repository the token cannot read, a rate limit, no answer) is shown in plain words, and the board still shows the reported states. | P0 |
| W12 | GitHub's facts for a project are read when its board is opened and when Refresh is clicked. The server keeps them for 60 seconds, a failed read included, so a reload calls nothing. Refresh always reads. Changing a project, its features or its misses empties what is kept for it, so the change shows on the next read. The page shows when the facts were read. | P0 |
| W13 | The board shows eight columns in order, with every feature of the project as a card in the column of "The column a card is in". A card shows its eight gates and how many failed or are waiting on the owner. | P0 |
| W14 | An opened card shows each stage's state, sentence and evidence link, and the feature's pull request. | P0 |
| W15 | The live strip shows the latest event and whether the agent is active. While the page is visible it asks the server every 3 seconds, and the board's reported states follow without a reload. It stops asking while the page is hidden. Asking never calls GitHub. | P0 |
| W16 | The owner can log a miss on a feature: what was missed, the stage that should have caught it, whether the fix is a test or a rule, and the pull request, which can be added later. A miss can be removed. | P0 |
| W17 | Loop metrics for the project: misses logged, loops closed, rules added, tests added, and the misses of each stage with the stage that misses most. The chart is plain SVG and its numbers are also in a table. | P0 |
| W18 | A setup panel shows the hooks snippet for a tracked repository's `.claude/settings.json` and the reporter script, both ready to copy, filled in with the project's key and the address the page was opened at. | P0 |
| W19 | The reporter sends the tool name, the file's path inside the repository, the branch and the time. It sends stage 5 for a shell command that runs tests. It sends no file contents, no command and no prompt, never fails the tool call, and gives up after 2 seconds. | P0 |
| W20 | A project and a feature can be added from the page, with the convention's defaults filled in from the key. | P1 |
| W21 | A project's settings can be changed after it is added. | P1 |
| W22 | The Verify sentence names the checks that failed or are still running. | P1 |
| W23 | Events for session start and stop, so the strip can say "the agent finished" and not only "quiet" | P2 |
| W24 | Commit statuses as well as check runs | P2 |
| W25 | A feature found from a branch or a spec file on GitHub, without adding it by hand | P2 |
| W26 | The history of a gate: when it first passed, and each time it failed | P2 |

### Stages

| Stage | Scope | Done when |
| --- | --- | --- |
| 26. Tracker engine | W2 to W6 and W16 on the server, and W17's numbers: the module, its four tables, the pure functions for events, reported states, the column and the metrics, and the API for projects, features, events and misses. No GitHub and no page. | Through the API: a project and a feature are added; events posted to the ingest endpoint show as reported stages and move the feature's column; an event with a field it may not have is refused; a miss is logged and counted. No row is added to `conversations`, `messages`, `artifacts` or `artifact_versions`. With `DISABLED_MODULES=workflow`, `/workflow` and its API answer 404. |
| 27. GitHub facts | W7 to W12 on the server: the GitHub client and its fake, the token, the 60-second keep, Refresh, the read the strip will use, which never calls GitHub, and the pure functions that turn facts into states. One read-only call to the real API before the stage is recorded. | Through the API with the fake GitHub: each of the five states shows on the stage that should have it, with its sentence and its evidence link. Without a token nothing is called and the states are the reported ones. A failed read carries its reason while the reported states stand. A second read within 60 seconds makes no call, and a refresh does. No response contains the token. |
| 28. Workflow page | W1, W13 to W15, and the page for W9, W11 and W12 | From the sidebar, the board shows each feature's card in its column with its gates. An opened card links to the evidence. An event posted while the page is open shows on the strip and on the card without a reload, and no call goes to GitHub. Without a token the page shows the setup note. |
| 29. Misses, metrics and setup | W16 to W21 on the page, and the `@smoke` scenario | A miss logged on the page moves Close loop to waiting and shows in the metrics. A project and a feature are added from the page. The reporter script copied from the setup panel, given a hook input that holds file content, posts an event that holds none. With a real token, the board of a real repository reads without an error. |

### Data model

| Table | Key columns | Notes |
| --- | --- | --- |
| `workflow_projects` | id, key (unique), name, repo, instruction_file, ci_workflow, upkeep_workflow, lessons_file, created_at | One row for each tracked repository |
| `workflow_features` | id, project_id, key, title, spec_path, spec_marker, test_paths (JSON), code_paths (JSON), branch, created_at | Unique on (project_id, key). Removed with its project. |
| `workflow_events` | id, project_id, tool, path, branch, stage, at, received_at | Append-only. `stage` is what the reporter sent, or null. `at` is the hook's clock and `received_at` the server's. No column can hold file contents or prompt text. Removed only with its project. |
| `workflow_misses` | id, feature_id, what, stage, fix (`test` \| `rule`), pr_number, created_at | Removed with its feature |

The tables are defined in `src/modules/workflow/schema.ts`. GitHub's facts are not stored: the 60-second keep is in the server's memory and is empty after a restart. `POST /api/test/reset` deletes the rows of these four tables and nothing else, empties the keep, and returns the fake GitHub to its default script.

### Configuration

Every new variable is optional, so an existing `.env` keeps working.

| Variable | Default | Meaning |
| --- | --- | --- |
| `GITHUB_TOKEN` | empty | A GitHub token, read-only is enough. With it the tracker verifies stages. Without it the page shows reported states only. |
| `UPKEEP_MAX_AGE_DAYS` | 8 | How old a project's last upkeep run may be before Maintain fails: a weekly job with a day to spare |
| `DISABLED_MODULES` | empty | May now also name `workflow` |

Compose passes `GITHUB_TOKEN` into the container from `.env` or from the environment it is started in.

### Non-functional requirements

| Area | Requirement |
| --- | --- |
| Testability | With `MOCK_LLM=1` GitHub is a scripted fake and nothing is fetched. Its default script has a token and one repository, `mock/tracked`, whose features show every state. A test-only route picks another script: no token, a rejected token, a rate limit, no answer, the same repository a step further on, checks still running, and a stale upkeep job. Another reports the calls the fake has received. |
| Smoke cost | One `@smoke` scenario reads a real public repository. It only reads, so it costs nothing and runs with `RUN_SMOKE=1` alone. |
| Latency | An event shows on the strip within 5 seconds of arriving. A board opens within 3 seconds of GitHub answering. Calls for different features run side by side, each with a 10-second limit. |
| Load on GitHub | For one read of a project: at most 4 calls for the project, at most 8 for a feature with one test path and one implementation path, 2 for each further path, and 1 for each miss's pull request. None on a reload within 60 seconds, none from the strip, and one read in flight for each project. |
| Security | The token stays on the server and never appears in a response, an error message or a log line. The module sends GET requests only. The ingest endpoint takes a small, closed set of fields and stores nothing else. |
| Privacy | To GitHub go the token, in a request header, and the names the owner typed: the repository, its paths and its branches. An event holds a tool name, a path inside the repository, a branch name, a stage and a time. No file contents, no command and no prompt text leave the tracked repository. |
| Trust | The ingest endpoint has no password: the app has no login and listens on localhost. A forged event can make a stage reported, and that is all an event can ever do. |
| Deployment | One migration with four tables, and one line in Compose that passes the token into the container. No volume, no new service. |
| Accessibility | A state is told by a mark and a word, never by colour alone. The board works by keyboard. Failures and the setup note are announced; the strip, which changes every few seconds, is not. The chart's numbers are also in a table. |
| Dependencies | No new runtime dependency. The board is Tailwind and shadcn/ui, and the chart is plain SVG. |

### Out of scope

- Starting, stopping or steering an agent from the app.
- Anything that writes to GitHub: opening or merging a pull request, reviewing, commenting, starting a workflow.
- GitLab and every host but github.com.
- Notifications outside the page.
- Chat tools: the module adds nothing to chat.
- Login, and a password on the ingest endpoint.
- Websockets and server-sent events.
- Glob patterns for a feature's paths: a path is a file or a folder.
- Commit statuses (W24), found features (W25), gate history (W26), and session events (W23).
- Trimming the event log. It grows until its project is removed.
- A spec that is only on the feature's branch. It does not count until it is on the default branch.

### Success metrics

| Metric | Target | Measured by |
| --- | --- | --- |
| Stages shown as verified without a fact from GitHub | 0 | The builder, by unit test |
| Responses to the browser that contain the token | 0 | The builder |
| Events stored with file contents, a command or prompt text | 0 | The builder: the ingest endpoint refuses them, and the reporter is run on a hook input that holds content |
| Calls to GitHub for one read of a project with two features | 20 or fewer, and none on a reload within 60 seconds or from the strip | The builder |
| Time from a hook firing to the event on the strip | Under 5 seconds | The builder, with the reporter and the page |
| Canvas Chat's own feature `v1.6-workflow`, once its branch is on GitHub and a token is set | Prepare, Define done and Build show as verified, each with a link that opens the fact | The owner, after hand-over |
| Files outside `src/modules/workflow/` that the module needs | Its route files, the module list, the env file, `.env.example`, one migration, one line in Compose, the Playwright settings, and the tests and docs that name every module. Anything else is a gap in the module structure, to be recorded. | The builder |
| Existing behaviour changed | None: every existing scenario passes with no spec edited | The builder |

### Risks

| Risk | Likelihood | Mitigation |
| --- | --- | --- |
| On GitHub the author of a pull request cannot approve it. When the agent opens pull requests under the owner's account, the owner cannot give the approving review that stage 6 asks for. | High | The rule stays as asked. Review shows "waiting on you" and says why. The approval then has to come from a second account or a review app. This is the first open question. |
| A squash merge folds a branch into one commit, and the order of tests and implementation is lost on the default branch | Medium | Stage 3 reads the history from the pull request's head commit, which GitHub keeps after a merge and after the branch is deleted |
| A feature's tests and its implementation are on separate lines of history, so neither is the other's ancestor | Low | Stage 3 fails, and its sentence says that the order cannot be shown |
| The reported and the verified state of a stage disagree for a long time, and the page looks wrong | Medium | Expected, and useful: it is the gap the page exists to show. The sentence under each state says what GitHub saw. |
| The hook format changes | Medium | The snippet was checked against the docs on Dec 21, 2026, and the page says so. The reporter reads three fields of the input and ignores the rest. A broken hook stops events and breaks nothing else. |
| GitHub's API changes | Low | The client reads documented fields only. Unit tests cover the documented shapes, and the `@smoke` scenario a real answer. An unknown field is ignored. |
| A fine-grained token cannot read the check runs of a private repository | High for a private repository | The tracker falls back to the commit's workflow runs, which the same token can read. A repository whose checks come from another service shows Verify as not started, with a sentence that says no checks were found. |
| The rate limit is reached | Low | The 60-second keep, one read in flight for each project, and no call from the strip. A limit is shown in plain words and tried again on the next refresh. |
| A tracked repository has no Node, so the reporter cannot run | Low | The owner's projects all have it. The reporter is one file with no dependency; another language is a rewrite of thirty lines. |
| Someone else on the machine posts events | Low | Events only report. The app listens on localhost. |
| The token can do more than read | Medium | The README says to create it read-only. The module sends GET requests only, and a unit test fails if it sends anything else. |
| The event log grows without limit | Medium | One row is about 200 bytes, and a day of heavy use is a few thousand rows. The board reads the log grouped by branch, path and stage. Trimming is out of scope until it is needed. |
| Mock mode reaches the real GitHub | Low | Mock mode never fetches. A unit test fails if the client calls `fetch` with `MOCK_LLM=1`. |
| A path changed by a shell command is not reported, because the hook sees the command and not the files | Medium | Accepted: the file tools cover what an agent writes by hand. GitHub's facts do not depend on events. |

### Open questions

Each has the default the build uses.

- [ ] Who gives the approving review when the owner is also the author of every pull request? **Default: any approving review counts, whoever gives it, and until there is one the stage waits on the owner.**
- [ ] Does a card move when an event reports work, or only when a gate is verified? **Default: it moves on any sign of the feature's own, and the gates on the card say what is verified.**
- [ ] Should a spec that is only on the feature's branch count as verified? **Default: no, as asked. It counts when it is on the default branch.**
- [ ] Tests and implementation in one commit: failed, or good enough? **Default: failed. "Before" means an earlier commit.**
- [ ] How old may the last upkeep run be? **Default: 8 days.**
- [ ] Should a miss say whether its fix is a test or a rule? **Default: yes, so "rules added" can be counted apart from tests.**
- [ ] Should the reporter report a test run as Verify? The command is read inside the tracked repository and never sent. **Default: yes.**
- [ ] Is the sidebar entry called "Workflow", "Tracker" or "Method"? **Default: Workflow.**
- [ ] Which comes next after v1.6: session events on the strip (W23), commit statuses (W24), features found from GitHub (W25), or the history of a gate (W26)?
