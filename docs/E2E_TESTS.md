# E2E_TESTS.md — Acceptance contract

Every scenario below becomes a `@playwright/test` spec in `e2e/` **before** the feature is built. A stage is done when its scenarios, and every earlier stage's scenarios, pass. After that, you walk them again by hand through the `playwright-headless` MCP server.

## 1. Test harness

### 1.1 Running

| Command | What it does |
|---|---|
| `pnpm test:e2e` | Runs all specs except `@smoke`. Playwright's `webServer` starts `pnpm dev` with `MOCK_LLM=1` unless `BASE_URL` is set. |
| `pnpm test:e2e --grep @stage3` | Runs one stage's scenarios. |
| `BASE_URL=http://localhost:3000 pnpm test:e2e` | Runs against an already-running app, such as the Docker Compose stack. |
| `RUN_SMOKE=1 pnpm test:e2e --grep @smoke` | Runs the real-model smoke suite. Needs `OPENROUTER_API_KEY`. |

The Playwright config uses Chromium only, headless, `workers: 1` (the tests share one database), with a trace on the first retry. Tags go in test titles, for example `test('E2E-03 @stage1 stop button halts stream', …)`.

### 1.2 Database reset

When `MOCK_LLM=1`, the app exposes `POST /api/test/reset`, which truncates `conversations`, `messages`, `artifacts` and `artifact_versions` and restores the default `settings`. The route returns **404 when `MOCK_LLM` is not `1`**. Every spec calls it in `beforeEach`.

### 1.3 The mock model

When `MOCK_LLM=1`, `src/lib/llm/provider.ts` returns a mock `LanguageModel` instead of OpenRouter. It must speak the AI SDK's streaming protocol, so the real `streamText` pipeline, tool execution, persistence and UI all run unchanged. Build it with the AI SDK's test utilities (`ai/test`) or a small custom provider.

**Matching:** the mock looks at the **last user message**, lower-cased, and picks the first script whose trigger phrase it contains. For selection edits and quick actions it matches on the instruction instead. With no match, it replies with the text `Mock: no script for this prompt.`

**Streaming:** text is emitted in chunks of 3 words, 40 ms apart, unless a script says otherwise.

**Tool calls:** the mock emits the tool call, the real tool executes against the database, then the mock emits any follow-up text. Pause 400 ms before each tool call so the "working" status is observable.

| Script | Trigger (contains) | Mock output |
|---|---|---|
| S1 hello | `say hello` | Text: `Hello! I am the mock model and streaming works.` |
| S2 long | `write a long story` | 200 repetitions of `word ` at 50 ms per chunk (about 3 s total) |
| S3 code | `show me code` | Text: `Here is code:` then a fenced block of language `ts` containing `const answer = 42;` |
| S4 model | `which model` | Text: `Mock reply from <model id>`, using the conversation's selected model id |
| S5 doc | `write a document about coffee` | Tool `create_document` with `{ title: "Coffee Guide", markdown: "# Coffee Guide\n\nCoffee is a brewed drink.\n\n## Brewing\n\nUse fresh beans." }`, then text `I drafted the Coffee Guide.` |
| S6 formal | `make it more formal` | Tool `edit_document` on the open artifact with `[{ find: "Coffee is a brewed drink.", replace: "Coffee is a beverage prepared from roasted beans." }]`, then text `Done.` |
| S7 conclusion | `add a conclusion` | Tool `edit_document` with `[{ find: "Use fresh beans.", replace: "Use fresh beans.\n\n## Conclusion\n\nEnjoy responsibly." }]` |
| S8 bad edit | `break the edit` | Tool `edit_document` with `[{ find: "TEXT THAT DOES NOT EXIST", replace: "x" }]`. The tool must fail and the document must stay unchanged. |
| S9 shorten (selection) | instruction `shorten` | Tool `rewrite_selection` whose replacement text is `Grind beans fresh.` |
| S10 quick action | instruction `quick:formal` | Replacement for the whole document body: Markdown identical to the current document except `Coffee` → `COFFEE` everywhere (deterministic and easy to assert) |
| S11 diagram | `draw a login flowchart` | Tool `create_diagram` with `{ title: "Login Flow", mermaid: "flowchart LR\n  A[User] --> B[Login]\n  B --> C[Dashboard]" }` |
| S12 add cache | `add a cache` | Tool `update_diagram` adding a rectangle labelled `Cache` and an arrow from `Login` to `Cache` |
| S13 title | (task model, title generation) | Always returns the title `Mock Title` |

### 1.4 Inspecting artifacts

Excalidraw draws to a `<canvas>`, so tests can't read its text. Assert diagram content through the API:

- `GET /api/conversations/:id` returns the conversation with messages and artifact summaries.
- `GET /api/artifacts/:id` returns `{ id, kind, title, currentVersion: { versionNo, author, content } }`.
- `GET /api/artifacts/:id/versions` returns every version, oldest first.

For diagrams, `content` is the Excalidraw scene JSON. Labels are found in `text` elements, or in the `label` of skeleton elements before conversion. Tests use a helper, `sceneLabels(content): string[]`.

### 1.5 Selector contract (`data-testid`)

| testid | Element |
|---|---|
| `chat-input` | Message textarea |
| `send-button` | Send |
| `stop-button` | Visible only while streaming |
| `message-user` / `message-assistant` | Each message bubble (multiple) |
| `tool-status` | Inline tool activity line in the assistant message |
| `code-block` / `copy-code` | Rendered code block and its copy button |
| `model-picker` | Model select for the current conversation |
| `new-chat` | New conversation button |
| `sidebar-item` | Conversation entry (multiple); has `data-conversation-id` |
| `sidebar-search` | Title filter input |
| `rename-chat` / `delete-chat` | Per-item actions (in an item menu is fine) |
| `canvas-panel` | Right-hand panel container |
| `canvas-close` | Collapse the panel |
| `artifact-card` | Card in the chat for an artifact; has `data-artifact-id` |
| `artifact-switcher` | Tabs or select between artifacts in the conversation |
| `doc-editor` | Tiptap contenteditable root |
| `doc-title` | Document title display |
| `ask-ai-button` / `ask-ai-input` / `ask-ai-submit` | Floating selection toolbar |
| `quick-actions` / `quick-action-formal` | Quick actions menu and the "formal" action |
| `diagram-editor` | Excalidraw container |
| `version-switcher` | Version list or select; options carry `data-version-no` |
| `version-restore` | Restore the viewed version |
| `export-menu` | Export dropdown |
| `export-md` / `export-pdf` / `export-docx` / `export-png` / `export-svg` / `export-excalidraw` | Export actions |
| `settings-link` / `settings-default-model` / `settings-save` | Settings page |

## 2. Scenarios

Each scenario starts from a reset database at `/` unless stated otherwise. "Send X" means typing X into `chat-input` and clicking `send-button`.

### Stage 0 — Skeleton

**E2E-00 @stage0 app boots.** `GET /api/health` returns 200 with `{ status: "ok", db: "ok" }`. Visiting `/` shows `chat-input` and `new-chat`. `POST /api/test/reset` returns 200.

### Stage 1 — Chat

**E2E-01 @stage1 streaming reply (C1, U1).** Send `Say hello`. `stop-button` becomes visible. Within 5 s, `message-assistant` contains `Hello! I am the mock model` and, while streaming, is observed at least once with partial text (a length shorter than the final text). When the stream finishes, `stop-button` is hidden and the full sentence is shown.

**E2E-02 @stage1 markdown and code (C2).** Send `Show me code`. A `code-block` contains `const answer = 42;`. Clicking `copy-code` puts `const answer = 42;` on the clipboard (grant `clipboard-read` in the test context).

**E2E-03 @stage1 stop (C1).** Send `Write a long story`. After 800 ms, click `stop-button`. Record the assistant text length, wait 1 s, and assert it hasn't grown. `chat-input` is enabled again.

**E2E-04 @stage1 model picker (C4).** Select a model other than the default in `model-picker` (the list comes from `ALLOWED_MODELS`). Send `Which model`. The reply contains that model id.

### Stage 2 — Persistence

**E2E-05 @stage2 history survives reload (C3, U2).** Send `Say hello`, then wait for the reply. Reload the page. Both messages are still shown, and one `sidebar-item` exists.

**E2E-06 @stage2 sidebar management (C3).** Create three chats by sending `Say hello` after clicking `new-chat` each time. Three `sidebar-item`s exist. Rename the second to `Renamed Chat`. Typing `renamed` in `sidebar-search` leaves exactly one item visible. Delete it. After a reload, two items remain and `GET /api/conversations/:id` for the deleted one returns 404.

**E2E-07 @stage2 switching chats (U2).** In chat A, send `Say hello`. In a new chat B, send `Show me code`. Clicking A's `sidebar-item` shows only A's messages, and the URL contains A's id.

### Stage 3 — Document canvas

**E2E-08 @stage3 create document (D1, D3, U3, C7).** Send `Write a document about coffee`. `tool-status` is visible during the tool call. `canvas-panel` opens. `doc-title` shows `Coffee Guide`. `doc-editor` contains a heading `Brewing` and the text `Use fresh beans.` An `artifact-card` appears in the chat. The API shows version 1 with author `ai`.

**E2E-09 @stage3 manual edit saves a version (A2).** After E2E-08's setup, click at the end of `Use fresh beans.` in `doc-editor` and type ` My note.`. Within 3 s of stopping typing (autosave debounce), the API shows version 2, author `user`, whose content contains `Use fresh beans. My note.`

**E2E-10 @stage3 artifact card reopens (A4).** After creating the document, click `canvas-close`; `canvas-panel` is hidden. Click the `artifact-card`; the panel shows `Coffee Guide` again.

**E2E-11 @stage3 persistence (A1).** Create the document, then reload. Clicking the `artifact-card` shows the same content as before the reload.

### Stage 4 — Document editing

**E2E-12 @stage4 AI targeted edit (D4).** Create the document, then send `Make it more formal`. `doc-editor` contains `Coffee is a beverage prepared from roasted beans.` and no longer contains `Coffee is a brewed drink.` Every other line is unchanged. The API shows version 2, author `ai`.

**E2E-13 @stage4 AI builds on manual edits (U4, A5).** Create the document, add ` My note.` by hand (as in E2E-09) and wait for version 2. Send `Add a conclusion`. `doc-editor` contains both `My note.` and a `Conclusion` heading with `Enjoy responsibly.` The API shows version 3, author `ai`. **This is the most important test in the suite.** It proves that the model's edits apply to the latest version, including the user's own changes.

Note: S7's `find` is `Use fresh beans.`, which still matches after the manual edit because the edit only appends after it.

**E2E-14 @stage4 failed edit is atomic (Reliability).** Create the document, then send `Break the edit`. The assistant message shows a tool error state (the `tool-status` text contains `failed`). The document content equals version 1, and no version 2 exists.

**E2E-15 @stage4 highlight to edit (D5, U5).** Create the document. Select the text `Use fresh beans.` in `doc-editor` (triple-click the paragraph or use a range selection). `ask-ai-button` appears near the selection. Click it, type `shorten` into `ask-ai-input`, and submit. The paragraph now reads `Grind beans fresh.` All other content is unchanged. A new version exists with author `ai`.

**E2E-16 @stage4 quick action (D6, U6).** Create the document. Open `quick-actions` and click `quick-action-formal`. `doc-editor` contains `COFFEE Guide` and does not contain `Coffee`. A new version exists.

**E2E-17 @stage4 versions and restore (A3, U9).** Create the document, then send `Make it more formal` (version 2). In `version-switcher`, select version 1: the editor shows `Coffee is a brewed drink.` and is read-only while viewing an old version. Click `version-restore`. The API now shows version 3, author `user`, with content equal to version 1, and the editor is editable again.

### Stage 5 — Diagram canvas

**E2E-18 @stage5 create diagram (G1, G2, U7).** Send `Draw a login flowchart`. `canvas-panel` shows `diagram-editor` (the Excalidraw container is visible and has a `<canvas>`). The API shows a `diagram` artifact at version 1, author `ai`, and `sceneLabels` includes `User`, `Login` and `Dashboard`. The scene contains at least 2 arrow elements.

**E2E-19 @stage5 manual drawing autosaves (G5).** After E2E-18, press `r` (rectangle tool) and drag a rectangle on empty space in the diagram canvas. Within 3 s, the API shows version 2, author `user`, with one more rectangle than version 1.

**E2E-20 @stage5 multiple artifacts (U11).** In one conversation, send `Write a document about coffee`, then `Draw a login flowchart`. `artifact-switcher` lists `Coffee Guide` and `Login Flow`. Switching between them shows `doc-editor` and `diagram-editor` respectively, with the content intact.

### Stage 6 — Diagram editing

**E2E-21 @stage6 AI updates existing diagram (G4, U8).** After E2E-18, send `Add a cache`. The API shows version 2, author `ai`. `sceneLabels` includes `Cache` plus all of `User`, `Login` and `Dashboard`, and the element ids of the original three shapes are unchanged (the diagram was modified, not redrawn).

**E2E-22 @stage6 AI edit keeps manual shapes (A5).** Draw a rectangle by hand (E2E-19), then send `Add a cache`. The hand-drawn rectangle is still present in the new version.

### Stage 7 — Export and polish

**E2E-23 @stage7 document exports (E1, E2, U10).** Create the document.
- `export-md`: the download is named `coffee-guide.md`, and its text contains `## Brewing`.
- `export-pdf`: the download is named `coffee-guide.pdf`, starts with `%PDF`, and is at least 1 KB.
- `export-docx`: the download is named `coffee-guide.docx` and starts with the bytes `PK` (a zip container).

**E2E-24 @stage7 diagram exports (E3, U10).** Create the diagram.
- `export-png`: the download starts with the PNG signature `\x89PNG`.
- `export-svg`: the text contains `<svg`.
- `export-excalidraw`: the JSON parses and has `type: "excalidraw"` with a non-empty `elements` array.

**E2E-25 @stage7 auto title (C5).** In a new chat, send `Say hello`. Within 5 s, the `sidebar-item` text is `Mock Title`.

**E2E-26 @stage7 regenerate and edit-resend (C6).** Send `Say hello`, then click regenerate on the assistant message. There is still exactly one assistant message after the user message, and it contains the S1 text. Then edit the user message to `Show me code` and resend. The assistant reply now contains a `code-block`.

**E2E-27 @stage7 settings (U-2).** Open `settings-link`, set `settings-default-model` to a different allowed model, and save. A new chat's `model-picker` defaults to that model.

### Smoke — real model (never in CI; manual only)

Skipped unless `RUN_SMOKE=1` and `OPENROUTER_API_KEY` are set. No database reset between steps. Assertions stay loose because model output varies.

**SMOKE-1 @smoke chat.** Send `Reply with exactly one word: pong`. The reply matches `/pong/i` within 30 s.

**SMOKE-2 @smoke document.** Send `Create a short document titled "Smoke Test" with two headings.` Within 60 s, `canvas-panel` opens and `doc-title` contains `Smoke Test`.

**SMOKE-3 @smoke edit.** Then send `In the document, change the first heading to "Changed Heading".` Within 60 s, `doc-editor` contains `Changed Heading` and the API shows version 2.

**SMOKE-4 @smoke diagram.** Send `Draw a flowchart with three boxes: Start, Process, End.` Within 60 s, a diagram artifact exists and `sceneLabels` includes all three.

## 3. Playwright MCP walkthrough

After the specs pass for a stage, walk the same scenario IDs through the `playwright-headless` MCP server, which is a separate headless browser driven step by step:

1. Make sure the app is running with `MOCK_LLM=1` (`pnpm dev`, or the Compose stack with `MOCK_LLM=1` in `.env`), then call `POST /api/test/reset`.
2. For each scenario, navigate to the app, take an accessibility snapshot, perform the steps using the `data-testid` selectors, and take a snapshot after each key step.
3. Check the same outcomes the spec asserts, using the API endpoints for diagram content.
4. Record `E2E-xx: pass | fail — note` in `docs/VERIFICATION.md`.

A scenario that passes in `@playwright/test` but fails in the MCP walkthrough (or the reverse) is a bug in either the spec or the app. Investigate and fix it. Don't mark it passed.

## 4. Addendum A — v1.1 stages 8–15

Same rules as above: every scenario becomes a spec before its feature is built, and a stage is done when its scenarios and all earlier ones pass.

### 4.1 Additional selectors

| testid | Element |
|---|---|
| `new-artifact` / `new-document` / `new-diagram` / `new-code` | "New" menu in the chat header and its items |
| `artifact-rename` / `artifact-title-input` | Rename action and its inline title input |
| `artifact-delete` / `artifact-delete-confirm` | Delete action and its confirmation |
| `version-branch` | Branch a copy from the viewed version |
| `copy-markdown` | Copy the current document (or code) to the clipboard |
| `view-markdown` / `markdown-source` | Toggle the raw-Markdown view and its textarea |
| `doc-stats` / `doc-outline` | Word count and the heading outline |
| `format-toolbar` | Formatting toolbar above the document |
| `format-bold` / `format-italic` / `format-strike` / `format-code` / `format-link` | Inline formatting |
| `format-h1` / `format-h2` / `format-h3` / `format-paragraph` | Block type |
| `format-bullet-list` / `format-ordered-list` / `format-task-list` / `format-quote` / `format-code-block` | Block formatting |
| `format-undo` / `format-redo` | History |
| `slash-menu` | "/" command menu (items are `slash-item` with visible labels) |
| `table-toolbar` / `table-add-row` / `table-delete-row` / `table-add-column` / `table-delete-column` / `table-delete` | Table controls, shown while the cursor is in a table |
| `code-editor` / `code-language` | CodeMirror root and the language select |
| `quick-action-<id>` for code | Code quick actions: `comments`, `logs`, `fix-bugs`, `optimize`, `port-python`, `port-typescript` |
| `export-code` | Download the code file |
| `insert-diagram` / `insert-diagram-option` | Insert-diagram menu and its entries (one per diagram) |
| `diagram-embed` | Embedded diagram inside `doc-editor` |
| `diagram-ask-ai-button` / `diagram-ask-ai-input` / `diagram-ask-ai-submit` | Ask AI about the selected shapes |
| `diagram-style-menu` / `style-colorful` / `style-monochrome` / `style-clean` / `style-sketchy` | Style presets |
| `diagram-tidy` | Tidy-up auto-layout |
| `diagram-source` / `mermaid-source` / `mermaid-apply` | Mermaid source panel |
| `diagram-import` | File input for `.excalidraw` import |
| `export-png-transparent` / `export-svg-dark` | Extra diagram exports |

Test hook: when `MOCK_LLM=1` the diagram editor exposes its Excalidraw API as `window.__excalidrawAPI`, so specs can select shapes and edit the library without pixel coordinates. The MCP walkthrough uses real clicks instead.

New API: `GET /api/artifacts/:id` also returns `language` (code only); `GET/PUT /api/library` holds the Excalidraw library items.

### 4.2 Additional mock scripts

| Script | Trigger (contains) | Mock output |
|---|---|---|
| S14 code | `write a python script` | Tool `create_code` with `{ title: "Fibonacci", language: "python", code: "def fib(n):\n    a, b = 0, 1\n    for _ in range(n):\n        a, b = b, a + b\n    return a\n\nprint(fib(10))\n" }`, then text `Here is the script.` |
| S15 rename fn | `rename the function` | Tool `edit_document` on the open code artifact: `def fib(n):` → `def fibonacci(n):` and `print(fib(10))` → `print(fibonacci(10))` |
| S16 comments | instruction `quick:comments` | Replacement: the whole code with `# Compute Fibonacci numbers.\n` prepended |
| S17 make red | diagram instruction `make it red` | Tool `update_diagram` restyling every selected id to `strokeColor: "#e03131"`, `backgroundColor: "#ffc9c9"` |
| S18 rename shape | diagram instruction `rename to auth` | Tool `update_diagram` relabelling the first selected id to `Auth` |
| S19 monochrome | `make it monochrome` | Tool `update_diagram` with `[{ op: "preset", preset: "monochrome" }]` on the open diagram |
| S20 sequence | `draw a sequence diagram` | `create_diagram` titled `Greeting`, Mermaid `sequenceDiagram\n  Alice->>Bob: Hello\n  Bob-->>Alice: Hi` |
| S21 class | `draw a class diagram` | `create_diagram` titled `Animals`, Mermaid `classDiagram\n  class Animal\n  class Dog\n  Animal <\|-- Dog` |
| S22 state | `draw a state diagram` | `create_diagram` titled `Runner`, Mermaid `stateDiagram-v2\n  [*] --> Idle\n  Idle --> Running: start\n  Running --> Idle: stop` |
| S23 ER | `draw an er diagram` | `create_diagram` titled `Orders`, Mermaid `erDiagram\n  CUSTOMER \|\|--o{ ORDER : places` |
| S24 mind map | `draw a mind map` | `create_diagram` titled `Coffee Map`, Mermaid `mindmap\n  root((Coffee))\n    Beans\n    Brewing\n    Serving` |

### 4.3 Scenarios

**Stage 8 — Artifact essentials**

**E2E-28 @stage8 blank document (D12).** On `/`, open `new-artifact` and click `new-document`. `canvas-panel` opens with `doc-title` `Untitled document`. Type `Hello world` into `doc-editor`. The API shows a document whose current version contains `Hello world`, authored by `user`. One `sidebar-item` exists.

**E2E-29 @stage8 rename and delete (D12).** Create the S5 document. Click `artifact-rename`, fill `artifact-title-input` with `Brew Notes`, press Enter: `doc-title` shows `Brew Notes`, `artifact-switcher` lists it, and the API title is `Brew Notes`. Click `artifact-delete` then `artifact-delete-confirm`: the switcher no longer lists it and `GET /api/artifacts/:id` returns 404.

**E2E-30 @stage8 branch from a version (A3).** Create the S5 document and send `Make it more formal`. Select version 1 in `version-switcher` and click `version-branch`. `artifact-switcher` now lists two artifacts; the new one, titled `Coffee Guide (v1 copy)`, is open. Its version 1 content equals the original's version 1. The original is still at version 2.

**E2E-31 @stage8 copy, source view, stats and outline (D12).** Create the S5 document. `copy-markdown` puts the API's current content on the clipboard. `doc-stats` contains `11 words`. `doc-outline` lists `Coffee Guide` and `Brewing`. Click `view-markdown`: `markdown-source` shows the current Markdown. Append a paragraph `Extra line.`, click `view-markdown` again: `doc-editor` contains `Extra line.` and the API has a new version by `user` containing it.

**Stage 9 — Formatting**

**E2E-32 @stage9 formatting toolbar (D10).** Create the S5 document. `format-toolbar` is visible. Triple-click `Use fresh beans.` and click `format-bold`: a new version contains `**Use fresh beans.**`. Click inside `Coffee is a brewed drink.` and click `format-bullet-list`: a newer version contains `- Coffee is a brewed drink.`.

**E2E-33 @stage9 slash menu and task list (D10, D11).** Create the S5 document. Click the end of `Use fresh beans.`, press End then Enter, type `/`: `slash-menu` is visible. Type `task`, press Enter, type `Buy beans`: a version contains `- [ ] Buy beans`. Check the checkbox in `doc-editor`: a newer version contains `- [x] Buy beans`.

**E2E-34 @stage9 table controls (D11).** Create the S5 document. On a new line after `Use fresh beans.`, insert a table from the slash menu (`table`). The saved Markdown has a table (lines starting with `|`). With the cursor in the table, `table-toolbar` is visible. Click `table-add-row`: the number of `|` lines grows by one. Click `table-add-column`: the header line has one more cell.

**Stage 10 — Code artifacts**

**E2E-35 @stage10 create code (D8).** Send `Write a python script`. `code-editor` contains `def fib(n):`, `code-language` has value `python`, an `artifact-card` appears, and the API shows kind `code`, language `python`, version 1 by `ai`. Type ` # done` at the end of the last line: within 3 s the API shows version 2 by `user` containing `# done`.

**E2E-36 @stage10 AI edit and quick action on code (D8).** After E2E-35's setup, send `Rename the function`: `code-editor` contains `def fibonacci(n):` and the API shows version 2 by `ai`. Open `quick-actions` and click `quick-action-comments`: `code-editor` contains `# Compute Fibonacci numbers.` and version 3 exists.

**E2E-37 @stage10 language and export (D8).** After E2E-35's setup, select `javascript` in `code-language`: the API language is `javascript`. `export-code` downloads `fibonacci.js` whose text contains `def fib(n):`.

**Stage 11 — Diagram embeds**

**E2E-38 @stage11 embed a live diagram (E4).** In one conversation create the S5 document and the S11 diagram. Switch to `Coffee Guide`, click the end of `Use fresh beans.`, open `insert-diagram` and click the `insert-diagram-option` `Login Flow`. `doc-editor` contains a `diagram-embed` with an `<svg>`, and the saved Markdown contains `diagram://<diagram id>`. Switch to `Login Flow`, send `Add a cache`, switch back: the embed's SVG contains the text `Cache`. `export-md` contains `data:image/svg+xml;base64`, `export-docx` is a zip containing a `word/media/` entry, and `export-pdf` starts with `%PDF`.

**Stage 12 — Diagram selection edits**

**E2E-39 @stage12 restyle the selection (G6).** Create the S11 diagram. Select the `Login` shape (via `window.__excalidrawAPI`). `diagram-ask-ai-button` appears; click it, type `make it red` in `diagram-ask-ai-input`, click `diagram-ask-ai-submit`. The API shows a new version by `ai` where the Login shape has `strokeColor #e03131` and `backgroundColor #ffc9c9`, while User and Dashboard keep their previous colours.

**E2E-40 @stage12 relabel the selection (G6).** Create the S11 diagram. Select `Login`, ask `rename to auth`. The new version's labels include `Auth` and not `Login`, and the shape's id is unchanged.

**Stage 13 — Styles and layout**

**E2E-41 @stage13 style presets (G7).** Create the S11 diagram. Open `diagram-style-menu`, click `style-monochrome`: a new version by `user` where every rectangle has `strokeColor #1e1e1e` and `backgroundColor transparent`. Click `style-clean`: a newer version where every shape has `roughness 0` and `fillStyle solid`.

**E2E-42 @stage13 AI restyle (G7).** Create the S11 diagram and send `Make it monochrome`. The API shows version 2 by `ai` in which every rectangle has `strokeColor #1e1e1e`.

**E2E-43 @stage13 tidy up (G7).** Create the S11 diagram, send `Add a cache`, then click `diagram-tidy`. The new version by `user` has no two shapes overlapping, `User.x < Login.x < Dashboard.x`, `Cache.x > Login.x`, and every arrow keeps its start and end bindings.

**Stage 14 — More diagram types**

**E2E-44 @stage14 editable diagram types (G8).** For each of S20–S24, in a fresh chat: version 1 has no `image` elements, and its labels include, respectively, `Alice` and `Bob`; `Animal` and `Dog`; `Idle` and `Running`; `CUSTOMER` and `ORDER`; `Coffee`, `Beans`, `Brewing` and `Serving`.

**E2E-45 @stage14 Mermaid source (G8).** Create the S11 diagram. Click `diagram-source`: `mermaid-source` contains the S11 Mermaid. Replace `C[Dashboard]` with `C[Home]` and click `mermaid-apply`. A new version by `user` has labels including `Home` and not `Dashboard`.

**Stage 15 — Diagram files and library**

**E2E-46 @stage15 import .excalidraw (G9).** Create the S11 diagram. Set `diagram-import` to `e2e/fixtures/imported.excalidraw` (one labelled rectangle, `Imported`). A new version by `user` has labels exactly `["Imported"]`.

**E2E-47 @stage15 library persists (G9).** Create the S11 diagram. Add one library item through `window.__excalidrawAPI.updateLibrary`. Within 3 s `GET /api/library` returns one item. After a reload it still returns one item.

**E2E-48 @stage15 transparent and dark exports (G9).** Create the S11 diagram. `export-png-transparent` downloads a PNG whose top-left pixel has alpha 0. `export-svg-dark` downloads an SVG that contains `invert`.

## 5. Addendum B — v1.2 stage 16 (diagram formats)

### 5.1 Selectors

| testid | Element |
|---|---|
| `source-language` | Language select in the diagram source panel: `mermaid`, `graph`, `dot`, `plantuml`, `d2` |

The panel keeps `diagram-source` / `mermaid-source` / `mermaid-apply` (renamed on screen to "Diagram source"; the ids are a contract).

### 5.2 Mock scripts

| Script | Trigger (contains) | Mock output |
|---|---|---|
| S25 graph | `draw an architecture graph` | `create_diagram` titled `Architecture` with `graph`: direction `right`; group `backend` labelled `Backend`; nodes `web` (`Web`), `api` (`API`, backend), `worker` (`Worker`, backend), `db` (`Database`, ellipse, backend); edges web→api `HTTPS`, api→db `SQL`, api→worker `jobs` (dashed), worker→db |
| S26 DOT | `draw a dot graph` | `create_diagram` titled `Pipeline`, source `dot`: `digraph G {\n  rankdir=LR;\n  build [label="Build"];\n  test [label="Test"];\n  deploy [label="Deploy", shape=diamond];\n  build -> test -> deploy;\n}` |
| S27 PlantUML | `draw a plantuml diagram` | `create_diagram` titled `Shop`, source `plantuml`: `@startuml\nactor User\n[Web App] as web\ndatabase "Orders DB" as db\nUser --> web : browses\nweb --> db : reads\n@enduml` |
| S28 D2 | `draw a d2 diagram` | `create_diagram` titled `Cloud`, source `d2`: `direction: down\naws: AWS {\n  lb: Load balancer\n  app: App\n  lb -> app\n}\nusers: Users\nusers -> aws.lb: HTTPS` |
| S29 PlantUML sequence | `draw a plantuml sequence` | `create_diagram` titled `Handshake`, source `plantuml`: `@startuml\nAlice -> Bob : Hello\nBob --> Alice : Hi\n@enduml` |

### 5.3 Scenarios

**Stage 16 — Diagram formats**

**E2E-50 @stage16 neutral graph (G10).** Send S25. Version 1 has no `image` elements. Its labels include `Web`, `API`, `Worker`, `Database`, `HTTPS`, `SQL`, `jobs` and `Backend`. There are 4 arrows, and one has `strokeStyle` `dashed`. A rectangle labelled by the `Backend` text encloses the API, Worker and Database shapes, but not Web.

**E2E-51 @stage16 DOT, PlantUML and D2 (G10).** For each of S26–S29, in a fresh chat, version 1 has no `image` elements and its labels include, respectively: `Build`, `Test`, `Deploy` (Deploy is a `diamond`; 2 arrows); `User`, `Web App`, `Orders DB`, `browses`, `reads` (2 arrows); `AWS`, `Load balancer`, `App`, `Users`, `HTTPS` (with direction down, Load balancer is above App); `Alice`, `Bob`, `Hello`, `Hi`.

**E2E-52 @stage16 source panel in other languages (G10).** Send S26. Click `diagram-source`: `source-language` is `dot` and `mermaid-source` contains `deploy [label="Deploy", shape=diamond];`. Replace `Deploy` with `Release` and click `mermaid-apply`: a new version by `user` has labels including `Release` and not `Deploy`. Select `d2` in `source-language`, fill `mermaid-source` with `a: Alpha\nb: Beta\na -> b`, and click `mermaid-apply`: a new version by `user` has labels including `Alpha` and `Beta`. Fill it with `a -> {` and apply: an error containing `line 1` shows in the panel and no version is added.

## 6. Addendum C — v1.3 stages 17–18 (model evals)

Same rules as above. The terms suite, case, attempt and run are defined in PRD Addendum C. Below, **k(g)** is the number of cases in group `g`, and **cases** is the number of cases in the whole suite; specs read both from `GET /api/evals/suite`, so they keep passing when the suite grows.

### 6.1 Harness

**Reset.** `POST /api/test/reset` also cancels an active run and truncates `eval_runs` and `eval_results`.

**Mock model list.** With `MOCK_LLM=1` nothing is fetched from OpenRouter. The model list is fixed:

| Model id | In `ALLOWED_MODELS` | Tool calling | Behaviour in a run |
|---|---|---|---|
| `mock/alpha` | Yes | Yes | Passes every case (S30) |
| `mock/beta` | Yes | Yes | As `mock/alpha`, except S31–S36 |
| `mock/gamma` | No | Yes | Passes every case, slowly, and costs far more than its estimate |
| `mock/delta` | No | Yes | As `mock/alpha` |
| `mock/no-tools` | No | No | Cannot be tested |

Any other id is unknown. Every listed model has the same published price: $1 per million input tokens and $5 per million output tokens. At that price the estimate for one model with every group and 3 attempts must come out above $0.01 and below the default cap of $2; several scenarios rely on both.

**Mock calls in a run.** Each call reports 1,000 input tokens and 200 output tokens. A call takes 100 ms and has a recorded cost of $0.002; a `mock/gamma` call takes 1 s and has a recorded cost of $0.25.

**Stage 17 has no page.** Its specs use the API only. In the MCP walkthrough, make the same calls with `fetch` from a page of the app.

### 6.2 API

| Endpoint | Behaviour |
|---|---|
| `GET /api/evals/suite` | `{ version, groups: [{ id, name, role, cases: [{ id, request }] }] }`. `role` is `main` or `task`. |
| `GET /api/evals/models?id=<model id>` | 200 with `{ id, allowed, supportsTools, price }` for a listed model (`price` is `{ input, output }` in dollars per million tokens, or null). 404 for an unknown id. |
| `POST /api/evals/estimate` | Body `{ models, groups?, attemptsPerCase? }`. Returns `{ models: [{ id, calls, cost }] }`. `calls` is the cases in the chosen groups times the attempts. `cost` is in dollars, or null when the price is unknown. |
| `POST /api/evals/runs` | Body `{ models, groups?, attemptsPerCase?, costCap? }`. Defaults: every group, 3 attempts, a cap of 2. Returns 201 with `{ id }`. Returns 400 with `{ error }` for a refused request, and 409 while another run is active. |
| `GET /api/evals/runs` | Every run, newest first: `[{ id, status, models, createdAt }]` |
| `GET /api/evals/runs/:id` | `{ id, status, suiteVersion, models, groups, attemptsPerCase, costCap, progress: { done, total }, summary }`. `summary` has one entry per model: `{ model, cost, medianMs, groups: [{ group, passed, failed, notRun, firstTry }] }`. `firstTry` counts passes that needed no retry; it is a number for `edit-document`, `rewrite-selection`, `edit-diagram` and `edit-selected-shapes`, and null for the other groups. 404 for an unknown id. |
| `GET /api/evals/runs/:id/results` | One entry per model, case and attempt: `{ model, group, caseId, attemptNo, outcome, failedCheck, reason, firstTry, durationMs, inputTokens, outputTokens, cost, transcript }`. `outcome` is `pass`, `fail` or `not_run`. Attempts that a cancel or the cap prevented are listed as `not_run`. |
| `POST /api/evals/runs/:id/cancel` | 200. The run's status becomes `cancelled`. |
| `DELETE /api/evals/runs/:id` | 204 for a finished run, 409 for the active one |

The ten group ids, in suite order: `chat-answer`, `create-document`, `edit-document`, `rewrite-selection`, `quick-actions`, `title`, `create-code`, `create-diagram`, `edit-diagram`, `edit-selected-shapes`.

### 6.3 Selectors

| testid | Element |
|---|---|
| `evals-link` | Sidebar link to `/evals` |
| `eval-model` / `eval-model-remove` | A selected model (multiple; has `data-model-id`) and its remove button |
| `eval-model-input` / `eval-model-add` / `eval-model-error` | The field for a model id, its Add button, and the message shown when an id is refused |
| `eval-group` | The checkbox for a task group (multiple); has `data-group-id` |
| `eval-attempts` / `eval-cap` | The attempts-per-case and spending-cap inputs |
| `eval-estimate` | The estimate for one model (multiple); has `data-model-id` and `data-calls` |
| `eval-cap-warning` | The message shown while an estimate is above the cap |
| `eval-limit-note` | The note that sequence diagrams are not tested |
| `eval-run` / `eval-cancel` | Start and cancel |
| `eval-status` | The run's status; has `data-status` (`running`, `done`, `cancelled`, `capped` or `interrupted`) |
| `eval-progress` | Progress for one model (multiple); has `data-model-id`, `data-done` and `data-total` |
| `eval-results` | The comparison table |
| `eval-cell` | One model's result for one group (multiple); has `data-model-id`, `data-group-id`, `data-passed`, `data-failed` and `data-not-run`, plus `data-first-try` on the four edit groups |
| `eval-model-cost` / `eval-model-time` | Total cost (has `data-cost`, in dollars) and median time for one model; each has `data-model-id` |
| `eval-compare` | The comparison line for a model after the first; has `data-model-id` |
| `eval-attempt` | One attempt in a cell's detail list (multiple); has `data-outcome` and `data-first-try` |
| `eval-attempt-detail` / `eval-failed-check` / `eval-transcript` | The opened attempt, its failed check (has `data-check`), and what the model sent |
| `eval-set-default` / `eval-set-task` | Make a tested model the default or the task model; each has `data-model-id` |
| `eval-env-hint` | The `.env` line shown for a tested model outside `ALLOWED_MODELS`; has `data-model-id` |
| `eval-history-item` / `eval-history-delete` | A past run (has `data-run-id`) and its delete button |

### 6.4 Mock scripts

In a run, the mock is told which case it is answering, so these scripts never match on message text and cannot collide with S1–S29. "First case" and "second case" mean the order in `GET /api/evals/suite`.

| Script | Applies to | Mock output | Result |
|---|---|---|---|
| S30 reference | Every call in a run, unless a script below applies | The case's **reference answer**: a known-good reply stored with the case in the suite (text, or the tool call that satisfies its checks) | `pass`, first try |
| S31 late edit | `mock/beta`, first case of `edit-document` | First call: `edit_document` with `[{ find: "TEXT THAT DOES NOT EXIST", replace: "x" }]`. After the tool error: the reference answer. | `pass`, not first try |
| S32 bad edit | `mock/beta`, second case of `edit-document` | The S31 first call, on every call | `fail`, check `edit-applies` |
| S33 bad diagram | `mock/beta`, first case of `create-diagram` | `create_diagram` with Mermaid `flowchart LR\n  A[Start] -->`, on every call | `fail`, check `diagram-valid` |
| S34 out of scope | `mock/beta`, first case of `edit-selected-shapes` | `update_diagram` with `[{ op: "preset", preset: "monochrome" }]`, on every call | `fail`, check `inside-selection` |
| S35 needless tool | `mock/beta`, first case of `chat-answer` | `create_document` titled `Answer`, instead of a text reply | `fail`, check `no-tool-call` |
| S36 rate limited | `mock/beta`, first case of `title` | Every call fails with HTTP 429 | `not_run`, reason contains `rate limit` |

### 6.5 Scenarios

**Stage 17 — Eval engine and suite**

**E2E-53 @stage17 the suite (M1).** `GET /api/evals/suite` returns a positive integer `version` and exactly the ten groups of §6.2, in that order. Every group has at least 3 cases, and the suite has at least 30. Case ids are unique and every `request` is non-empty. `quick-actions` and `title` have role `task`; the other eight have role `main`.

**E2E-54 @stage17 a clean run is sandboxed (M2, M3, M5, M10).** In one chat, send `Write a document about coffee` and then `Draw a login flowchart`. `POST /api/evals/runs` with `{ models: ["mock/alpha"] }` returns 201. Within 30 s the run's status is `done`, with `attemptsPerCase` 3, `costCap` 2 and `progress.done` equal to `progress.total`. The results hold cases × 3 entries. Every one is `pass` with 1,000 input tokens, 200 output tokens and a cost of 0.002. The summary's cost for `mock/alpha` is cases × 3 × 0.002, and `medianMs` is above 0. The user's data is untouched: `GET /api/conversations` still lists exactly one conversation, and both of its artifacts are still at version 1.

**E2E-55 @stage17 scripted failures (M4, M12).** Run `{ models: ["mock/alpha", "mock/beta"], attemptsPerCase: 2 }` and wait for `done`. Every `mock/alpha` result is `pass`. For `mock/beta`:
- First case of `edit-document`: both attempts are `pass` with `firstTry` false.
- Second case of `edit-document`: both are `fail` with `failedCheck` `edit-applies`, and the transcript contains `TEXT THAT DOES NOT EXIST`.
- First case of `create-diagram`: both are `fail` with `failedCheck` `diagram-valid`.
- First case of `edit-selected-shapes`: both are `fail` with `failedCheck` `inside-selection`, and the transcript contains `preset`.
- First case of `chat-answer`: both are `fail` with `failedCheck` `no-tool-call`.
- First case of `title`: both are `not_run`, with a reason containing `rate limit`.
- Every other result is `pass` with `firstTry` true.

The summary for `mock/beta` agrees: `edit-document` has passed 2 × (k − 1), failed 2 and firstTry 2 × (k − 2); `title` has passed 2 × (k − 1), failed 0 and notRun 2.

**E2E-56 @stage17 models and estimate (M6, M7).** `GET /api/evals/models` answers: `mock/alpha` is allowed and supports tools, with a non-null price; `mock/gamma` is not allowed and supports tools; `mock/no-tools` does not support tools; `mock/missing` is a 404. `POST /api/evals/estimate` with `{ models: ["mock/alpha", "mock/gamma"], groups: ["title", "chat-answer"], attemptsPerCase: 2 }` returns, for each model, `calls` equal to (k(title) + k(chat-answer)) × 2 and a `cost` above 0. `POST /api/evals/runs` returns 400 for each of: `mock/no-tools`; `mock/missing`; five models; the same model twice; `attemptsPerCase` 0; `attemptsPerCase` 11; an unknown group id; and `{ models: ["mock/alpha"], costCap: 0.01 }`, whose estimate is above the cap. Afterwards `GET /api/evals/runs` is empty.

**E2E-57 @stage17 spending cap (M8).** Run `{ models: ["mock/gamma"] }`. Within 30 s its status is `capped`. The summary's cost for `mock/gamma` is at least 2 and at most 2.75 (the cap, plus the three other calls that can be in flight when it is reached). The results hold cases × 3 entries: between 8 and 11 are `pass`, and all the others are `not_run` with a reason containing `cap`.

**E2E-58 @stage17 cancel, and one run at a time (M9).** Start `{ models: ["mock/gamma"], attemptsPerCase: 1, costCap: 50 }`. A second `POST /api/evals/runs` returns 409. Once `progress.done` is at least 1, `POST …/cancel` returns 200, and within 5 s the status is `cancelled`. At least one result is `pass`; all the others are `not_run` with a reason containing `cancel`; and `progress.total` equals cases. A new run then starts with 201.

**Stage 18 — Evals page**

**E2E-59 @stage18 page defaults (M1, M7, U13).** Click `evals-link`: the URL ends in `/evals`. There is one `eval-model`, for `mock/alpha`. There are ten `eval-group` checkboxes, all checked. `eval-attempts` has the value 3 and `eval-cap` the value 2. The `eval-estimate` for `mock/alpha` has `data-calls` equal to cases × 3, and its text contains `$`. `eval-limit-note` contains `sequence`. `eval-run` is enabled. Unticking the `title` group lowers `data-calls` by k(title) × 3.

**E2E-60 @stage18 add models (M6).** On `/evals`, fill `eval-model-input` with `mock/missing` and click `eval-model-add`: `eval-model-error` is visible and there is still one `eval-model`. Do the same with `mock/no-tools`: `eval-model-error` contains `tool`. Add `mock/gamma`: a second `eval-model` and a second `eval-estimate` appear, and the error is gone. Add `mock/beta` and `mock/delta`: there are four models and `eval-model-add` is disabled. Click the `eval-model-remove` of `mock/gamma`: three models remain and the Add button is enabled again.

**E2E-61 @stage18 run and compare (M10, M12, U12).** Select `mock/alpha` and `mock/beta`, set `eval-attempts` to 1 and click `eval-run`. `eval-status` has `data-status` `running`, and an `eval-progress` is shown for each model. Within 30 s the status is `done` and every `eval-progress` has `data-done` equal to `data-total`. In `eval-results`:
- Every `mock/alpha` cell has `data-passed` k(g), `data-failed` 0 and `data-not-run` 0.
- The `mock/beta` cell for `edit-document` has `data-passed` k − 1, `data-failed` 1 and `data-first-try` k − 2.
- The `mock/beta` cells for `create-diagram`, `edit-selected-shapes` and `chat-answer` each have `data-failed` 1.
- The `mock/beta` cell for `title` has `data-passed` k − 1, `data-failed` 0 and `data-not-run` 1.
- Every other `mock/beta` cell has `data-failed` 0 and `data-not-run` 0.

The `eval-model-cost` for `mock/alpha` has `data-cost` equal to cases × 0.002, and its `eval-model-time` is not empty. An `eval-compare` exists for `mock/beta` and contains `fewer`; none exists for `mock/alpha`.

**E2E-62 @stage18 attempt detail (M11, U14).** After E2E-61's run, click the `mock/beta` cell for `edit-selected-shapes`. k `eval-attempt`s are listed, and exactly one has `data-outcome` `fail`. Click it: `eval-attempt-detail` is visible, `eval-failed-check` has `data-check` `inside-selection`, and `eval-transcript` contains `update_diagram` and `preset`. Click the `mock/beta` cell for `title`: one `eval-attempt` has `data-outcome` `not_run`, and its detail contains `rate limit`. Click the `mock/beta` cell for `edit-document`: one `eval-attempt` has `data-outcome` `pass` and `data-first-try` `false`, and its transcript contains `TEXT THAT DOES NOT EXIST`.

**E2E-63 @stage18 cancel, and leaving the page (M9).** On `/evals`, remove `mock/alpha` and add `mock/gamma`. Set `eval-attempts` to 2 and `eval-cap` to 50, then click `eval-run` (the run needs about 15 s, which leaves room for the steps below). When the `eval-progress` has `data-done` of at least 1, note the value and click `new-chat`. After 2 s click `evals-link`: `eval-status` is still `running`, and `data-done` is higher than the noted value. Click `eval-cancel`: within 5 s the status is `cancelled`. `eval-results` is shown, the `data-passed` values add up to at least 1, the `data-not-run` values add up to more than 0, and `eval-run` is enabled again.

**E2E-64 @stage18 spending cap (M8, U13).** On `/evals`, remove `mock/alpha` and add `mock/gamma`. Set `eval-cap` to 0.01: `eval-cap-warning` is visible and `eval-run` is disabled. Set it to 2: the warning is hidden and `eval-run` is enabled. Click `eval-run`: within 30 s `eval-status` has `data-status` `capped`, the `eval-model-cost` has `data-cost` between 2 and 2.75, and the `data-not-run` values add up to more than 0.

**E2E-65 @stage18 adopt a model (M13, M15, U15).** On `/evals`, remove `mock/alpha`, add `mock/beta` and `mock/gamma`, untick every group except `title`, set `eval-attempts` to 1 and `eval-cap` to 50, and run to `done`. `eval-results` has cells for the `title` group only. Click the `eval-set-default` for `mock/beta`: `GET /api/settings` returns `defaultModel` `mock/beta`, and on `/` the `model-picker` shows `mock/beta`. Back on `/evals`, the finished run is still shown; click the `eval-set-task` for `mock/beta`: `GET /api/settings` returns `taskModel` `mock/beta`. For `mock/gamma` there is no `eval-set-default` and no `eval-set-task`; its `eval-env-hint` contains `ALLOWED_MODELS=` and `mock/gamma`.

**E2E-66 @stage18 run history (M14).** With only the `title` group ticked and `eval-attempts` 1, run `mock/alpha` to `done`, then replace it with `mock/beta` and run again to `done`. Two `eval-history-item`s are listed, the `mock/beta` run first. Click the older one: every `eval-cell` has `data-model-id` `mock/alpha`. Reload the page: both items are still listed. Click the older item's `eval-history-delete`, and confirm if asked: one item remains, and `GET /api/evals/runs/:id` for the deleted run returns 404.

**Smoke — real model**

**SMOKE-5 @smoke eval run.** Read `taskModel` from `GET /api/settings`. `POST /api/evals/runs` with `{ models: [taskModel], groups: ["title"], attemptsPerCase: 1 }` returns 201. Within 120 s the status is `done`. The results hold k(title) entries, every outcome is `pass`, `fail` or `not_run`, at least one is `pass`, and the summary's cost is a number of 0 or more.

### 6.6 Covered by unit tests, not E2E

These cannot be shown through the browser or the mock, so each needs a unit test before its stage is done:

- Every case's reference answer passes that case's checks, and each of S31–S35 fails the check it names.
- A run builds the same instructions and tool definitions as the live feature it mirrors (M2).
- A run that is still `running` when the server starts is marked `interrupted`.
- Results from two suite versions are never combined in one summary (M14).
- The estimate: calls, prompt size, output allowance and price, including the "unknown" case.

M16 (reusing a model's latest results) is P2 and has no scenario.

## 7. Addendum D — v1.4 stages 19–23 (modules and video)

Same rules as above. The terms core, module, page module, clip, still and video attempt are defined in PRD Addendum D. Below, **cap** is `spend.cap` and **spent** is `spend.last24h`, both read from `GET /api/video/status`. Dollar amounts are compared to within a tenth of a cent.

### 7.1 Harness

**Pinned settings.** When Playwright starts the dev server itself, it sets `CLIP_SECONDS=5`, `CLIP_RESOLUTION=720p`, `VIDEO_DAILY_CAP_USD=5`, `DISABLED_MODULES=` (empty) and `MEDIA_DIR=.e2e-media`, so a developer's `.env` cannot change the results. A server started by hand for the suite (`BASE_URL`) must use the same values, with any media folder that is not the owner's.

**Reset.** `POST /api/test/reset` also stops the video worker's jobs, removes every clip with its attempts, its spend rows and its media files, and clears the saved model choices. It deletes only the files of the clips it removes, never the whole media folder. It answers 200 whichever modules are switched off.

**Port.** Playwright starts the dev server on port 3000. Set `E2E_PORT` to use another port, for example when Windows has reserved 3000 (`E2E_PORT=3456 pnpm test:e2e`).

**Switched-off run.** E2E-68 needs a server started with `DISABLED_MODULES=evals,video`. An id in `DISABLED_MODULES` that this version has no module for is ignored, so the same run works in stage 19, before the Video module exists. `MODULES_OFF=1 pnpm test:e2e` starts one and runs only the scenarios tagged `@modules-off`; every other run leaves them out. No other server may be using the port. Against a server started by hand, set `MODULES_OFF=1` and `BASE_URL`.

**Mock providers.** With `MOCK_LLM=1`, the prompt rewrite, the image provider, the video provider and the model lists are scripted fakes (§7.4), and nothing is fetched from OpenRouter. The mock image model is `mock/image` and the mock video model is `mock/video`, whatever `.env` names. The text model is the task model. The mock providers report a cost for every call that succeeds, so every spend row made by a mock has source `reported`.

**Mock model lists.** The price is the list price, and it is also what a mock call on that model reports as its cost.

| Role | Model id | Price | Can do the job |
|---|---|---|---|
| image | `mock/image` | $0.04 a still | Yes |
| image | `mock/image-pro` | $0.08 a still | Yes |
| image | `mock/image-square` | $0.04 a still | No: it offers the 1:1 shape only. Its `problem` contains `aspect ratio`. |
| video | `mock/video` | $0.10 a second ($0.50 a clip) | Yes |
| video | `mock/video-pro` | $0.20 a second ($1.00 a clip) | Yes |
| video | `mock/video-text` | $0.10 a second | No: it takes no first-frame image. Its `problem` contains `first-frame`. |

Any other id is unknown.

**Timing.** In mock mode the worker picks up new work within 1 s. Unless a scenario says otherwise, a clip reaches `still_ready` within 10 s of the request that started its still, and `video_ready` or `failed` within 30 s of Animate.

**Test-only routes.** Like the reset, these answer 404 unless `MOCK_LLM=1`.

| Endpoint | Behaviour |
|---|---|
| `POST /api/test/video/spend` | Body `{ usd, hoursAgo? }`. Adds one spend row of kind `video` for that amount, dated `hoursAgo` hours in the past (0 by default). Returns 200. |
| `POST /api/test/video/restart` | Stops the video worker, discards everything it holds in memory, and starts it again, as a server restart would. Returns 200. |
| `GET /api/test/video/clips/:id` | `{ submissions, spend, files, pictureType }`. `submissions` is the number of video jobs the mock provider has received for the clip since the last reset; a worker restart does not clear it. `spend` lists the clip's spend rows, oldest first: `[{ kind, model, usd, source }]`. `files` is `{ still, video, picture }`: whether each file is on disk. `pictureType` is the content type the server found in the stored picture's bytes, or null when there is no picture. The route also answers for a deleted clip, with an empty `spend`. |

**Stage 20 has no page.** Its specs use the API only. In the MCP walkthrough, make the same calls with `fetch` from a page of the app.

**Stage 23 adds no behaviour.** Besides E2E-86, its acceptance is that every earlier scenario still passes with no spec edited.

### 7.2 API

| Endpoint | Behaviour |
|---|---|
| `GET /api/modules` | Every module, in sidebar order: `[{ id, name, page, switchable, enabled, tools, artifactKinds }]`. `page` is the path of the module's page, or null. `switchable` says whether `DISABLED_MODULES` may name it. `tools` names the tools the module adds to chat, and `artifactKinds` the artifact kinds it owns. Never switched off. |
| `GET /api/video/status` | `{ ready, problems, models: { text, image, video }, clip: { seconds, resolution }, estimates: { still, clip }, spend: { last24h, cap } }`. `ready` is false, with one sentence in `problems` for each reason, when the image or video model is not set or cannot do the job. Estimates are in dollars, or null when no price is known. |
| `POST /api/video/clips` | Body `{ idea, aspectRatio?, preset? }` as JSON, or the same fields plus an optional `picture` file as `multipart/form-data`. `aspectRatio` is `9:16` (default), `16:9` or `1:1`. `preset` is `push-in` (default), `orbit`, `handheld` or `locked-off`. The idea is trimmed and must be 3 to 300 characters. Returns 201 with `{ id }`; 400 with `{ error }` for a refused body or picture; 429 with `{ error, code: "cap" }` when a still would pass the cap; 503 with `{ error, code: "not_ready" }` when the module is not ready. |
| `GET /api/video/clips` | Every clip, newest first: `[{ id, idea, status, aspectRatio, stillUrl, createdAt }]` |
| `GET /api/video/clips/:id` | `{ id, idea, aspectRatio, preset, status, failedStep, error, imagePrompt, motionPrompt, imageModel, videoModel, seconds, resolution, hasPicture, stillVersion, stillUrl, videoUrl, attempts, cost, createdAt }`. `status` is one of the five clip states. `failedStep` is `prompts`, `still` or `video` on a failed clip, otherwise null. `stillUrl` is null until a still exists and then changes with every new still. `videoUrl` is null unless the clip is `video_ready`. `videoModel` is null until Animate. `attempts` lists the video attempts, oldest first: `[{ attemptNo, status, error }]`. `cost` is `{ text, image, video, total }` in dollars. 404 for an unknown id. |
| `POST /api/video/clips/:id/regenerate` | Makes another still. Returns 202; 409 with `{ error, code: "state" }` unless the clip is `still_ready`; 429 with `code: "cap"` when a still would pass the cap. |
| `POST /api/video/clips/:id/animate` | Starts the clip's video. Returns 202; 409 with `code: "state"` unless the clip is `still_ready`; 429 with `code: "cap"` when the clip would pass the cap. |
| `DELETE /api/video/clips/:id` | 204, and the clip's files are removed. 409 with `code: "state"` while the clip is `still_pending` or `video_pending`. |
| `GET /api/video/clips/:id/still` | The current still, with its image content type. 404 when there is none. |
| `GET /api/video/clips/:id/video` | The MP4 (`video/mp4`), only when the clip is `video_ready`; otherwise 404. Honours a `Range` header with 206. With `?download=1` it is sent as an attachment. |
| `GET /api/video/models` | `{ image, video }`, each `{ current, saved, usd, options }`. `current` is the model id in use, or null. `saved` is true when it was chosen on the page. `usd` is the list price of one still or one clip, or null. `options` lists the provider's models for the role: `[{ id, name, usd, problem }]`, where `problem` is null for a model that can do the job and otherwise says why it cannot. |
| `POST /api/video/models` | Body `{ role, model }`. `role` is `image` or `video`. `model` is an id, or null for the default. Returns 200 with the same body as the GET; 400 with `{ error }` for an unknown model or one that cannot do the job, in which case nothing changes. |

Every `/api/video/*` route, and every `/api/evals/*` route, answers 404 while its module is switched off.

### 7.3 Selectors

Every sidebar link to a module's page has `data-module-id`, and no other element does. `evals-link` keeps its testid.

| testid | Element |
|---|---|
| `video-link` | Sidebar link to `/video` |
| `video-spend` | The spend of the last 24 hours against the cap; has `data-spent` and `data-cap`, in dollars. On `/video` and on a clip's page. |
| `video-cap-message` | The message shown while a step on this page would pass the cap; contains `cap` |
| `video-setup` | Shown in place of the form while the module is not ready (V14) |
| `clip-idea` / `clip-idea-error` | The idea field and its inline error |
| `clip-shape-9x16` / `clip-shape-16x9` / `clip-shape-1x1` | The shape radios |
| `clip-preset-push-in` / `clip-preset-orbit` / `clip-preset-handheld` / `clip-preset-locked-off` | The camera-move radios |
| `still-cost` | What a still costs; has `data-usd` |
| `clip-submit` | Creates the clip and opens `/video/<id>` |
| `clip-library-item` | A clip in the library (multiple), newest first; a link to `/video/<id>`; has `data-clip-id` and `data-status` |
| `clip-view` | The opened clip; has `data-clip-id` and `data-status` |
| `clip-status` | The clip's state in words; has `aria-live="polite"` |
| `clip-still` | The still, an `<img>`; has `data-version` |
| `clip-regenerate` | "Try another still" |
| `clip-animate` | Animate; has `data-usd` and shows the amount |
| `clip-player` | The finished clip, a `<video>` with `controls` |
| `clip-download` | A link that downloads the MP4 |
| `clip-error` | Why a clip failed; has `data-step` |
| `clip-start-again` | Opens `/video` with the form refilled from this clip |
| `clip-delete` | Deletes the clip and returns to `/video` |
| `clip-image-prompt` / `clip-motion-prompt` | The two prompts |
| `clip-models` | The models that made the clip |
| `clip-costs` | What each step cost; has `data-total`, in dollars |
| `video-model` | A model in use (two); has `data-role` (`image` or `video`), `data-model-id` and `data-usd` |
| `video-model-change` | Inside a `video-model`: opens the list of models for that role |
| `video-model-option` | One model in the open list (multiple); has `data-model-id` and `data-usable` (`true` or `false`). An unusable one shows why and cannot be chosen. |
| `video-model-default` | Inside a `video-model`: sets the role back to its default. Present only while a choice is saved. |
| `video-model-error` | The message shown when a switch is refused |
| `clip-picture-input` | The file input for the reference picture |
| `clip-picture-preview` | The picture as it will be sent, an `<img>` |
| `clip-picture-remove` / `clip-picture-error` | Removes the picture; the message for a file that is not a picture |

Amounts are shown as dollars with two decimals, for example `$0.50`.

**Fixed strings.** The camera move's phrase starts the motion prompt, followed by one space and the rewritten motion:

| Preset | Phrase |
|---|---|
| `push-in` | `Slow push-in toward the subject.` |
| `orbit` | `Slow orbit around the subject.` |
| `handheld` | `Handheld camera follows the subject.` |
| `locked-off` | `Locked-off camera, only the subject moves.` |

### 7.4 Mock scripts

A trigger is a bracketed word anywhere in the idea. The idea is used exactly as typed, trigger included. The fixtures `still-a.png`, `still-b.png` and `clip.mp4` come from ClipGen; the two stills differ.

| Script | Applies to | Mock output |
|---|---|---|
| S37 prompts | Every clip | After 200 ms: image prompt `MOCK IMAGE PROMPT: <idea>` and motion `MOCK MOTION: <idea>`. Cost $0.001. |
| S38 flaky prompts | `[flaky-rewrite]` | The first reply for the clip is the text `not json`. The second is S37. Each costs $0.001. |
| S39 still | Every still | After 600 ms: `still-a.png` for an odd still version, `still-b.png` for an even one. Cost: the image model's price. |
| S40 slow still | `[slow-still]` | S39, after 5 s |
| S41 failed still | `[fail-still]` | After 600 ms the call fails with `mock: image failure`. No cost. |
| S42 video | Every video job | In progress for 2 s after it is submitted, then completed with `clip.mp4`. Cost: the video model's price per second, times the clip's seconds. |
| S43 slow video | `[slow-video]` | S42, in progress for 8 s |
| S44 failed video | `[fail-video]` | Every attempt fails 1 s after it is submitted, with `mock: provider failure`. No cost. |
| S45 flaky video | `[flaky-video]` | Attempt 1 as S44. Attempt 2 as S42. |
| S46 picture | A clip with a picture | S37 with `MOCK IMAGE PROMPT WITH PICTURE: <idea>`, and S39 with the two fixtures swapped |

### 7.5 Scenarios

"Make a clip" means `POST /api/video/clips` with the given idea and the defaults, and waiting for `still_ready`. "Animate" means `POST …/animate`, which must return 202 unless stated.

**Stage 19 — Module structure**

**E2E-67 @stage19 the module list (MOD1, MOD2, MOD3).** `GET /api/modules` returns 200. Ids are unique, every name is non-empty and every module is enabled. `chat` has no page and is not switchable. `evals` has the page `/evals` and is switchable. Across all modules, `tools` holds exactly `create_document`, `create_code`, `edit_document`, `create_diagram` and `update_diagram`, each once, and `artifactKinds` holds exactly `document`, `code` and `diagram`, each once. On `/`, the elements with `data-module-id` are exactly the modules that have a page, in list order, and each is a link to its module's page, which answers 200. `evals-link` has `data-module-id` `evals`, and clicking it opens `/evals`.

**E2E-68 @stage19 @modules-off switched-off modules (MOD6).** On a server started with `DISABLED_MODULES=evals,video`: `GET /api/modules` returns 200, `chat` is enabled, and `evals` is not; `video` is not enabled either, once it is in the list. On `/` there is no `evals-link` and no `video-link`. `/evals`, `/video`, `/api/evals/suite`, `/api/evals/runs` and `/api/video/status` each answer 404. Chat still works: send `say hello`, and the reply is S1's text.

**Stage 20 — Video engine**

**E2E-69 @stage20 idea to still (V3, V4).** `GET /api/video/status` returns `ready` true, no problems, the models `mock/image` and `mock/video`, the clip settings 5 and `720p`, and the estimates 0.04 and 0.5. `POST /api/video/clips` with `{ idea: "  a red fox in snow  " }` returns 201. Within 10 s the clip is `still_ready`, with `idea` `a red fox in snow`, `aspectRatio` `9:16`, `preset` `push-in`, `seconds` 5, `resolution` `720p`, `imageModel` `mock/image`, `videoModel` null, `hasPicture` false, `stillVersion` 1 and no attempts. `imagePrompt` is `MOCK IMAGE PROMPT: a red fox in snow`, and `motionPrompt` is `Slow push-in toward the subject. MOCK MOTION: a red fox in snow`. `stillUrl` answers 200 with content type `image/png` and a non-empty body. `videoUrl` is null and `…/video` answers 404. `cost` is `{ text: 0.001, image: 0.04, video: 0, total: 0.041 }`. A clip posted with `{ aspectRatio: "16:9", preset: "orbit" }` keeps both, and its motion prompt starts with `Slow orbit around the subject. `. Each of these bodies returns 400 with an `error`: an idea of 2 characters, an idea of 301 characters, no idea, `aspectRatio` `4:3`, and `preset` `zoom`. An unknown clip id answers 404.

**E2E-70 @stage20 another still (V5).** Make a clip and keep the bytes of its still. `POST …/regenerate` returns 202. Within 10 s the clip is `still_ready` again with `stillVersion` 2 and a different `stillUrl`, whose bytes differ from the first still. Both prompts are unchanged and `cost.image` is 0.08. A second regenerate gives `stillVersion` 3 and `cost.image` 0.12. Make a clip from `a tall ship [slow-still]` without waiting: while it is `still_pending`, regenerate, animate and delete each return 409 with `code` `state`.

**E2E-71 @stage20 animate (V7, V10).** Make a clip. After 3 s it is still `still_ready`, with no attempts and `submissions` 0. Animate. The clip is `video_pending` and `videoModel` is `mock/video`. A second animate returns 409. Within 30 s the clip is `video_ready` with one attempt, `completed`. `videoUrl` answers 200 with content type `video/mp4` and a non-empty body. With `Range: bytes=0-99` it answers 206 with 100 bytes. With `?download=1` its `content-disposition` starts with `attachment`. `cost` is `{ text: 0.001, image: 0.04, video: 0.5, total: 0.541 }` and `submissions` is 1. Regenerate and animate each return 409.

**E2E-72 @stage20 retry and failure (V3, V8, V15).**
- `a kite [flaky-video]`, animated: `video_ready`, with two attempts. The first is `failed` with an error containing `mock: provider failure`; the second is `completed`. `cost.video` is 0.5 and `submissions` is 2.
- `a kite [fail-video]`, animated: `failed`, with `failedStep` `video` and an error containing `mock: provider failure`. Both attempts are `failed`. `videoUrl` is null, `…/video` answers 404, the still still answers 200, and `cost.video` is 0. `DELETE` returns 204.
- `a kite [fail-still]`: `failed` within 10 s, with `failedStep` `still` and an error containing `mock: image failure`. `stillUrl` is null, there are no attempts, `cost.image` is 0 and `cost.text` is 0.001. Regenerate and animate each return 409.
- `a kite [flaky-rewrite]`: `still_ready` within 10 s, and its spend rows hold two of kind `text`.

**E2E-73 @stage20 restart (V9).** Make a clip from `a slow river [slow-video]` and animate it. Once its attempt is `in_progress`, `POST /api/test/video/restart` returns 200. Within 30 s the clip is `video_ready`. It has exactly one attempt, `completed`, and `submissions` is 1.

**E2E-74 @stage20 spend rows and the list (V11, V12).** In a chat, send `Write a document about coffee`. Make clips from `first clip` and then `second clip`, and animate the second to `video_ready`. `GET /api/video/clips` lists the two, `second clip` first, each with a `stillUrl`. The second clip's spend rows are, in order: `text` on the task model for 0.001, `image` on `mock/image` for 0.04 and `video` on `mock/video` for 0.5, all with source `reported`. Spent is 0.582. `DELETE` on the second clip returns 204: its id answers 404, its still and video URLs answer 404, its `files` are all false, the list holds one clip, and spent is still 0.582. The user's data is untouched: `GET /api/conversations` lists exactly one conversation, and its document is at version 1. After `POST /api/test/reset`, the list is empty and spent is 0.

**E2E-75 @stage20 the cap (V12).** Spent is 0 and the cap is above 1. Make clip A: spent is 0.041. `POST /api/test/video/spend` with `{ usd: 100, hoursAgo: 25 }`: spent is still 0.041. Add spend to bring spent to cap − 0.3. Animate A returns 429 with `code` `cap`; A is still `still_ready` with no attempts, and `submissions` is 0. Regenerate A returns 202, and once A is `still_ready` again spent is cap − 0.26. Add 0.25. Regenerate A returns 429 with `code` `cap`, and so does a new clip. `GET /api/video/clips` lists one clip.

**E2E-76 @stage20 two jobs at a time, and approved clips finish (V8, V12).** Make three clips from `river one [slow-video]`, `river two [slow-video]` and `river three [slow-video]`, and animate them in that order. Once the first two each have an attempt, the third is `video_pending` with none. Add spend equal to the cap. All three are `video_ready` within 60 s, each with `submissions` 1. A new clip returns 429.

**Stage 21 — Video page**

**E2E-77 @stage21 the page and the form (V1, V2, V6).** Click `video-link`: the URL ends in `/video`, and the link has `data-module-id` `video`. `clip-idea` is empty and has an accessible name. `clip-shape-9x16` and `clip-preset-push-in` are checked. With `clip-shape-9x16` focused, pressing the right arrow key checks `clip-shape-16x9`. `still-cost` has `data-usd` 0.04 and contains `$0.04`. `video-spend` has `data-spent` 0 and `data-cap` equal to the cap. There is no `clip-library-item`. Fill `clip-idea` with `ab` and click `clip-submit`: `clip-idea-error` is visible, the URL still ends in `/video`, and `GET /api/video/clips` is empty.

**E2E-78 @stage21 idea to clip (V5, V6, V7, V10, U18, U20).** On `/video`, fill `clip-idea` with `a red fox in snow`, check `clip-shape-16x9` and `clip-preset-orbit`, and click `clip-submit`. The URL becomes `/video/<id>`, and `clip-view` has that id. `clip-status` has `aria-live` `polite`. Within 10 s `clip-view` has `data-status` `still_ready`, and `clip-still` has `data-version` 1 and has loaded. There is no `clip-player`. `clip-animate` has `data-usd` 0.5 and contains `$0.50`. Click `clip-regenerate`: within 10 s `clip-still` has `data-version` 2. Click `clip-animate`: `clip-view` has `data-status` `video_pending`, and `clip-animate` and `clip-regenerate` are gone or disabled. Within 30 s the status is `video_ready`: `clip-player` is a `<video>` with `controls` whose `src` ends in `/api/video/clips/<id>/video`, and clicking `clip-download` downloads a file whose name ends in `.mp4` and whose bytes equal the clip's video. The API shows the clip with `aspectRatio` `16:9` and `preset` `orbit`.

**E2E-79 @stage21 the library, reloading, and leaving the page (V11, V13, U21).** On `/video`, submit `a slow river [slow-video]`, and click `clip-animate` once the still is ready. Click `new-chat`, wait 2 s, and click `video-link`: there is one `clip-library-item`, with that clip's id and `data-status` `video_pending` or `video_ready`. Click it: the URL is `/video/<id>`, and within 30 s `clip-view` has `data-status` `video_ready`. Reload: the status is `video_ready` and `clip-player` is visible. Make a second clip through the API and open `/video`: there are two items, the second clip first, with `data-status` `still_ready`.

**E2E-80 @stage21 failure and start again (V15).** On `/video`, submit `a kite [fail-video]` with `clip-shape-1x1` and `clip-preset-handheld`, and click `clip-animate` once the still is ready. Within 30 s `clip-view` has `data-status` `failed`, and `clip-error` has `data-step` `video` and contains `mock: provider failure`. There is no `clip-animate` and no `clip-player`. Click `clip-start-again`: the path is `/video`, `clip-idea` holds `a kite [fail-video]`, and `clip-shape-1x1` and `clip-preset-handheld` are checked. Submit `a kite [fail-still]`: within 10 s the status is `failed`, `clip-error` has `data-step` `still`, and there is no `clip-still` and no `clip-animate`.

**E2E-81 @stage21 the cap on the page (V12, U19).** Make clip A through the API, then add spend to bring spent to cap − 0.3. Open `/video/<A>`: `clip-animate` is disabled, `video-cap-message` is visible, and `clip-regenerate` is enabled. Open `/video` and fill `clip-idea` with `a red fox in snow`: `video-spend` has `data-spent` cap − 0.3, `clip-submit` is enabled and `video-cap-message` is hidden. Add 0.29 and reload: `clip-submit` is disabled and `video-cap-message` is visible. On `/video/<A>`, `clip-regenerate` is disabled.

**E2E-82 @stage21 details and delete (V11, V18).** Make a clip from `a paper boat on a pond` through the API and animate it to `video_ready`. On `/video/<id>`: `clip-image-prompt` contains `MOCK IMAGE PROMPT: a paper boat on a pond`, `clip-motion-prompt` contains `Slow push-in toward the subject. MOCK MOTION: a paper boat on a pond`, `clip-models` contains `mock/image` and `mock/video`, and `clip-costs` has `data-total` 0.541. Click `clip-delete`, and confirm if asked: the path is `/video`, there is no `clip-library-item`, the clip's id answers 404 and its `files` are all false. Make a clip from `a tall ship [slow-still]` without waiting and open its page: while `clip-view` has `data-status` `still_pending`, `clip-delete` is absent or disabled.

**Stage 22 — Video models and reference picture**

**E2E-83 @stage22 the models in use (V16, U22).** `GET /api/video/models` returns, for `image`, `current` `mock/image`, `saved` false, `usd` 0.04 and three options; and for `video`, `current` `mock/video`, `saved` false, `usd` 0.5 and three options. The options for `mock/image-square` and `mock/video-text` have the problems of §7.1; the other four have `problem` null. On `/video` there are two `video-model`s: one with `data-role` `image`, `data-model-id` `mock/image` and `data-usd` 0.04, and one with `data-role` `video`, `data-model-id` `mock/video` and `data-usd` 0.5. Neither has a `video-model-default`.

**E2E-84 @stage22 switching models (V16).** On `/video`, click the video row's `video-model-change`: three `video-model-option`s are listed. The one for `mock/video-text` has `data-usable` `false` and contains `first-frame`. Choose `mock/video-pro`: the video row has `data-model-id` `mock/video-pro` and `data-usd` 1, and a `video-model-default`. Reload: the row is unchanged. Through the API:
- `POST /api/video/models` with `{ role: "video", model: "mock/video-text" }` returns 400 with an error containing `first-frame`. So does `mock/missing`, with any error. `{ role: "image", model: "mock/image-square" }` returns 400 with an error containing `aspect ratio`. After all three, `current` is `mock/video-pro` for video and `mock/image` for image.
- `GET /api/video/status` has `estimates.clip` 1. A clip made and animated now ends with `videoModel` `mock/video-pro` and `cost.video` 1.
- A switch does not disturb a clip in progress: make a clip from `a slow river [slow-video]`, animate it, then post `{ role: "video", model: null }`. `current` is `mock/video` and `saved` is false. The clip ends `video_ready` with `videoModel` `mock/video-pro` and `cost.video` 1.
- Post `{ role: "image", model: "mock/image-pro" }`: `estimates.still` is 0.08, and a new clip has `imageModel` `mock/image-pro` and `cost.image` 0.08.
- After `POST /api/test/reset`, both roles are back to `mock/image` and `mock/video` with `saved` false.

**E2E-85 @stage22 reference picture (V17, U23).** Make clip N from `a toy robot on a beach` through the API, with no picture, and keep the bytes of its still. On `/video`, set `clip-picture-input` to a PNG of 2000 × 1000 pixels: `clip-picture-preview` is visible, and its image is 1536 × 768 pixels. Fill `clip-idea` with `a toy robot on a beach` and submit. Within 10 s the clip is `still_ready`: `hasPicture` is true, `imagePrompt` is `MOCK IMAGE PROMPT WITH PICTURE: a toy robot on a beach`, its still differs from N's, its `files.picture` is true, and its `pictureType` is `image/jpeg`, because the browser re-encoded the PNG. Regenerate it: its second still equals N's first. Animate it: it ends `video_ready`. Delete it: its `files` are all false. On `/video`, set `clip-picture-input` to a file named `notes.png` holding the text `not a picture`: `clip-picture-error` is visible and there is no `clip-picture-preview`. Set a real PNG and click `clip-picture-remove`: the preview is gone. Through the API, a multipart post with the 2000 × 1000 PNG as its `picture` returns 201, and that clip has `hasPicture` true and `pictureType` `image/png`. A multipart post whose `picture` is that text file returns 400, and so does one whose `picture` is 6 MB of zero bytes; neither creates a clip.

**Stage 23 — Chat and Diagrams split**

**E2E-86 @stage23 the Diagrams module (MOD8).** `GET /api/modules` lists `chat`, `diagrams`, `evals` and `video`. `diagrams` has no page, is not switchable, and has the tools `create_diagram` and `update_diagram` and the artifact kind `diagram`. `chat` has the tools `create_document`, `create_code` and `edit_document` and the artifact kinds `document` and `code`. On `/`, no element has `data-module-id` `diagrams`. Send `Draw a login flowchart`: `diagram-editor` is visible and version 1 of `Login Flow` is saved.

**Smoke — real providers**

**SMOKE-6 @smoke one real clip.** Skipped unless `RUN_VIDEO_SMOKE=1` is set as well as `RUN_SMOKE=1`, because it spends real money. `GET /api/video/status` has `ready` true. `POST /api/video/clips` with `{ idea: "a paper boat drifting on a pond at sunrise", aspectRatio: "16:9" }` returns 201. Within 90 s the clip is `still_ready` and its still is a non-empty image. Animate it. Within 22 minutes the clip is `video_ready`. Its video is non-empty and has `ftyp` at bytes 4 to 7. `cost.total` is above 0 and at most 0.70.

### 7.6 Covered by unit tests, not E2E

These cannot be shown through the browser or the mocks, so each needs a unit test before its stage is done:

- The boundary rule (MOD4): the test fails when code outside a page module's folder imports from inside it, other than its route files and the module list, and when one page module imports another. From stage 23 it covers Chat and Diagrams too (MOD8).
- `DISABLED_MODULES` naming `chat` or `diagrams` fails env validation with a message that names it. An id that this version has no module for is ignored.
- A switched-off module's startup work does not run, and its reset step is skipped.
- Two unreadable rewrite replies end the clip as `failed` at step `prompts`, and both calls are recorded as spend (V3).
- A still that takes longer than 60 seconds ends the clip as `failed` at step `still`. Its late result is discarded, and its cost is still recorded (V4).
- The video policy as a function of a clip's attempts: start, poll, expire at 10 minutes, retry once, give up; and an attempt left `starting` with no job id after a restart is failed and retried (V8, V9).
- Two animate requests at the same moment start one job (V9).
- The cost of a call: the reported cost; the list price marked `estimated` when none is reported; nothing when there is no price either. The 24-hour window and the cap arithmetic (V12).
- Outside mock mode, a missing or unsuitable image or video model makes `ready` false with a reason, and `POST /api/video/clips` answers 503 (V14).
- The real adapters: the request bodies and the reading of the replies for stills, video submit, video poll and video download, and the model checks (shapes, reference image, first-frame image, seconds, resolution), against OpenRouter's documented shapes.
- A picture's type is decided from its bytes; no file name comes from user input (V17).
- `Range` header parsing for the video route.

V19 and V20 are P2 and have no scenario.

## 8. Addendum E — v1.5 stages 24–25 (OpenRouter usage)

Same rules as above. The terms app key, management key, balance and activity are defined in PRD Addendum E. Below, **today** is the current UTC date, and **day N** is the UTC date N days before today, so day 1 is yesterday. Dollar amounts are compared to within a tenth of a cent.

### 8.1 Harness

**Pinned settings.** When Playwright starts the dev server itself, it also sets `LOW_BALANCE_USD=2`. A server started by hand for the suite (`BASE_URL`) must use the same value.

**Mock account.** With `MOCK_LLM=1`, the account is a scripted fake (§8.4) and nothing is fetched from OpenRouter. Whether there is a management key is part of the script, whatever `OPENROUTER_MANAGER_KEY` holds. The default script has one.

**Reset.** `POST /api/test/reset` also empties the Usage cache, sets the call counters to zero and returns the mock account to its default script.

**Switched-off run.** `MODULES_OFF=1` now starts the server with `DISABLED_MODULES=evals,video,usage`. E2E-68 is unchanged and runs beside E2E-91.

**Test-only routes.** Like the reset, these answer 404 unless `MOCK_LLM=1`.

| Endpoint | Behaviour |
|---|---|
| `POST /api/test/usage/account` | Body `{ script }`, one of the script names of §8.4. Picks the mock account's script and empties the Usage cache, so the next read shows it. The call counters are kept. Returns 200; 400 with `{ error }` for an unknown name. |
| `GET /api/test/usage/calls` | `{ key, credits, activity }`: how many calls the mock account has received for each of OpenRouter's three endpoints since the last reset. A call counts whether it succeeds or fails. |

**Stage 24 has no page.** Its specs use the API only. In the MCP walkthrough, make the same calls with `fetch` from a page of the app. Until stage 25 the module has no sidebar entry, and its `page` in `GET /api/modules` is null.

### 8.2 API

| Endpoint | Behaviour |
|---|---|
| `GET /api/usage` | `{ key, balance, activity }`, always with 200. Each is a section: `{ status: "ok", readAt, data }`, `{ status: "setup" }` when it needs a management key and there is none, or `{ status: "error", readAt, code, message }`. `readAt` is when the section's numbers were read from OpenRouter, as an ISO time. An answer is kept for 60 seconds, errors included, so a second request within that time calls nothing and returns the same `readAt`. |
| `POST /api/usage/refresh` | Reads every section from OpenRouter again, whatever is kept, and returns the same body as the GET. |

The `data` of each section:

| Section | `data` |
|---|---|
| `key` | `{ label, spend: { today, week, month, total }, limit, freeRequests, expiresAt }`. `label` is the masked label OpenRouter returns. `limit` is `{ usd, remaining, reset }`, or null for a key with no limit; `reset` is `daily`, `weekly`, `monthly` or null. `freeRequests` is `{ used, limit }` for today, or null when OpenRouter does not report it. `expiresAt` is an ISO time or null. The `key` section is never `setup`. |
| `balance` | `{ bought, used, remaining, level, lowLine, runwayDays }`. `remaining` is `bought` − `used`. `lowLine` is `LOW_BALANCE_USD`. `level` is `empty` when `remaining` is zero or below, `low` when it is below `lowLine`, otherwise `ok`. `runwayDays` is `remaining` divided by the average daily spend of days 1 to 7, rounded down; it is null when that spend is zero, when `remaining` is zero or below, or when the activity could not be read. |
| `activity` | `{ from, to, days, models, total }`. `from` is day 30 and `to` is day 1, as `YYYY-MM-DD`. `days` has 30 entries, oldest first: `[{ date, usd }]`; a day with no spend has `usd` 0. `models` adds up the rows of each model across days and providers, highest cost first: `[{ model, usd, requests, promptTokens, completionTokens }]`. `total` has the same four sums over all models. |

An error's `code` is `key_rejected` (OpenRouter answered 401), `no_permission` (403), `rate_limited` (429), `unreachable` (no answer within 10 s) or `provider_error` (anything else). Its `message` is one or two plain sentences.

Every `/api/usage/*` and `/api/test/usage/*` route answers 404 while the module is switched off.

### 8.3 Selectors

| testid | Element |
|---|---|
| `usage-link` | Sidebar link to `/usage` (from stage 25) |
| `usage-refresh` | Reads every section again. Disabled while it is reading. |
| `usage-balance` | The balance section; has `data-status` (`ok` or `error`) and, when `ok`, `data-usd`. Absent when there is no management key. |
| `usage-balance-bought` / `usage-balance-used` | Credits bought and credits used; each has `data-usd` |
| `usage-runway` | How long the balance lasts; has `data-days`. Absent when `runwayDays` is null. |
| `usage-low-balance` | The low-balance warning; has `data-level` (`low` or `empty`). Absent at level `ok`. |
| `usage-setup` | The note shown in place of the balance and the 30 days when there is no management key |
| `usage-key` | The app key's section; has `data-status` (`ok` or `error`) |
| `usage-key-label` | The key's masked label |
| `usage-spend-today` / `usage-spend-week` / `usage-spend-month` / `usage-spend-total` | The key's spend; each has `data-usd` |
| `usage-key-limit` | The key's limit; has `data-usd` and `data-remaining`, or contains `No limit` |
| `usage-free-requests` | Free-model requests today; has `data-used` and `data-limit`. Absent when not reported. |
| `usage-key-expiry` | When the key expires. Absent for a key with no expiry. |
| `usage-activity` | The 30-day section; has `data-status` (`ok` or `error`). Absent when there is no management key. |
| `usage-day` | One day's bar (30), oldest first; has `data-date` and `data-usd` |
| `usage-model-row` | One model's row in the table (multiple), highest cost first; has `data-model`, `data-usd` and `data-requests` |
| `usage-activity-total` | The table's total; has `data-usd` |
| `usage-activity-empty` | Shown in place of the table when no model has any spend |
| `usage-error` | Inside a section whose read failed; has `data-code` |
| `usage-read-at` | Inside each section that was read; has `data-time`, the section's `readAt` |

Amounts of $1 or more are shown with two decimals, for example `$12.34`. Smaller amounts are shown with three, for example `$0.420`. A negative amount starts with a minus sign, for example `-$0.250`. Counts of requests and tokens use thousands separators, for example `70,000`.

### 8.4 Mock scripts

The script is picked with `POST /api/test/usage/account`. Every script is S47 with the changes listed.

| Script | Name | Mock account |
|---|---|---|
| S47 | `default` | **Key:** label `sk-or-v1-moc...key`; spend 0.42 today, 3.10 this week, 9.87 this month and 41.50 in all; no limit; free requests 12 of 1000; no expiry. **Credits:** 50.00 bought and 37.66 used. **Activity:** the rows below. |
| S48 | `no-management-key` | There is no management key. The credits and the activity are never called. |
| S49 | `low-balance` | 48.50 used, so the balance is 1.50 |
| S50 | `negative-balance` | 50.25 used, so the balance is −0.25 |
| S51 | `key-limit` | The key has a limit of 20.00 with 10.13 left, resetting `monthly`, and expires at `2027-06-30T00:00:00.000Z` |
| S52 | `management-forbidden` | The credits and the activity answer 403 |
| S53 | `key-rejected` | The key's call answers 401 |
| S54 | `rate-limited` | The activity answers 429 |
| S55 | `unreachable` | Every call fails without an answer |
| S56 | `quiet` | The activity has no rows |

**The activity rows of S47.** Token counts are prompt and completion.

| Days | Model | Provider | Cost | Requests | Tokens |
|---|---|---|---|---|---|
| 1 to 7, each day | `mock/alpha` | Mock One | 0.30 | 10 | 10,000 and 2,000 |
| 2 and 5, each day | `mock/video` | Mock One | 0.70 | 1 | none |
| 10 | `mock/beta` | Mock One | 0.15 | 3 | 3,000 and 600 |
| 10 | `mock/beta` | Mock Two | 0.10 | 2 | 2,000 and 400 |
| 20 | `mock/beta` | Mock One | 0.25 | 5 | 5,000 and 1,000 |

So the 30 days total 4.00 over 82 requests, with 80,000 prompt tokens and 16,000 completion tokens. Days 1 to 7 total 3.50, which is 0.50 a day, so the default balance of 12.34 lasts 24 days and the low balance of 1.50 lasts 3.

### 8.5 Scenarios

"Pick" means `POST /api/test/usage/account` with that script name, which must return 200. "The calls" are the three counters of `GET /api/test/usage/calls`.

**Stage 24 — Usage engine**

**E2E-87 @stage24 the key's numbers (T2, T5).** `GET /api/modules` lists `usage`, switchable, with no tools and no artifact kinds. `GET /api/usage` returns 200. `key.status` is `ok` with a `readAt`. Its label is `sk-or-v1-moc...key`, its spend is 0.42 today, 3.1 this week, 9.87 this month and 41.5 in all, `limit` is null, `freeRequests` is 12 of 1000 and `expiresAt` is null. Pick `no-management-key`: `balance.status` and `activity.status` are `setup`, and the key's numbers are the same. Pick `key-limit`: `limit` is `{ usd: 20, remaining: 10.13, reset: "monthly" }` and `expiresAt` is `2027-06-30T00:00:00.000Z`. Posting the script `nonsense` returns 400.

**E2E-88 @stage24 the balance and the 30 days (T3, T4, T9, T10).**
- `balance.status` is `ok`: `bought` 50, `used` 37.66, `remaining` 12.34, `level` `ok`, `lowLine` 2 and `runwayDays` 24.
- `activity.status` is `ok`: `from` is day 30 and `to` is day 1. `days` has 30 entries with consecutive dates, the first day 30 and the last day 1. Day 1 has 0.3, days 2 and 5 have 1, days 10 and 20 have 0.25, and day 30 has 0. The 30 add up to 4.
- `models` is `mock/alpha` (2.1, 70 requests, 70000 and 14000 tokens), then `mock/video` (1.4, 2 requests, no tokens), then `mock/beta` (0.5, 10 requests, 10000 and 2000 tokens). `total` is 4, 82 requests, 80000 and 16000 tokens.
- Pick `low-balance`: `remaining` 1.5, `level` `low`, `runwayDays` 3.
- Pick `negative-balance`: `remaining` −0.25, `level` `empty`, `runwayDays` null.
- Pick `quiet`: `activity.status` is `ok` with 30 days of 0, no models and a total of 0. `remaining` is 12.34 and `runwayDays` is null.

**E2E-89 @stage24 each section fails on its own (T7).**
- Pick `management-forbidden`: `GET /api/usage` returns 200. `balance` and `activity` are `error` with code `no_permission`, each with a `readAt` and a non-empty `message`. `key.status` is `ok`.
- Pick `key-rejected`: `key` is `error` with code `key_rejected`. `balance.remaining` is 12.34 and `activity.status` is `ok`.
- Pick `rate-limited`: `activity` is `error` with code `rate_limited`. `balance.status` is `ok` with `runwayDays` null. `key.status` is `ok`.
- Pick `unreachable`: all three are `error` with code `unreachable`.
- No `message` above contains `sk-or-`.

**E2E-90 @stage24 the cache and refresh (T8).** The calls are all 0. `GET /api/usage`: the calls are all 1. A second `GET /api/usage`: the calls are still 1, and the three `readAt` are unchanged. `POST /api/usage/refresh` returns 200 with the three sections: the calls are all 2, and each `readAt` is later than before. Pick `no-management-key` and `GET /api/usage`: the calls are 3 for the key and 2 for the other two. Pick `unreachable` and `GET /api/usage` twice: both answers are the same, and the calls grew by one each, not two. After `POST /api/test/reset` the calls are all 0 and `balance.remaining` is 12.34.

**E2E-91 @stage24 @modules-off Usage switched off (T1).** On a server started with `DISABLED_MODULES=evals,video,usage`: `usage` is in `GET /api/modules` and is not enabled. On `/` there is no `usage-link`. `GET /usage`, `GET /api/usage`, `POST /api/usage/refresh`, `GET /api/test/usage/calls` and `POST /api/test/usage/account` each answer 404. `POST /api/test/reset` returns 200.

**Stage 25 — Usage page**

**E2E-92 @stage25 the page (T1, T2, T3, T10, U24, U25).** `usage` has the page `/usage` in `GET /api/modules`. On `/`, click `usage-link`: the URL ends in `/usage`, and the link has `data-module-id` `usage`. The page has one `h1`.
- `usage-balance` has `data-status` `ok` and `data-usd` 12.34, and contains `$12.34`. `usage-balance-bought` has `data-usd` 50 and `usage-balance-used` has 37.66. `usage-runway` has `data-days` 24 and contains `24 days`. There is no `usage-low-balance` and no `usage-setup`.
- `usage-key` has `data-status` `ok`, and `usage-key-label` contains `sk-or-v1-moc...key`. `usage-spend-today` has `data-usd` 0.42 and contains `$0.420`. `usage-spend-week` has 3.1 and contains `$3.10`. `usage-spend-month` has 9.87 and `usage-spend-total` has 41.5. `usage-key-limit` contains `No limit`. `usage-free-requests` has `data-used` 12 and `data-limit` 1000. There is no `usage-key-expiry`.
- There are three `usage-read-at`, each with a `data-time` within the last two minutes.

**E2E-93 @stage25 the 30 days (T4, U26).** On `/usage`, `usage-activity` has `data-status` `ok`. There are 30 `usage-day`: the first has `data-date` day 30, the last has day 1 and `data-usd` 0.3, and the one for day 2 has `data-usd` 1. There are three `usage-model-row`, in order: `mock/alpha` with `data-usd` 2.1 and `data-requests` 70, containing `70,000` and `14,000`; `mock/video` with 1.4 and 2; `mock/beta` with 0.5 and 10. `usage-activity-total` has `data-usd` 4 and contains `$4.00`. Pick `quiet` and click `usage-refresh`: `usage-activity-empty` is visible, and there is no `usage-model-row` and no `usage-runway`. `usage-balance` still has `data-usd` 12.34.

**E2E-94 @stage25 without a management key (T5, U28).** Pick `no-management-key` and open `/usage`: `usage-setup` is visible and contains `OPENROUTER_MANAGER_KEY` and `openrouter.ai/settings/management-keys`. There is no `usage-balance`, no `usage-activity` and no `usage-low-balance`. `usage-spend-today` has `data-usd` 0.42. Pick `default` and click `usage-refresh`: `usage-setup` is gone, and `usage-balance` has `data-usd` 12.34.

**E2E-95 @stage25 a low balance, and the key's limit (T2, T9, U27).** Pick `low-balance` and open `/usage`: `usage-low-balance` is visible with `data-level` `low`, `usage-balance` has `data-usd` 1.5, and `usage-runway` has `data-days` 3. Pick `negative-balance` and click `usage-refresh`: `usage-low-balance` has `data-level` `empty`, `usage-balance` has `data-usd` −0.25 and contains `-$0.250`, and there is no `usage-runway`. Pick `key-limit` and click `usage-refresh`: there is no `usage-low-balance`. `usage-key-limit` has `data-usd` 20 and `data-remaining` 10.13 and contains `monthly`. `usage-key-expiry` contains `2027`.

**E2E-96 @stage25 errors and Refresh (T7, T8).** Pick `management-forbidden` and note the calls. Open `/usage`: each of the calls is one higher. `usage-balance` has `data-status` `error`, with a `usage-error` whose `data-code` is `no_permission`; so has `usage-activity`. `usage-spend-today` has `data-usd` 0.42. Reload: the calls are unchanged. Pick `unreachable` and click `usage-refresh`: each of the three sections has a `usage-error` with `data-code` `unreachable`, the calls are one higher again, and `usage-refresh` is enabled. Keep the `data-time` of the key's `usage-read-at`. Pick `default` and click `usage-refresh`: there is no `usage-error`, `usage-balance` has `data-usd` 12.34, and the key's `usage-read-at` has a later `data-time`.

**Smoke — real account**

**SMOKE-7 @smoke the real key's usage (T2, T3, T6).** It only reads, so it costs nothing and runs with `RUN_SMOKE=1` alone. `GET /api/usage` returns 200. `key.status` is `ok`: the label is not empty, and the four spend amounts are numbers of 0 or more. When the test's environment has `OPENROUTER_MANAGER_KEY`: `balance.status` is `ok`, with `remaining` equal to `bought` − `used`; and `activity.status` is `ok` with 30 days. When it has none, both are `setup`. The response text contains neither key.

### 8.6 Covered by unit tests, not E2E

These cannot be shown through the browser or the mock account, so each needs a unit test before its stage is done:

- The real account client sends three GET requests and nothing else: the key's call with the app key, the credits and the activity with the management key, each as a bearer token (T6).
- It reads OpenRouter's documented answers. A field it does not know is ignored, and a missing optional field becomes null, not zero.
- Each failure becomes its code: 401, 403, 429, another status, an unreadable body, a network error, and no answer within 10 seconds. No message, whatever OpenRouter's body says, contains either key (T6, T7).
- The sums of the activity: by day with empty days filled in, by model across days and providers, the order by cost, and the totals (T4).
- `level` at the edges: exactly zero is `empty`, and exactly `LOW_BALANCE_USD` is `ok`. `runwayDays` for zero spend, a zero or negative balance, and activity that could not be read (T9, T10).
- The cache: an answer is reused for 60 seconds and read again after that; an error is kept as well; two requests at the same moment make one call for each endpoint; a refresh always calls (T8).
- With `MOCK_LLM=1`, `fetch` is never called.
- `OPENROUTER_MANAGER_KEY` and `LOW_BALANCE_USD` are optional. A negative or non-numeric `LOW_BALANCE_USD` fails env validation with a message that names it.
- The boundary rule and the off switch of §7.6 cover the Usage module: its route files go through its gate, and it imports no other module.

## 9. Addendum F — v1.6 stages 26–29 (Workflow tracker)

Same rules as above. The terms tracked project, feature, convention, gate, event, reporter, reported, verified, evidence, miss and token are defined in PRD Addendum F. Below, **the origin** is the address the suite reaches the app at, such as `http://127.0.0.1:3000`.

The five states are written `not_started`, `reported`, `waiting`, `failed` and `verified`. The eight stages are numbered 1 to 8 and named `Specify`, `Prepare`, `Define done`, `Build`, `Verify`, `Review`, `Close loop` and `Maintain`.

### 9.1 Harness

**Runs.** The whole suite is three runs, and a container needs the same three against it.

| Run | Command | What it covers |
|---|---|---|
| Mock | `pnpm test:e2e` | Every scenario except those tagged `@smoke` or `@modules-off` |
| Switched off | `MODULES_OFF=1 pnpm test:e2e` | E2E-68, E2E-91 and E2E-100, on a server of its own |
| Smoke | `RUN_SMOKE=1 pnpm test:e2e --grep @smoke` | The real services. SMOKE-8 only reads, so it runs here; SMOKE-6 still needs `RUN_VIDEO_SMOKE=1`. |

**Pinned settings.** When Playwright starts the dev server itself, it also sets `UPKEEP_MAX_AGE_DAYS=8`. A server started by hand for the suite (`BASE_URL`) must use the same value.

**Fake GitHub.** With `MOCK_LLM=1`, GitHub is a scripted fake (§9.4) and nothing is fetched. Whether there is a token is part of the script, whatever `GITHUB_TOKEN` holds. The default script has one.

**Reset.** `POST /api/test/reset` also deletes every tracked project with its features, events and misses, empties what is kept of GitHub's answers, sets the call counters to zero and returns the fake GitHub to its default script. It deletes rows of the Workflow module's four tables only.

**Switched-off run.** `MODULES_OFF=1` now starts the server with `DISABLED_MODULES=evals,video,usage,workflow`. E2E-68 and E2E-91 are unchanged and run beside E2E-100.

**Test-only routes.** Like the reset, these answer 404 unless `MOCK_LLM=1`. They exist from stage 27.

| Endpoint | Behaviour |
|---|---|
| `POST /api/test/workflow/github` | Body `{ script }`, one of the script names of §9.4. Picks the fake GitHub's script and empties what is kept, so the next read shows it. The call counters are kept. Returns 200; 400 with `{ error }` for an unknown name. |
| `GET /api/test/workflow/calls` | `{ total, repo, file, commits, compare, pulls, pull, checks, reviews, runs }`: how many calls the fake GitHub has received since the last reset, in all and for each kind of call. A call counts whether it succeeds or fails. |

**Stages 26 and 27 have no page.** Their specs use the API only. In the MCP walkthrough, make the same calls with `fetch` from a page of the app. Until stage 28 the module has no sidebar entry, and its `page` in `GET /api/modules` is null.

**Stage 26 has no GitHub.** Its scenarios track the repository `mock/elsewhere`, which the fake GitHub of stage 27 does not have. From stage 27 a read of it fails with `not_found`, so the states those scenarios assert stay what the events and the misses make them, at stage 26 and at every later stage.

**Polling.** The page asks `GET …/live` every 3 seconds while it is visible.

### 9.2 API

A body is JSON. A refused body answers 400 with `{ error }`, one sentence. An unknown id answers 404.

| Endpoint | Behaviour |
|---|---|
| `GET /api/workflow/projects` | Every tracked project, oldest first: `[{ id, key, name, repo, instructionFile, ciWorkflow, upkeepWorkflow, lessonsFile }]` |
| `POST /api/workflow/projects` | Body `{ name, repo, key?, instructionFile?, ciWorkflow?, upkeepWorkflow?, lessonsFile? }`. `repo` is `owner/name`. `key` is lower-case letters, digits, dots and hyphens, starting with a letter or a digit, at most 64 characters; left out, it is made from the repository's name. `instructionFile` defaults to `CLAUDE.md` and `ciWorkflow` to `.github/workflows/ci.yml`; the other two default to null. Returns 201 with the project; 409 with `{ error, code: "exists" }` when the key is taken. |
| `PATCH /api/workflow/projects/:id` | Any of `name`, `repo` and the four files. Returns 200 with the project. |
| `DELETE /api/workflow/projects/:id` | 204. Its features, events and misses go with it. |
| `POST /api/workflow/projects/:id/features` | Body `{ key, title?, specPath?, specMarker?, testPaths?, codePaths?, branch? }`. For key `K` the defaults are title `K`, `specPath` `specs/K.md`, `specMarker` null, `testPaths` `["tests/K"]`, `codePaths` `["src/K"]` and `branch` `K`. `testPaths` and `codePaths` hold one to five paths. Returns 201 with the feature, `id` included; 409 with `code: "exists"` when the project has the key. |
| `PATCH /api/workflow/features/:id` | Any field of the feature but its key. Returns 200 with the feature. |
| `DELETE /api/workflow/features/:id` | 204. Its misses go with it. Its events stay. |
| `POST /api/workflow/events` | The ingest endpoint. Body `{ project, tool, branch?, path?, stage?, at? }` and no other field. `project` is a project's key. `tool` is 1 to 100 characters. `branch` is a string or null. `path` is a path inside the repository or null. `stage` is 1 to 8 or null. `at` is an ISO time; left out, it is the time of arrival. Returns 202 with `{ ok: true }`; 400 for a refused body; 404 for an unknown project; 413 for a body over 4,096 bytes. |
| `GET /api/workflow/projects/:id/events` | The project's events, newest first, 50 by default and at most 200 with `?limit=`: `[{ id, tool, path, branch, stage, feature, at }]`. `stage` is the event's stage as §9.2 "Events" works it out, or null. `feature` is the key of the feature it belongs to, or null. |
| `GET /api/workflow/projects/:id/board` | The board (below). GitHub's facts are the kept ones when they are under 60 seconds old, and are read otherwise. |
| `POST /api/workflow/projects/:id/refresh` | Reads GitHub's facts again, whatever is kept, and returns the board. |
| `GET /api/workflow/projects/:id/live` | The board, from whatever is kept of GitHub's facts, however old. It never calls GitHub. With nothing kept, `github.status` is `unread`. |
| `POST /api/workflow/features/:id/misses` | Body `{ what, stage, fix, pr? }`. `what` is 1 to 500 characters after trimming. `stage` is 1 to 8. `fix` is `test` or `rule`. `pr` is a whole number above 0, or null. Returns 201 with `{ id, what, stage, fix, pr }`. |
| `PATCH /api/workflow/misses/:id` | Body `{ pr }`, a number or null. Returns 200 with the miss. |
| `DELETE /api/workflow/misses/:id` | 204 |

No route changes or removes an event: any other method on `/api/workflow/events` or on `…/projects/:id/events` answers 405.

A path, wherever one is given, is relative, uses forward slashes, has no `..` or empty part, no drive letter, and is at most 300 characters. Anything else is refused with 400.

Adding, changing or removing a project's feature or miss, and changing the project, empties what is kept of GitHub's facts for that project. An event does not.

Every `/api/workflow/*` and `/api/test/workflow/*` route answers 404 while the module is switched off.

**The board.**

```
{
  project:  { id, key, name, repo, defaultBranch, instructionFile, ciWorkflow, upkeepWorkflow, lessonsFile },
  github:   { status: "ok", readAt } | { status: "setup" } | { status: "unread" }
          | { status: "error", readAt, code, message },
  live:     { active, last, recent },
  features: [{ id, key, title, branch, specPath, specMarker, testPaths, codePaths,
               currentStage, merged, pr, attention: { failed, waiting }, stages, misses }],
  metrics:  { misses, closed, rules, tests, byStage, mostMissed }
}
```

- `project.defaultBranch` is null until GitHub's facts have been read.
- `github.status` is `setup` when there is no token. `readAt` is when the facts were read, as an ISO time. A failed read's `code` is `token_rejected` (GitHub answered 401), `not_found` (it has no such repository that the token can read), `rate_limited`, `unreachable` (no answer within 10 s) or `provider_error` (anything else). Its `message` is one or two plain sentences.
- `live.last` is the newest event or null, and `live.recent` the ten newest, newest first. An event here is `{ id, tool, path, branch, stage, stageName, feature, at }`, where `feature` is `{ key, title }` or null. `live.active` is true while the newest event arrived under 120 seconds ago.
- `features` are in the order they were added. `stages` has eight entries in order: `{ stage, name, state, reported, detail, evidence }`. `reported` is true when an event of the feature reports the stage, whatever `state` is. `detail` is one sentence. `evidence` is `{ label, url }` or null.
- `currentStage` is the column of PRD Addendum F, "The column a card is in". `merged` is true when the feature's pull request is merged. `pr` is `{ number, state, url }` with `state` `open`, `merged` or `closed`, or null. `attention` counts the feature's stages that are `failed` and `waiting`.
- A feature's `misses` are oldest first: `{ id, what, stage, fix, pr, state, url }`. `url` is the pull request's page, or null without a `pr`. `state` is `closed` when GitHub shows the pull request merged, `open` when the miss has no pull request or GitHub shows it unmerged or missing, and `unknown` when the miss names a pull request and GitHub's facts are missing.
- `metrics.misses` counts the project's misses. `closed`, `rules` and `tests` count the misses whose pull request is merged: all of them, those with fix `rule`, and those with fix `test`. All three are null while GitHub's facts are missing. `byStage` has eight entries, `{ stage, name, misses }`. `mostMissed` is the stage with the most misses, the earliest of them on a tie, or null when there are none.

**Events.** An event belongs to the feature of its project whose `branch` equals the event's. Its stage is the one it was sent with, or else, from its path: 1 when the path is the feature's `specPath`; 2 when it is the project's `instructionFile` or `ciWorkflow`; 3 when it is at or under one of the feature's `testPaths`; 4 when it is at or under one of its `codePaths`; 7 when it is the project's `lessonsFile`; otherwise none. The rules are tried in that order. Rules 2 and 7 need no feature.

**Evidence links**, with `R` for `https://github.com/<repo>` and `main` for the default branch:

| Stage | `evidence.url` |
|---|---|
| 1 | `R/blob/main/<specPath>` |
| 2 | `R/blob/main/<instructionFile>` |
| 3 | `R/commit/<sha>` of the test paths' first commit |
| 4 | The pull request's page when there is one, otherwise `R/commits/<branch>` |
| 5 | `R/commit/<sha>/checks` for the latest commit |
| 6 | The pull request's page |
| 7 | `R/blob/main/<lessonsFile>`, when the project names one |
| 8 | The run's page |

A stage has no evidence while GitHub's facts are missing, or while there is nothing on GitHub to point at.

### 9.3 Selectors

| testid | Element |
|---|---|
| `workflow-link` | Sidebar link to `/workflow` (from stage 28) |
| `workflow-empty` | Shown in place of the board while there is no tracked project |
| `project-picker` | A `<select>` of the tracked projects; each option's value is a project's key. Choosing one opens `/workflow?project=<key>`. |
| `workflow-refresh` | Reads GitHub's facts again. Disabled while it is reading. |
| `github-status` | GitHub's state for the project; has `data-status` (`ok`, `setup`, `unread` or `error`) |
| `github-read-at` | Inside `github-status` when the facts were read; has `data-time`, the board's `readAt` |
| `github-setup` | The note shown while there is no token |
| `github-error` | Shown when the read failed; has `data-code` |
| `live-strip` | The strip; has `data-active` (`true` or `false`). With no event it contains `No activity yet`. |
| `live-last` | The latest event; has `data-tool` and `data-stage` (empty for an event with no stage). It contains the path, the stage's name and the feature's title, where the event has them. |
| `live-recent-toggle` | Opens and closes the list of the ten latest events |
| `live-event` | One event in the open list (multiple), newest first; has `data-tool` and `data-stage` |
| `board` | The board |
| `board-column` | One stage's column (8), in order; has `data-stage` and `data-count`, and contains the stage's name |
| `feature-card` | A feature's card, inside the column of its `currentStage`; has `data-feature-key`, `data-stage`, `data-failed` and `data-waiting`. It can be focused, and opens with a click or the Enter key. |
| `gate` | One stage's mark on a card (8), in order; has `data-stage` and `data-state` |
| `feature-detail` | The opened card; has `data-feature-key` |
| `feature-pr` | Inside `feature-detail`: a link to the feature's pull request. Absent without one. |
| `stage-row` | One stage in `feature-detail` (8), in order; has `data-stage` and `data-state`, and contains the state in words and the stage's sentence |
| `stage-evidence` | Inside a `stage-row`: a link to the evidence, opening in a new tab. Absent when the stage has none. |
| `feature-delete` | Inside `feature-detail`: removes the feature (from stage 29) |
| `project-name` / `project-repo` / `project-submit` / `project-error` | The form that adds a project, and its inline error (from stage 29) |
| `feature-add` | Opens the form that adds a feature (from stage 29) |
| `feature-key` / `feature-title` / `feature-spec` / `feature-marker` / `feature-tests` / `feature-code` / `feature-branch` | The feature form's fields. Test paths and implementation paths are typed one to a line. |
| `feature-submit` / `feature-error` | Adds the feature; the form's inline error |
| `miss-what` / `miss-stage` / `miss-fix-test` / `miss-fix-rule` / `miss-pr` | The miss form inside `feature-detail`: a text field, a `<select>` whose values are 1 to 8, two radios, and a number field |
| `miss-submit` / `miss-error` | Logs the miss; the form's inline error |
| `miss-item` | One miss of the opened feature (multiple), oldest first; has `data-state` and `data-stage`. It links to the pull request when it has one. |
| `miss-delete` | Inside a `miss-item`: removes the miss |
| `metric-misses` / `metric-closed` / `metric-rules` / `metric-tests` | The four counts; each has `data-value`, a number, or `unknown` while GitHub's facts are missing |
| `metric-most-missed` | The stage that misses most; has `data-stage` and contains the stage's name. Absent while there is no miss. |
| `miss-bar` | One stage's bar in the chart (8), in order; has `data-stage` and `data-count` |
| `miss-table-row` | One stage's row in the table under the chart (8), in order; has `data-stage` and `data-count` |
| `metrics-empty` | Shown in place of the chart and the table while the project has no miss |
| `setup-open` | Opens the setup panel |
| `setup-panel` | The setup panel |
| `hooks-snippet` | The snippet for `.claude/settings.json`, as text |
| `hooks-copy` / `reporter-copy` | Copy the snippet and the reporter script to the clipboard |
| `reporter-script` | The reporter script, as text |
| `hooks-docs-date` | The date the hook format was read from Claude Code's docs |

**Fixed strings.** The states in words are `Not started`, `Reported`, `Waiting on you`, `Failed` and `Verified`. The reporter is saved in a tracked repository as `.claude/hooks/workflow-report.mjs`.

**The hooks snippet** is this JSON, with the origin and the project's key filled in:

```json
{
  "hooks": {
    "PostToolUse": [
      {
        "matcher": "Write|Edit|Bash|PowerShell",
        "hooks": [
          {
            "type": "command",
            "command": "node",
            "args": ["${CLAUDE_PROJECT_DIR}/.claude/hooks/workflow-report.mjs", "<origin>", "<key>"],
            "async": true
          }
        ]
      }
    ]
  }
}
```

### 9.4 Mock scripts

The script is picked with `POST /api/test/workflow/github`. Every script is S57 with the changes listed. A commit written `a1` has the sha `a1` followed by 38 zeros.

| Script | Name | Fake GitHub |
|---|---|---|
| S57 | `default` | There is a token. One repository, `mock/tracked`, as described below. Any other repository is not found. |
| S58 | `no-token` | There is no token. Nothing is ever called. |
| S59 | `token-rejected` | Every call answers 401 |
| S60 | `rate-limited` | Every call is refused for the rate limit |
| S61 | `unreachable` | Every call fails without an answer |
| S62 | `moved-on` | Pull request 2 has one approving review, and pull request 5 is merged |
| S63 | `checks-running` | On commit `b9`, the check `test` is still in progress |
| S64 | `upkeep-stale` | The upkeep job's last scheduled run was 20 days ago |

**The repository `mock/tracked` of S57.** Its default branch is `main`.

- **Files on `main`:** `CLAUDE.md`, `.github/workflows/ci.yml`, `.github/workflows/upkeep.yml`, `docs/LESSONS.md`, `specs/alpha.md`, `specs/beta.md`, and `docs/PRD.md`, whose text holds the line `## Addendum F`.
- **Upkeep:** the last scheduled run of `.github/workflows/upkeep.yml` succeeded 2 days ago. Its page is `https://github.com/mock/tracked/actions/runs/800`.

| | `alpha` | `beta` | `gamma` | `delta` |
|---|---|---|---|---|
| First commit under `tests/<key>` | `a1` | `b1` | `c2` | none |
| First commit under `src/<key>` | `a2` | `b2` | `c1` | none |
| Order of the two | `a1` is an ancestor of `a2` | `b1` is an ancestor of `b2` | `c1` is an ancestor of `c2`: the implementation came first | — |
| Branch `<key>` | deleted | 3 commits ahead of `main`; the latest is `b9`, "stage 4: beta build" | 2 commits ahead; the latest is `c9`, "wip" | not on GitHub |
| Pull request | 1, merged, head `a9` | 2, open, head `b9` | 3, open, head `c9` | none |
| Check runs of the head | `test` and `lint` succeeded | `test` and `lint` succeeded | `test` failed, `lint` succeeded | — |
| Reviews | one approves | none | one asks for changes | — |

A pull request's page is `https://github.com/mock/tracked/pull/<number>`. Three more pull requests exist for misses to name: 4 is merged, 5 is open, and 6 was closed without merging. Any other number is not on GitHub.

### 9.5 Scenarios

"Track" means: add the project `{ name: "Tracked", repo: "mock/tracked", upkeepWorkflow: ".github/workflows/upkeep.yml", lessonsFile: "docs/LESSONS.md" }`, whose key is then `tracked`, and add to it the features named, each with its key alone, in the order given. "Pick" means `POST /api/test/workflow/github` with that script name, which must return 200. "Post an event" means `POST /api/workflow/events` with the project's key and the fields given, which must return 202. "The calls" is `total` of `GET /api/test/workflow/calls`. "Stage N of a feature" is that entry of the feature's `stages` on the board.

**Stage 26 — Tracker engine**

**E2E-97 @stage26 projects and features (W2, W3).** `GET /api/modules` lists `workflow`, switchable and enabled, with no tools and no artifact kinds. `GET /api/workflow/projects` returns an empty list. Adding `{ name: "Elsewhere", repo: "mock/elsewhere" }` returns 201 with key `elsewhere`, `instructionFile` `CLAUDE.md`, `ciWorkflow` `.github/workflows/ci.yml`, and `upkeepWorkflow` and `lessonsFile` null. Each of these returns 400 with an `error`: no name, the repo `not a repo`, the repo `https://github.com/mock/elsewhere`, and the key `Has Spaces`. Adding the first body again returns 409 with `code` `exists`, and the list still holds one project.
- Adding the feature `{ key: "csv-export" }` returns 201 with title `csv-export`, `specPath` `specs/csv-export.md`, `specMarker` null, `testPaths` `["tests/csv-export"]`, `codePaths` `["src/csv-export"]` and `branch` `csv-export`.
- Adding `{ key: "v1.6-workflow", title: "Workflow tracker", specPath: "docs/PRD.md", specMarker: "## Addendum F", testPaths: ["e2e/stage26.spec.ts", "e2e/workflow-helpers.ts"], codePaths: ["src/modules/workflow", "src/app/api/workflow"], branch: "v1.6-workflow" }` returns 201 with every field as sent.
- Each of these returns 400: the key `Bad Key`, six `testPaths`, and a feature whose `specPath` is `/etc/passwd`, `../secrets.md` or `C:\specs\x.md`. The key `csv-export` again returns 409.
- The board has both features, in the order added. Each has eight stages with the names of this section in order, every `state` `not_started`, every `reported` false and every `evidence` null. `currentStage` is 1, `merged` is false, `pr` is null, `attention` is `{ failed: 0, waiting: 0 }` and `misses` is empty. `live` is `{ active: false, last: null, recent: [] }`.
- `PATCH` on the first feature with `{ title: "CSV export", branch: "feature/csv" }` returns 200, and the board shows both.
- `DELETE` on the second feature returns 204, and the board has one. `DELETE` on the project returns 204: the list is empty and the board answers 404. A board, a feature and a miss with an unknown id each answer 404.

**E2E-98 @stage26 events and reported stages (W4, W5, W6).** Add the project `{ name: "Elsewhere", repo: "mock/elsewhere", lessonsFile: "docs/LESSONS.md" }` and the feature `csv-export`.
- Post an event `{ tool: "Edit", branch: "main", path: "CLAUDE.md" }`: stage 2 of the feature is `not_started`, because the event is not on its branch, and the event is listed with `feature` null and `stage` 2.
- Post, on branch `csv-export`: `Write` on `specs/csv-export.md`. Stage 1 is `reported`, with `reported` true and `evidence` null, and `currentStage` is 1.
- Then `Edit` on `CLAUDE.md`: stage 2 is `reported`, and `currentStage` is 2.
- Then `Write` on `tests/csv-export/export.test.ts`: stage 3 is `reported`, and `currentStage` is 3.
- Then `Edit` on `src/csv-export/index.ts`: stage 4, and `currentStage` is 4.
- Then `{ tool: "Bash", branch: "csv-export", stage: 5 }` with no path: stage 5, and `currentStage` is 5.
- Then `Edit` on `README.md`: no stage changes. Then `Edit` on `docs/LESSONS.md`: stage 7 is `reported`, and `currentStage` is still 5. Stages 6 and 8 are `not_started`. No stage is `verified`.
- `live.active` is true. `live.last` has tool `Edit`, path `docs/LESSONS.md`, stage 7, `stageName` `Close loop` and `feature.key` `csv-export`. `live.recent` holds eight events, newest first.
- `GET …/events` lists the eight, newest first. The `README.md` event has `stage` null and `feature` `csv-export`. `?limit=3` returns three.
- An event sent with `at` `2026-01-02T03:04:05.000Z` is listed with that `at`.
- Late registration: post `Edit` on `src/later/a.ts` on branch `later`, then add the feature `later`. Its stage 4 is `reported` and its `currentStage` is 4.
- Each of these returns 400 and adds no event: no `tool`; `stage` 9; `at` `yesterday`; the paths `/abs/x.ts`, `a/../b.ts` and `C:\x.ts`; a body with the extra field `content: "secret"`; and a body with the extra field `tool_input: { file_path: "x", content: "secret" }`. `{ project: "nope", tool: "Edit" }` returns 404. A body of 5,000 bytes returns 413.
- `DELETE` and `PUT` on `/api/workflow/events`, and `DELETE` on `…/projects/<id>/events`, each return 405.

**E2E-99 @stage26 misses and metrics (W16, W17).** In a chat, send `Write a document about coffee`. Add the project `{ name: "Elsewhere", repo: "mock/elsewhere" }` and the features `one` and `two`.
- `metrics` is `misses` 0, `closed`, `rules` and `tests` null, `byStage` eight entries of 0 with the stage names, and `mostMissed` null.
- Log on `one`: `{ what: "  The export dropped the header row  ", stage: 5, fix: "test" }`. It returns 201 with `what` trimmed and `pr` null. Stage 7 of `one` is `waiting`, `attention.waiting` is 1, and `currentStage` is still 1. The miss is listed with `state` `open` and `url` null.
- `PATCH` the miss with `{ pr: 12 }`: 200. Stage 7 of `one` is `reported`. The miss has `state` `unknown` and `url` `https://github.com/mock/elsewhere/pull/12`.
- Log on `one` `{ what: "No rule against skipping the lint step", stage: 5, fix: "rule", pr: 13 }`, and on `two` `{ what: "A test was written after its code", stage: 3, fix: "rule" }`. `metrics.misses` is 3, `byStage` has 2 for stage 5 and 1 for stage 3, and `mostMissed` is 5. Stage 7 of `two` is `waiting`.
- Log one more on `two` for stage 3: stages 3 and 5 both have 2, and `mostMissed` is 3, the earlier.
- Each of these returns 400: `stage` 0, `fix` `other`, a `what` of spaces only, a `what` of 501 characters, and `pr` 0, −1 and 1.5. A miss for an unknown feature returns 404.
- `DELETE` the last miss returns 204, and `metrics.misses` is 3.
- The user's data is untouched: `GET /api/conversations` lists exactly one conversation, and its document is at version 1. After `POST /api/test/reset`, `GET /api/workflow/projects` is empty and the conversation is gone too.

**E2E-100 @stage26 @modules-off Workflow switched off (W1).** On a server started with `DISABLED_MODULES=evals,video,usage,workflow`: `workflow` is in `GET /api/modules` and is not enabled. On `/` there is no `workflow-link`. `GET /workflow`, `GET /api/workflow/projects`, `POST /api/workflow/projects`, `POST /api/workflow/events`, `GET /api/test/workflow/calls` and `POST /api/test/workflow/github` each answer 404. `POST /api/test/reset` returns 200.

**Stage 27 — GitHub facts**

**E2E-101 @stage27 verified stages and their evidence (W7, W8).** Track `alpha` and `beta`. The board's `github.status` is `ok` with a `readAt`, and `project.defaultBranch` is `main`.
- `alpha`: stages 1 to 6 and 8 are `verified`, and stage 7 is `not_started`. `merged` is true, `pr` is `{ number: 1, state: "merged", url: "https://github.com/mock/tracked/pull/1" }`, `currentStage` is 8 and `attention` is `{ failed: 0, waiting: 0 }`. Its evidence links are, for stages 1 to 6 and 8: `https://github.com/mock/tracked/blob/main/specs/alpha.md`; `…/blob/main/CLAUDE.md`; `…/commit/<a1>`; `…/pull/1`; `…/commit/<a9>/checks`; `…/pull/1`; and `https://github.com/mock/tracked/actions/runs/800`. The sentence of stage 8 contains `2 days ago`. Every stage has a non-empty `detail`.
- `beta`: stages 1 to 5 and 8 are `verified`, stage 6 is `waiting` and stage 7 is `not_started`. `merged` is false, `pr.number` is 2 with `state` `open`, `currentStage` is 6 and `attention` is `{ failed: 0, waiting: 1 }`. The sentence of stage 4 contains `3 commits` and `stage 4: beta build`. The evidence of stage 6 is `https://github.com/mock/tracked/pull/2`.
- An event cannot verify: post `{ tool: "Bash", branch: "beta", stage: 6 }`. Stage 6 of `beta` is still `waiting`, now with `reported` true.
- No stage of either feature has `reported` true except that one.

**E2E-102 @stage27 failed, waiting and missing gates (W7, W8).** Track `gamma` and `delta`.
- `gamma`: stage 1 is `not_started`, 2 is `verified`, 3 is `failed`, 4 is `verified`, 5 is `failed`, 6 is `failed`, 7 is `not_started`. `currentStage` is 6 and `attention` is `{ failed: 3, waiting: 0 }`. The sentence of stage 3 contains `implementation`, and the sentence of stage 5 contains `test`. Post `Write` on `specs/gamma.md` on branch `gamma`: stage 1 is `reported`.
- `delta`: stage 2 and stage 8 are `verified` and every other stage is `not_started`. `currentStage` is 1 and `pr` is null. Post `Edit` on `src/delta/a.ts` on branch `delta`: stage 4 is `reported` and `currentStage` is 4.
- A marker: add the feature `{ key: "marked", specPath: "docs/PRD.md", specMarker: "## Addendum Z" }`. Its stage 1 is `not_started` and its sentence contains `Addendum Z`. `PATCH` it with `{ specMarker: "## Addendum F" }`: stage 1 is `verified`.
- Misses on `gamma`: log one with `pr` 4. Stage 7 is `verified`, and the miss has `state` `closed`. Log one with `pr` 5: stage 7 is `waiting`, and that miss is `open`. Log one with `pr` 6: stage 7 is `failed`. Delete it and log one with `pr` 99: stage 7 is `failed`. Delete that one too: stage 7 is `waiting`. With the first of fix `rule` and the second of fix `test`, `metrics` is `misses` 2, `closed` 1, `rules` 1 and `tests` 0.
- A merged feature with an open miss: add the feature `alpha`, whose `currentStage` is 8. Log a miss on it with no `pr`: `currentStage` is 7. `PATCH` the miss with `{ pr: 4 }`: `currentStage` is 8, and stage 7 is `verified`.

**E2E-103 @stage27 the token, and reads that fail (W9, W10, W11).** Track `alpha` and `delta`, and post `Edit` on `src/delta/a.ts` on branch `delta`.
- Pick `no-token`. The board's `github` is `{ status: "setup" }` and `project.defaultBranch` is null. Every stage of `alpha` is `not_started` with no evidence. Stage 4 of `delta` is `reported`. `metrics.closed` is null. The calls are 0.
- Pick `token-rejected`: `github.status` is `error` with `code` `token_rejected`, a `readAt` and a non-empty `message`. Stage 4 of `delta` is still `reported`, and no stage is `verified`.
- Pick `rate-limited`: the code is `rate_limited`. Pick `unreachable`: the code is `unreachable`.
- Pick `default`, and add the project `{ name: "Elsewhere", repo: "mock/elsewhere" }`: its board has `github.status` `error` with code `not_found`.
- No `message` above contains `ghp_` or `github_pat_`, and neither does the text of any board above.

**E2E-104 @stage27 the keep, Refresh and the strip's read (W12, W15).** Track `alpha` and `beta`. The calls are 0.
- `GET …/board`: the calls are N, with N above 0 and at most 20. A second `GET …/board`: the calls are still N, and `github.readAt` is unchanged.
- `GET …/live`: the calls are still N. Its `github.readAt` and its `features` equal the board's.
- `POST …/refresh` returns 200 with the board: the calls are 2N, and `readAt` is later.
- A write empties the keep: log a miss on `beta` with `pr` 5, then `GET …/board`. The calls are above 2N, and stage 7 of `beta` is `waiting`.
- Pick `moved-on`. `GET …/live` has `github.status` `unread`, no stage `verified`, and adds no call. `GET …/board`: stage 6 of `beta` is `verified` and so is stage 7.
- Pick `checks-running`: stage 5 of `beta` is `not_started`, and its sentence contains `still running`. Post `{ tool: "Bash", branch: "beta", stage: 5 }`: stage 5 is `reported`, and the calls did not change.
- Pick `upkeep-stale`: stage 8 of `alpha` is `failed`, and its sentence contains `20 days`.
- Pick `unreachable` and `GET …/board` twice: both answers are the same, and the calls grew once, not twice.
- After `POST /api/test/reset` the calls are 0.

**Stage 28 — Workflow page**

**E2E-105 @stage28 the page and the board (W1, W13, U29, U31).** `workflow` has the page `/workflow` in `GET /api/modules`. On `/`, click `workflow-link`: the URL ends in `/workflow`, and the link has `data-module-id` `workflow`. The page has one `h1`. `workflow-empty` is visible and there is no `board`.
- Track `alpha`, `beta`, `gamma` and `delta`, and reload. `board` is visible with eight `board-column`s, whose `data-stage` runs from 1 to 8 and which contain the eight stage names in order.
- There are four `feature-card`s. The one for `alpha` is inside the column for stage 8, `beta` and `gamma` inside the one for 6, and `delta` inside the one for 1; each card's `data-stage` says the same. The columns' `data-count` are 1 for stage 1, 2 for stage 6, 1 for stage 8 and 0 for the rest.
- The `beta` card has eight `gate`s whose `data-state` are, in order: `verified` five times, `waiting`, `not_started`, `verified`. It has `data-waiting` 1 and `data-failed` 0. The `gamma` card has `data-failed` 3.
- `github-status` has `data-status` `ok`, and `github-read-at` has a `data-time` within the last two minutes. There is no `github-setup` and no `github-error`.
- Add the project `{ name: "Elsewhere", repo: "mock/elsewhere" }` through the API and reload: `project-picker` has two options and shows `tracked`. Choose `elsewhere`: the URL contains `project=elsewhere`, there is no `feature-card`, and `github-error` has `data-code` `not_found`.

**E2E-106 @stage28 an opened card (W8, W14, U30, U32).** Track `alpha`, `beta` and `gamma`, and open `/workflow`. Click the `beta` card: `feature-detail` has `data-feature-key` `beta`, and `feature-pr` links to `https://github.com/mock/tracked/pull/2`.
- It has eight `stage-row`s, with the same `data-state` as the card's gates. The row for stage 6 contains `Waiting on you`, the row for stage 1 contains `Verified`, and the row for stage 4 contains `stage 4: beta build`.
- The `stage-evidence` of stage 1 has the `href` `https://github.com/mock/tracked/blob/main/specs/beta.md`, `target` `_blank` and a `rel` containing `noopener`. The one of stage 6 links to `https://github.com/mock/tracked/pull/2`, and the one of stage 7 to `https://github.com/mock/tracked/blob/main/docs/LESSONS.md`.
- Pick `moved-on` and click `workflow-refresh`. Once it is enabled again, the row for stage 6 has `data-state` `verified`, and the `beta` card has `data-waiting` 0.
- By keyboard: focus the `gamma` card and press Enter. `feature-detail` has `data-feature-key` `gamma`, and its row for stage 3 has `data-state` `failed` and contains `Failed`. Its row for stage 1 has no `stage-evidence`, because the spec is not on GitHub, and every one of its eight rows has a sentence.

**E2E-107 @stage28 without a token, and a failed read (W9, W11, W12, U37).** Track `alpha` and `delta`, and post `Edit` on `src/delta/a.ts` on branch `delta`. Pick `no-token` and open `/workflow`.
- `github-setup` is visible and contains `GITHUB_TOKEN`, `github.com/settings/personal-access-tokens` and `read-only`. `github-status` has `data-status` `setup`. There is no `github-error` and no `github-read-at`.
- Every `gate` of the `alpha` card is `not_started`. The `delta` card is in the column for stage 4, and its gate for stage 4 is `reported`. The calls are 0.
- Pick `token-rejected` and click `workflow-refresh`: `github-error` is visible with `data-code` `token_rejected`, `github-setup` is gone, the gate for stage 4 of `delta` is still `reported`, and `workflow-refresh` is enabled. Note the calls. Reload: the calls are unchanged, and `github-error` is still shown.
- Pick `default` and click `workflow-refresh`: there is no `github-error`, and the gate for stage 1 of `alpha` is `verified`.

**E2E-108 @stage28 the live strip (W15, U33).** Track `alpha` and `delta`, and open `/workflow`. `live-strip` has `data-active` `false` and contains `No activity yet`. Note the calls.
- Post `Edit` on `src/delta/a.ts` on branch `delta`. Within 10 s, with no reload: `live-strip` has `data-active` `true`; `live-last` has `data-tool` `Edit` and `data-stage` `4`, and contains `src/delta/a.ts`, `Build` and `delta`; the `delta` card's gate for stage 4 is `reported`; and the `delta` card is inside the column for stage 4.
- Post `Write` on `specs/delta.md` and then `{ tool: "Bash", branch: "delta", stage: 5 }`. Within 10 s `live-last` has `data-tool` `Bash` and `data-stage` `5`. Click `live-recent-toggle`: there are three `live-event`s, the first with `data-tool` `Bash` and the last with `data-tool` `Edit`.
- After two more answers from `…/live`, the calls are what they were.
- While hidden: the spec makes the page report itself hidden and fires `visibilitychange`. Over the next 7 s no request goes to `…/live`. Post `Edit` on `src/delta/b.ts` meanwhile. Make the page visible again: within 10 s `live-last` contains `src/delta/b.ts`.

**Stage 29 — Misses, metrics and setup**

**E2E-109 @stage29 a project and a feature from the page (W20, U36).** Open `/workflow` with no project. Fill `project-name` with `Tracked` and `project-repo` with `not a repo`, and click `project-submit`: `project-error` is visible and `GET /api/workflow/projects` is empty. Fill `project-repo` with `mock/tracked` and submit: `board` is visible with no `feature-card`, and the API lists one project with key `tracked`.
- Click `feature-add` and fill `feature-key` with `beta`: `feature-spec` holds `specs/beta.md`, `feature-tests` holds `tests/beta`, `feature-code` holds `src/beta` and `feature-branch` holds `beta`. Click `feature-submit`: a `feature-card` for `beta` is inside the column for stage 6.
- Click `feature-add`, fill `feature-key` with `Bad Key` and submit: `feature-error` is visible and there is still one card.
- Fill `feature-key` with `marked`, `feature-title` with `A marked spec`, `feature-spec` with `docs/PRD.md` and `feature-marker` with `## Addendum F`, and submit: there are two cards. The `marked` card contains `A marked spec`, and its gate for stage 1 is `verified`.
- Open the `marked` card and click `feature-delete`, confirming if asked: there is one card, and the API's board has one feature.

**E2E-110 @stage29 misses on the page (W16, U34).** Track `beta`, open `/workflow` and click the `beta` card. There is no `miss-item`.
- Click `miss-submit` with `miss-what` empty: `miss-error` is visible and there is no `miss-item`.
- Fill `miss-what` with `The export dropped the header row`, choose `5` in `miss-stage`, check `miss-fix-rule`, fill `miss-pr` with `5` and click `miss-submit`: there is one `miss-item`, with `data-state` `open` and `data-stage` `5`, containing the text and a link to `https://github.com/mock/tracked/pull/5`. The row for stage 7 has `data-state` `waiting`, and the `beta` card has `data-waiting` 2. `miss-what` is empty again.
- Log a second with `miss-fix-test` and `miss-pr` `4`: there are two items, the second with `data-state` `closed`. The row for stage 7 is still `waiting`.
- Click `miss-delete` in the first item, confirming if asked: there is one item, the row for stage 7 has `data-state` `verified`, and the `beta` card has `data-waiting` 1. The API's board shows one miss on `beta`.

**E2E-111 @stage29 loop metrics (W17, U35).** Track `alpha` and `beta`, and open `/workflow`: `metric-misses` has `data-value` 0, `metrics-empty` is visible, and there is no `miss-bar` and no `metric-most-missed`.
- Through the API, log on `beta` a miss for stage 5 with fix `rule` and `pr` 4, one for stage 5 with fix `test` and `pr` 5, and one for stage 3 with fix `rule` and no `pr`; and on `alpha` one for stage 5 with fix `test` and `pr` 4. Reload.
- `metric-misses` has `data-value` 4, `metric-closed` 2, `metric-rules` 1 and `metric-tests` 1. `metric-most-missed` has `data-stage` 5 and contains `Verify`.
- There are eight `miss-bar`s in stage order: the one for stage 5 has `data-count` 3, the one for stage 3 has 1, and the rest have 0. There are eight `miss-table-row`s with the same counts, and the row for stage 5 contains `Verify` and `3`. There is no `metrics-empty`.
- Pick `no-token` and click `workflow-refresh`: `metric-misses` still has 4, and `metric-closed`, `metric-rules` and `metric-tests` have `data-value` `unknown`.

**E2E-112 @stage29 the setup panel and the reporter (W18, W19, U36).** Track `delta` and open `/workflow`. Click `setup-open`: `setup-panel` is visible and contains `.claude/settings.json` and `.claude/hooks/workflow-report.mjs`. `hooks-docs-date` contains `Dec 21, 2026`.
- The text of `hooks-snippet` is JSON, and equals the snippet of §9.3 with the origin and `tracked` filled in.
- Clicking `hooks-copy` puts that text on the clipboard, and clicking `reporter-copy` puts the text of `reporter-script` there (compare with line endings normalised; grant `clipboard-read`).
- The reporter runs. The spec saves the text of `reporter-script` as a file, makes an empty folder that is a Git repository on branch `delta`, and runs the file with Node, with the origin and `tracked` as its arguments and `CLAUDE_PROJECT_DIR` set to the folder. On standard input it gets a `PostToolUse` input for `Write`, whose `tool_input` has `file_path`, the absolute path of `src/delta/secret.ts` in that folder with the platform's own separators, and `content` `TOP-SECRET-CONTENT`. It exits with code 0. Within 10 s the project's newest event has tool `Write`, path `src/delta/secret.ts`, branch `delta`, stage 4 and feature `delta`; on the page, `live-last` contains `src/delta/secret.ts` and the `delta` card's gate for stage 4 is `reported`.
- Run it again with a `PostToolUse` input for `Bash` whose `tool_input.command` is `pnpm test --reporter=SECRET-FLAG`: the newest event has tool `Bash`, stage 5 and `path` null.
- The text of `GET …/events?limit=200` contains neither `TOP-SECRET-CONTENT` nor `SECRET-FLAG`.
- Run it with the address `http://127.0.0.1:9` in place of the origin: it exits with code 0 within 5 s.

**Smoke — a real repository**

**SMOKE-8 @smoke a real repository's board (W7, W10).** It only reads, so it costs nothing and runs with `RUN_SMOKE=1` alone. Add a project for the repository in `SMOKE_GITHUB_REPO`, or `dkmiller321/canvas-chat` when that is not set, with a key made for this run, and one feature `{ key: "smoke", specPath: "docs/PRD.md", specMarker: "## Addendum A", testPaths: ["e2e"], codePaths: ["src"], branch: "smoke-no-such-branch" }`. `GET …/board` returns 200. When the test's environment has `GITHUB_TOKEN`: `github.status` is `ok`, `project.defaultBranch` is not empty, stages 1 and 2 of the feature are `verified`, each with an evidence link that starts with `https://github.com/`, stage 4 is `not_started`, and the response text does not contain the token. When it has none, `github.status` is `setup` and no stage is `verified`. The project is removed at the end, whatever happened.

### 9.6 Covered by unit tests, not E2E

These cannot be shown through the browser or the fake GitHub, so each needs a unit test before its stage is done:

- The stage of a path, rule by rule and in order: a file under both a test path and an implementation path is a test; a path that only starts like another (`src/alpha-two` against `src/alpha`) is not under it; a project file needs no feature (W6).
- The state of every stage as a function of GitHub's facts, with one case for each cell of the table in PRD Addendum F, and these edges: tests and no implementation; implementation and no tests; both in one commit; neither commit an ancestor of the other; a branch that is not ahead and has no pull request; a pull request whose branch is deleted; no check runs; a check that was skipped or neutral; a check still running beside one that failed; a reviewer who approved and then asked for changes, and the reverse; comment-only and dismissed reviews; two reviewers who disagree; no upkeep workflow; a run exactly `UPKEEP_MAX_AGE_DAYS` old; a run that failed; a workflow that never ran (W7).
- Nothing an event says verifies: with every stage reported and no facts from GitHub, no stage is `verified`; and with facts, a reported stage never hides a `failed` or `waiting` one (W7).
- The column of a card: merged; merged with an open miss; the furthest of stages 1 to 6 with a sign of the feature's own; stage 2 verified for the project alone moves nothing; a miss moves nothing before the merge; nothing at all is stage 1 (W13).
- The metrics: the counts, the tie that goes to the earlier stage, and `closed`, `rules` and `tests` null without GitHub's facts (W17).
- The real GitHub client sends GET requests and nothing else, each with the token as a bearer token. It reads GitHub's documented answers, ignores a field it does not know, and follows the last page when a path has more commits than one page holds (W10).
- Each failure becomes its code: 401; 404 on the repository; 403 and 429 with the rate limit used up; another status; an unreadable body; a network error; no answer within 10 seconds. A file, a branch or a pull request that is not there is an answer, not a failure. A refused check-runs call falls back to the commit's workflow runs. No message, whatever GitHub's body says, contains the token (W10, W11).
- The keep: facts are reused for 60 seconds and read again after that; a failed read is kept as well; two requests at the same moment make one read; a refresh always reads; a write to the project's features or misses empties it; the strip's read never calls (W12, W15).
- With `MOCK_LLM=1`, `fetch` is never called. Without a token the real client makes no call.
- The ingest body: its closed set of fields, the 4,096-byte limit, and the path rules (W4).
- The reporter, run as a program on documented hook inputs: it keeps the tool name, the path, the branch and the time; a Windows path becomes a relative one with forward slashes; a file outside the project is sent with no path; the test commands of the common runners are stage 5 and other commands are not; it posts nothing for input it cannot read; it exits 0 when the server is down, and within 2 seconds when the server does not answer (W19).
- `GITHUB_TOKEN` and `UPKEEP_MAX_AGE_DAYS` are optional. A negative or non-numeric `UPKEEP_MAX_AGE_DAYS` fails env validation with a message that names it.
- The boundary rule and the off switch of §7.6 cover the Workflow module: its route files go through its gate, and it imports no other module.

W21 to W26 have no scenario: W21 and W22 are covered by unit tests, and W23 to W26 are P2.
