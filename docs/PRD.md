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
