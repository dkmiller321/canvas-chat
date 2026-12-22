# VERIFICATION.md

Claude Code appends one section per stage: commands run with pass/fail counts, each Playwright-MCP-walked scenario (`E2E-xx: pass | fail — note`), and surprises. Final acceptance results go at the end.

## Stage 0 — Skeleton (2026-09-24)

**Commands**

| Command | Result |
|---|---|
| `pnpm typecheck` | pass (0 errors) |
| `pnpm test` | 21 passed / 0 failed (env parsing, mock scripts S1–S13, chunking, prompt-format round-trips) |
| `pnpm test:e2e --list` | 28 non-smoke specs listed in 8 files; `RUN_SMOKE=1 … --grep @smoke --list` lists 4 smoke specs |
| `pnpm test:e2e --grep @stage0` | 1 passed |
| `pnpm test:e2e` (full suite, tests-first baseline) | 1 passed (E2E-00), 27 failed as expected. Each failure times out waiting for UI that later stages build. Total run time 27.4 min. |

**Playwright MCP (`playwright-headless`)**

- Started `MOCK_LLM=1 pnpm dev`. `GET /api/health` returned `{"status":"ok","db":"ok"}` and `POST /api/test/reset` returned 200.
- `browser_navigate http://127.0.0.1:3000/`, then `browser_snapshot`: complementary › button "New chat"; main › textbox "Message". Page title "Canvas Chat".
- E2E-00: pass — the MCP server connects and snapshots the running app.

**Surprises**

- A locally installed Postgres already holds port 5432, so Compose publishes Postgres on 5433 (DECISIONS #10).
- Next 16 dev blocks HMR requests from `127.0.0.1` unless it is listed in `allowedDevOrigins`. It is now listed, and `pnpm dev` binds to 127.0.0.1.
- The only browser console error was a 404 for `/favicon.ico`, fixed by adding `src/app/icon.svg`.
- A failing spec burns its full 60 s timeout, so a tests-first baseline of the whole suite takes about half an hour.

## Stage 1 — Chat (2026-09-24)

**Commands**

| Command | Result |
|---|---|
| `pnpm typecheck` | pass |
| `pnpm test` | 47 passed / 0 failed (adds the mock through the real `streamText`/`generateText` pipeline, abort, tool step; pure tool and export modules written ahead for later stages) |
| `pnpm test:e2e --grep "@stage[01]"` | 5 passed / 0 failed (10.2 s) |

**Playwright MCP walkthrough** (fresh DB via `POST /api/test/reset`, `MOCK_LLM=1 pnpm dev`)

- E2E-01: pass. `stop-button` was visible right after send. Sampling every 15 ms saw `""`, `Hello! I am`, `Hello! I am the mock model`, then the full sentence. The stop button was gone afterwards.
- E2E-02: pass. `code-block` text was `ts` + `const answer = 42;`. After clicking `copy-code`, the clipboard read exactly `const answer = 42;`.
- E2E-03: pass. Stopped after 800 ms: the text was 224 characters before and 224 characters one second later, and `chat-input` was enabled.
- E2E-04: pass. Selected `mock/beta` in `model-picker`; the reply was `Mock reply from mock/beta`.

**Surprises**

- None in behaviour. AI SDK v7 matches the v5-style `useChat`/`DefaultChatTransport` API closely. The mock implements `LanguageModelV4` directly rather than using `MockLanguageModelV4`, so it can look at the prompt and pace chunks itself.

## Stage 2 — Persistence (2026-09-24)

**Commands**

| Command | Result |
|---|---|
| `pnpm typecheck` | pass |
| `pnpm test` | 47 passed / 0 failed |
| `pnpm test:e2e --grep "@stage[012]"` | 1st run: 7 passed, 1 failed (E2E-07). After the fix: 8 passed / 0 failed (9.9 s) |

**Playwright MCP walkthrough**

- E2E-05: pass. After reload at `/c/<id>`: user `["Say hello"]`, assistant `["Hello! I am the mock model and streaming works."]`, 1 `sidebar-item`.
- E2E-06: pass. 3 chats; renamed the second to "Renamed Chat"; searching `renamed` left 1 visible item (the renamed one). Deleted it; after reload 2 items remained, and `GET /api/conversations/<deleted>` returned 404.
- E2E-07: pass. A and B got different ids. Clicking A's item went to `/c/<A>` and showed only "Say hello" and the S1 reply, with 0 code blocks.
- The browser console had no errors or warnings across the walkthroughs.

**Surprises**

- E2E-07 caught a real bug. Without `generateMessageId`, `toUIMessageStreamResponse` gave replies ids that repeated across conversations. The upsert then overwrote chat A's reply with chat B's. Fixed by giving replies UUIDs, and message upserts now only update rows in their own conversation (`setWhere`).

## Stage 3 — Document canvas (2026-09-24)

**Commands**

| Command | Result |
|---|---|
| `pnpm typecheck` | pass |
| `pnpm test` | 47 passed / 0 failed (includes Markdown round-trip stability through the editor's own extensions, and the pure tool modules) |
| `pnpm test:e2e --grep "@stage[0-3]"` | 12 passed / 0 failed on the first run (16.9 s). 12 passed again after the autosave fix below, and again after the theme-script change. |

**Playwright MCP walkthrough** (chained E2E-08 → 09 → 10 → 11 in one session, as a user would do it)

- E2E-08: pass. An in-page MutationObserver recorded `streaming: Writing document…` → `streaming: Document created` → `idle: Document created`. `canvas-panel` opened, `doc-title` read "Coffee Guide", the `Brewing` heading was present, one `artifact-card` appeared, and the API showed v1 / `ai`.
- E2E-09: pass. After typing ` My note.`, the API showed v2 / `user` about 0.93 s later, containing `Use fresh beans. My note.`.
- E2E-10: pass. The panel was hidden after `canvas-close`; clicking the card showed "Coffee Guide" again.
- E2E-11: pass. After reload and a card click, the editor text was identical.

**Surprises**

- **Real bug found by the chained walkthrough, missed by the isolated specs:** after a manual edit, close then reopen showed the *old* text. The autosave never updated the hook's cached content, so the remounted editor loaded v1. A pending save could also run after its editor had unmounted. Fixed: content is captured synchronously when a save is flushed; saved content updates the cache (not the reset key); closing, switching and sending flush first. Re-verified via MCP: reopen shows `… My note.`, and closing with an unsaved ` Second.` still saves v3 with it.
- **Proposed spec addition (not made):** E2E-10 could type a manual edit before closing and assert that the reopened editor shows it. The current specs don't cover this path.
- Under the mock the "Writing document…" state lasts about 50 ms. The MCP server's round-trips can't sample it with separate calls, so both the spec and the walkthrough use an in-page observer.
- React warned about an inline `<script>` during a Fast Refresh reload. The theme script now uses `next/script` `beforeInteractive`, and a fresh load plus reload logs no console errors or warnings.

## Stage 4 — Document editing (2026-09-24)

**Commands**

| Command | Result |
|---|---|
| `pnpm typecheck` | pass |
| `pnpm test` | 47 passed / 0 failed (applyEdits atomicity, ambiguity, S6–S10 logic, rewriteSelection) |
| `pnpm test:e2e --grep "@stage[0-4]"` | 1st run: 17 passed, 1 failed (E2E-13, see below). After the user-approved spec fix: 18 passed / 0 failed (31.6 s) |

**Playwright MCP walkthrough**

- E2E-12: pass. Lines went from `Coffee is a brewed drink.` to `Coffee is a beverage prepared from roasted beans.`, every other line was unchanged, and the API showed v2 / `ai`.
- E2E-13: pass. Typed ` My note.` (v2 / user), then "Add a conclusion". Editor lines: `… Use fresh beans. / Conclusion / Enjoy responsibly. My note.`, with a Conclusion heading, and the API showed v3 / `ai`.
- E2E-14: pass. `tool-status` read "Editing the document failed", with 1 version only. After the fix below it also shows the reason: `Edit 1 failed: the text "TEXT THAT DOES NOT EXIST" was not found…`.
- E2E-15: pass. Triple-click, then `ask-ai-button` → `shorten` → submit. The paragraph became `Grind beans fresh.`, other lines were unchanged, and the API showed v2 / `ai`.
- E2E-16: pass. `quick-action-formal` produced `COFFEE Guide / COFFEE is a brewed drink. …`, with no `Coffee` left, and the API showed v2 / `ai`.
- E2E-17: pass. Viewing v1 gave `contenteditable="false"`. After restore the API showed v3 / `user`, content equal to v1, and `contenteditable="true"`.

**Surprises**

- **Spec fix (approved by the user):** E2E-13 had an assertion I added beyond E2E_TESTS.md, "v3 contains `Use fresh beans. My note.`". It contradicts script S7, which inserts the conclusion between the two sentences. It now asserts v3 contains `My note.` and `## Conclusion\n\nEnjoy responsibly.`. Every documented assertion is unchanged.
- The AI SDK masks tool-error text in the UI stream ("An error occurred."). The chat route's `onError` now passes `ToolError` messages through and keeps other errors generic.
- My first E2E-16 walkthrough check passed falsely, because Playwright's `getByText` is case-insensitive. I re-checked with a case-sensitive `textContent.includes`.

## Stage 5 — Diagram canvas (2026-09-24)

**Commands**

| Command | Result |
|---|---|
| `pnpm typecheck` | pass |
| `pnpm test` | 47 passed / 0 failed |
| `pnpm test:e2e --grep "@stage5"` | 3 passed / 0 failed on the first run |
| `pnpm test:e2e --grep "@stage[0-5]"` | 21 passed / 0 failed |

**Playwright MCP walkthrough**

- E2E-18: pass. `diagram-editor` held 2 `<canvas>` elements. The API showed a `diagram` at v1 / `ai`, text labels `User, Login, Dashboard`, and 2 arrows. A screenshot confirmed the labels sit inside their boxes and the arrows are bound.
- Extra check: opening the diagram and waiting 2.5 s does **not** autosave a spurious v2 (the version hash baseline is correct).
- E2E-19: pass. Pressing `r` and dragging created v2 / `user` about 0.9 s later, with rectangles going from 3 to 4.
- E2E-20: pass. The switcher tabs were `Coffee Guide` and `Login Flow`. Switching showed `doc-editor` (the text intact, diagram hidden) and then `diagram-editor` (doc hidden).
- No browser console errors.

**Surprises**

- None. Excalidraw 0.18's `hashElementsVersion` plus `restoreElements` gave a stable baseline, so load and AI updates don't trigger autosaves.

## Stage 6 — Diagram editing (2026-09-24)

**Commands**

| Command | Result |
|---|---|
| `pnpm typecheck` | pass |
| `pnpm test` | 47 passed / 0 failed (applyDiagramOps: add/arrow binding/placement, relabel, remove with cascade, restyle, unknown id, hand-drawn shape kept, no input mutation) |
| `pnpm test:e2e --grep "@stage6"` | 2 passed / 0 failed on the first run |
| `pnpm test:e2e --grep "@stage[0-6]"` | 23 passed / 0 failed |

**Playwright MCP walkthrough**

- E2E-21: pass. v2 / `ai` has labels `User, Login, Dashboard, Cache`. The ids of User/Login/Dashboard are identical before and after, and the new arrow is bound from Login to Cache. A screenshot shows Cache placed below Login with the arrow attached, and no overlap.
- E2E-22: pass. The hand-drawn rectangle (v2 / user) is still present in v3 / `ai` alongside Cache.
- Extra check: after the AI update is loaded into the open canvas, no echo autosave happens (it stays at v3 after 2 s).
- No browser console errors.

**Surprises / gaps**

- G3 (freeform skeleton diagrams) is implemented (`create_diagram` with `elements`, converted with `convertToExcalidrawElements` in the browser), but no mock script or E2E scenario exercises it. Logged in KIT_FEEDBACK.md.

## Stage 7 — Export and polish (2026-09-24)

**Commands**

| Command | Result |
|---|---|
| `pnpm typecheck` | pass |
| `pnpm test` | 48 passed / 0 failed (adds the HTML renderer: every block type, escaping, unsafe `javascript:` links dropped) |
| `pnpm test:e2e --grep "@stage7"` | 1st run: 0/5, because a compile error broke every route (see below). 2nd: 4/5 (settings link missing, see below). 3rd: 5 passed / 0 failed |
| `pnpm test:e2e` (full suite) | **28 passed / 0 failed** (56.6 s) |

**Playwright MCP walkthrough** (files saved to `test-results/mcp-exports/` and opened)

- E2E-23: pass. Downloaded `coffee-guide.md` (exact v1 Markdown), `coffee-guide.pdf` (19 KB; read back as a rendered page with the H1/H2 headings), and `coffee-guide.docx` (a valid zip; `word/document.xml` has `Heading1`/`Heading2` styles and all four text runs).
- E2E-24: pass. `login-flow.png` renders the three labelled boxes and arrows; `login-flow.svg` is an `<svg>` containing all labels; `login-flow.excalidraw` has `type: "excalidraw"` and 8 elements.
- E2E-25: pass. The sidebar showed "Mock Title" 98 ms after send.
- E2E-26: pass. After Regenerate: 1 user and 1 assistant message (S1 text). After editing the user message to "Show me code" and resending: 1 user and 1 assistant message with a code block, still true after reload.
- E2E-27: pass. Saved default `mock/beta`; `new-chat`'s `model-picker` then read `mock/beta`.
- Themes: toggling to dark persisted across reload (`localStorage.theme = "dark"`), and a screenshot showed readable dark UI.

**Surprises**

- Next 16 refuses any import of `react-dom/server` in the app bundle. My PDF HTML used `renderToStaticMarkup`, and the compile error returned 500 from **every** route, including `/api/test/reset`. Replaced it with a small renderer from the same Tiptap JSON the DOCX export uses, so both exports share one Markdown dialect.
- Several of my scripted (Python) edits silently didn't apply, because files written on Windows have CRLF endings. The sidebar settings link was missing until I found it through the E2E-27 failure. I audited every earlier scripted edit (all present) and switched to exact-match edits.
- Console, dev only: Excalidraw's font-subsetting worker can't load under Turbopack dev (`file:///ROOT/...`), so it falls back to the main thread and SVG export still works. Checked again against the production build in final acceptance. One `ERR_INCOMPLETE_CHUNKED_ENCODING` came from my walkthrough navigating away mid-stream, not from the app.

## Final acceptance (2026-09-24)

**Steps (CLAUDE.md → Final acceptance)**

| Step | Command | Result |
|---|---|---|
| 1 | `docker compose up -d --build`, then poll `/api/health` | 200 `{"status":"ok","db":"ok"}`. The app is published on `127.0.0.1:3000` only. Re-run on a fresh volume (`docker compose down -v`): the container applied migrations (5 tables) and seeded settings by itself. |
| 2 | `BASE_URL=http://127.0.0.1:3000 pnpm test:e2e` | 1st run 27 passed / 1 failed (E2E-23 PDF, see below). After the fix: **28 passed / 0 failed** (51.8 s) |
| 3 | MCP walkthrough of every scenario (all P0 plus the P1 ones) against the container | **E2E-00 … E2E-27: 28 pass / 0 fail.** Exports saved and checked: PDF `%PDF-`, 7.9 KB; DOCX a valid zip; PNG signature; SVG and `.excalidraw` valid |
| 4 | `RUN_SMOKE=1 pnpm test:e2e --grep @smoke` | **Skipped:** `OPENROUTER_API_KEY` is empty in `.env`. The 4 smoke specs list correctly and skip with that reason. |

**Totals**

- Unit (Vitest): 48 passed / 0 failed.
- E2E (mock model): 28 passed / 0 failed on `pnpm dev` and 28 / 0 on the Docker stack.
- MCP walkthroughs: every scenario passed at its stage and again against the container.
- Smoke (real model): 4 skipped (no API key).

**Fixes made during final acceptance**

- `next build` in Docker failed with "Failed to collect page data for /api/health": the DB client validated env at import time, and the build has no runtime env. The client is now created lazily on first use.
- PDF export returned an error in the container: standalone output tracing leaves out Playwright's runtime files (`browsers.json`). `outputFileTracingIncludes` didn't apply to the route, so the Dockerfile copies both Playwright packages whole.

**Known issues**

1. Excalidraw's font-subsetting worker fails to start (`file:///ROOT/...` URL from the Turbopack bundle) in both dev and production. Excalidraw falls back to the main thread, so SVG/PNG export works but is slower for large drawings.
2. The real-model path (OpenRouter) is untested here: no API key was available. Tool calling, the diagram skeleton path (G3) and title generation have only run against the mock.
3. G3 skeleton diagrams, the D9 diff view and non-scripted "Ask AI" instructions have no E2E scenario (unit tests and manual checks only).
4. Highlight-to-edit replaces the first exact occurrence of the selected Markdown (DECISIONS #13).
5. The GitHub Actions workflow has never run, because the repo has no remote (DECISIONS #7).

## Design pass (2026-09-24, after final acceptance)

User-requested visual improvements (DECISIONS #17). No test IDs or assertions changed.

| Command | Result |
|---|---|
| `pnpm typecheck` | pass |
| `pnpm test` | 52 passed / 0 failed (adds `diagram-style` tests: palette cycling, group frames, model-chosen colours kept) |
| `docker compose up -d --build` then `BASE_URL=http://127.0.0.1:3000 pnpm test:e2e` | 28 passed / 0 failed |

MCP screenshots of the rebuilt container are in `screenshots/v2-*.png`, with a PDF in `screenshots/v2-coffee-guide.pdf`. Checked visually: document typography (light and dark), Ask AI with the selection kept highlighted and the box below it, the formatted Changes view, version navigation, floating quick actions, and the diagram house style before and after "Add a cache".

Known issue: the container has no Source Serif/Inter system fonts, so the PDF export falls back to Liberation/DejaVu. It is still clean, but doesn't match the editor exactly.

## Stage 8 — Artifact essentials (2026-09-24)

| Command | Result |
|---|---|
| Tests-first baseline, `BASE_URL=… pnpm test:e2e --timeout=15000 --grep "@stage(8\|9\|1[0-5]) "` | 21 failed / 0 passed (all new specs, before any feature code) |
| `pnpm typecheck` / `pnpm test` | pass / 58 passed |
| `pnpm test:e2e --grep "@stage8 "` | 1st run 2/4 (E2E-29, E2E-31); after fixes 4/4 |
| `pnpm test:e2e --grep "@stage[0-8] "` | 32 passed / 0 failed (again after Prettier formatting) |

MCP walkthrough (real clicks; screenshots `screenshots/v11-01…06`):
- E2E-28: pass. New → Document opened "Untitled document". Typing gave v2 "Hello world" by user; the chat got a URL and a sidebar item.
- E2E-29: pass. Renamed via the pencil to "Brew Notes" (title, tab and API all updated). Delete → confirm returned 404, and the chat card now reads "Document · deleted" and is disabled.
- E2E-30: pass. Used ‹ to reach v1, then Branch: "Coffee Guide (v1 copy)" opened and is editable; its v1 equals the original v1; the original stays at v2.
- E2E-31: pass. Copy matched the saved Markdown; the Markdown view showed the source; appending "Extra line." and toggling back gave v2 by user; the word count updated to 13.

Surprises and fixes:
- Deleting the only artifact closed the panel, so E2E-29 couldn't find the switcher. The panel now stays open with an empty state, which the spec expects.
- **Spec adjustment, flagged for review:** the Windows clipboard turns `\n` into `\r\n`, so E2E-31 now compares the clipboard with line endings normalised. The scenario text is unchanged, and it would pass as written on Linux/CI.
- The outline rail was hidden at the default canvas width (the spec passed because it checks text, not visibility). The word count moved into the always-visible status line, and an Outline toggle opens the rail at any width.
- Added `.gitattributes`/`.editorconfig` (LF) and Prettier (`pnpm format`) after more CRLF and escaping problems in scripted edits. The codebase is now formatted in one style.

## Stage 9 — Formatting (2026-09-25)

| Command | Result |
|---|---|
| `pnpm typecheck` / `pnpm test` | pass / 58 passed |
| `pnpm test:e2e --grep "@stage9 "` | 1st run 2/3 (toolbar missing until first interaction); after fixes 3/3 |
| `pnpm test:e2e --grep "@stage[0-9] "` | 35 passed / 0 failed |

MCP walkthrough (real mouse and keyboard; screenshots `v11-07…10`):
- E2E-32: pass. Drag-selected "Use fresh beans." then Bold gave `**Use fresh beans.**`; clicking in the first paragraph then Bulleted list gave `- Coffee is a brewed drink.`, and the button shows as pressed.
- E2E-33: pass (after the fix below). "/" opens a 10-item menu; "task" then Enter makes a checklist under "Use fresh beans."; checking the box gives `- [x] Buy beans`.
- E2E-34: pass. "/table" inserts a 3×3 table with a header; Tab moves between cells; Add row takes the table from 4 to 5 `|` lines; Add column adds a header cell.

Surprises and fixes:
- The toolbar didn't render until the first interaction: `useEditorState` had subscribed while the editor was still null. It now remounts when the editor is ready.
- **Real editor bug found by the MCP walkthrough:** a key pressed right after a click acted on the *old* ProseMirror selection (the browser reports clicks through an async `selectionchange`). Enter then split the document at position 0, and the "/" and the checklist landed above the title. Fixed with `SyncSelectionOnKey`, which syncs the selection from the DOM before any key is handled.
- **Spec strengthened (flagged for review):** E2E-33 and E2E-34 passed while the content landed in the wrong place. They now also assert that the title is untouched and the new block comes after "Use fresh beans.", as the scenario text says. With the fix disabled, E2E-33 fails, so the assertion catches the bug.

## Stage 10 — Code artifacts (2026-09-25)

| Command | Result |
|---|---|
| `pnpm typecheck` / `pnpm test` | pass / 61 passed (adds language normalisation) |
| `pnpm test:e2e --grep "@stage10 "` | 3 passed / 0 failed on the first run |
| `pnpm test:e2e --grep "@stage([0-9]\|10) "` | 38 passed / 0 failed |

MCP walkthrough (screenshots `v11-11…13`):
- E2E-35: pass. "Write a python script" opened a CodeMirror canvas with Python highlighting and line numbers; kind `code`, language `python`, v1 by ai. Typing ` # done` gave v2 by user.
- E2E-36: pass. "Rename the function" gave v3 by ai and kept the manual ` # done`; quick action "Add comments" gave v4.
- E2E-37: pass. The language changed to JavaScript (metadata only, no new version); Export downloaded `fibonacci.js`.
- Extra: New → Code opens "Untitled code"; TypeScript highlighting in dark mode reads well.

Polish from screenshots: a neutral active-line highlight (it was tinted), and code edits now say "Code updated" instead of "Document updated".

## Stage 11 — Diagram embeds (2026-09-25)

| Command | Result |
|---|---|
| `pnpm typecheck` / `pnpm test` | pass / 66 passed (adds embed Markdown round-trip, task lists and embeds in HTML/DOCX exports) |
| `pnpm test:e2e --grep "@stage11 "` | 1st run failed (test id on the card chrome matched 3 SVGs); 2nd run failed (server export crash, below); 3rd run 1/1 |
| `pnpm test:e2e --grep "@stage([0-9]\|1[01]) "` | 39 passed / 0 failed |

MCP walkthrough (screenshots `v11-14`, `v11-15`, files `v11-embed-*`):
- E2E-38: pass, via the "/diagram" slash item this time. The Markdown gained `![Login Flow](diagram://…)` on its own line; the embed rendered the coloured drawing; after "Add a cache" on the diagram, switching back showed Cache in the embed. The PDF shows the diagram with a caption; the DOCX contains `word/media/`; the Markdown export inlines `data:image/svg+xml;base64`.

Surprises and fixes:
- Next's server bundle resolves `@tiptap/react` to a build without `Node`, so the export route crashed. Server-shared code now imports from `@tiptap/core` (DECISIONS #21).
- The `diagram-embed` test id was on the card, whose header icons are SVGs too. It now marks only the drawing.
- Exports previously dropped task-list checkboxes (a stage 9 gap found while wiring embeds). HTML/PDF and DOCX now render ☐/☑.

## Stage 12 — Diagram selection edits (2026-09-25)

| Command | Result |
|---|---|
| `pnpm typecheck` / `pnpm test` | pass / 69 passed (adds the selection-scope rule: only selected ids may change, no whole-diagram presets) |
| `pnpm test:e2e --grep "@stage12 "` | 2 passed / 0 failed on the first run |
| `pnpm test:e2e --grep "@stage([0-9]\|1[012]) "` | 41 passed / 0 failed |

MCP walkthrough (real mouse clicks on the shape, not the test hook; screenshots `v11-16…18`):
- E2E-39: pass. Clicking the Login box shows "Ask AI about 1 selected"; "make it red" recolours only that box (the ids clicked, selected, sent and changed all match); User and Dashboard keep their colours.
- E2E-40: pass. "rename to auth" relabels the same box in place (same container id); the drawing updates without a reload.

Surprise: my first walkthrough script reported a failure. `page.waitForFunction` with an *async* predicate returns a Promise, which is truthy, so it didn't wait and read v1. Diffing the versions and re-running with `waitForResponse` showed the app was correct. Logged in KIT_FEEDBACK.

## Stage 13 — Diagram styles and layout (2026-09-25)

| Command | Result |
|---|---|
| `pnpm typecheck` / `pnpm test` | pass / 76 passed (adds tidy layout: ranking, no overlaps, labels move with shapes, bindings kept, cycles; presets; the `preset` op) |
| `pnpm test:e2e --grep "@stage13 "` | 3 passed / 0 failed on the first run |
| `pnpm test:e2e --grep "@stage([0-9]\|1[0-3]) "` | 44 passed / 0 failed |

MCP walkthrough (real menu clicks and mouse drags; screenshots `v11-19…22`):
- E2E-41: pass. The style menu offers Colourful, Monochrome, Clean and Sketchy, and each saves a user version. Clean is flat with a sans font; Sketchy is cross-hatched and rough.
- E2E-42: pass. "Make it monochrome" gives an AI version with black ink on every shape.
- E2E-43: pass. After dragging Cache out of place, Tidy lays the diagram out left to right (User → Login → Dashboard/Cache) with no overlaps, and arrows stay attached.
- Checked: arrows still follow their shapes when dragged after a preset and after tidy-up.

Surprises and fixes:
- A unit test found that two identical overlapping boxes were both treated as "group frames" and never laid out. A frame must now be strictly larger than what it contains.
- Tidy-up could leave the diagram partly off-screen; the view now scrolls to fit.
- The "Ask AI about N selected" pill covered Excalidraw's hint text; it moved to the bottom of the canvas.
- Not ours: dropping one shape directly on top of another can leave an arrow behind (Excalidraw's behaviour).

## Stage 14 — More diagram types (2026-09-25)

| Command | Result |
|---|---|
| `pnpm typecheck` / `pnpm test` | pass / 84 passed (adds the Mermaid fallback converter for class/state/ER/mind maps, back-edge routing, label-aware gaps, shared colours for repeated labels) |
| `pnpm test:e2e --grep "@stage14 "` | 1st run 0/2 (class diagrams came out as an image); after the converter 2/2 |
| `pnpm test:e2e --grep "@stage([0-9]\|1[0-4]) "` | 46 passed / 0 failed |

MCP walkthrough (screenshots `v11-24-type-*`, `v11-25`): all five types are editable shapes and arrows, with no images and no console errors.
- Sequence: native conversion; Alice/Bob keep one colour for their top and bottom boxes.
- Class: `Dog → Animal` inheritance. State: a start marker, and "stop" curves back below "start". ER: `CUSTOMER — places (1 → 0..*) — ORDER`. Mind map: the root ellipse fans out to branches.
- E2E-45: the Mermaid source panel shows the source; editing the mind map to add sub-branches and applying redraws it as a user version and fits it into view.

Surprises and fixes:
- mermaid-to-excalidraw 2.2 lists class/state/ER support, but in this build it throws internally for them and falls back to a flat image. Our converter now handles these types directly (DECISIONS #20 updated in spirit: it covers four types, not just mind maps).
- The first screenshots showed grey sequence actors (Mermaid's fills counted as "chosen"), a state back-arrow pointing into empty space, an ER label over both boxes, and a redrawn mind map partly off-screen. All four were fixed and re-checked.

## Stage 15 — Diagram files and library (2026-09-25)

| Command | Result |
|---|---|
| `pnpm typecheck` / `pnpm test` | pass / 84 passed |
| `pnpm test:e2e --grep "@stage15 "` | 3 passed / 0 failed on the first run |

MCP walkthrough (real UI):
- E2E-46: pass. Importing `imported.excalidraw` through the file input gives a user version with labels exactly `["Imported"]`. Extra: a non-Excalidraw JSON file shows "That is not an .excalidraw file." and creates no version.
- E2E-47: pass. Right-click → "Add to library" in Excalidraw's own menu saved 1 item; after a reload the API still has 1 and the editor's library holds it.
- E2E-48: pass. "PNG, transparent background" is an RGBA PNG with an empty background; "SVG, dark mode" contains Excalidraw's `invert` filter.

Note: the test reset now also clears the shape library, so library state doesn't leak between specs.

## v1.1 final acceptance (2026-09-25)

| Step | Result |
|---|---|
| `pnpm format:check` / `pnpm typecheck` / `pnpm test` | clean / pass / **84 unit tests passed** |
| `pnpm test:e2e` (dev server, mock model) | **49 passed / 0 failed** (E2E-00…48) |
| `docker compose down -v && docker compose up -d --build` | healthy on a fresh volume; migration `0001_artifact_language` applied |
| `BASE_URL=http://127.0.0.1:3000 pnpm test:e2e` (container) | **49 passed / 0 failed**, including diagram-embed exports rendered by the container's own Chromium |
| MCP spot check on the container | document with a slash-menu task list, an embedded diagram (Clean preset) and a PDF export; code canvas; three artifacts in one chat |
| `RUN_SMOKE=1 … @smoke` | still skipped: no `OPENROUTER_API_KEY` |

Fixed during acceptance: the PDF task list printed ☐ on its own line (now a flex row); selecting an embedded diagram as a node showed a stray "Ask AI" button (now only text selections show it). The full suite passed again after both fixes.

Spec changes in v1.1, all flagged above: E2E-31 normalises clipboard line endings (Windows); E2E-33/34 also assert *where* the new block lands (strengthened, not weakened). No assertion was weakened.

## Fix: class and ER diagram layout crowding (2026-09-25)

Problem: with more than about four nodes, class and ER diagrams laid out by `tidyLayout` had arrows cutting through shapes and colliding labels. The causes: sources were always placed in column 0, so their edges spanned several columns as straight lines; and columns got only one barycenter sweep.

Fix (`src/lib/diagram-layout.ts`):
- A source is placed just before its nearest target.
- An arrow spanning several columns reserves an empty slot in each column it passes through, and is routed as a polyline through those slots.
- Columns get up to four down/up barycenter sweeps, keeping the order with the fewest crossings.

- `pnpm typecheck && pnpm test`: pass, 87/87 (3 new tests under "crowded graphs": a source placed next to its target, a long edge routed around shapes, and no arrows through shapes or overlapping shapes in the 5-class example; all three failed before the fix).
- `docker compose up -d --build`, then `BASE_URL=http://127.0.0.1:3000 pnpm test:e2e`: 49/49 pass.
- MCP check against the container, redrawing through the Mermaid source panel:
  - 5-class (Owner/Dog/Cat/Vet/Animal) and 4-entity ER (CUSTOMER/ORDER/LINE_ITEM/PRODUCT): no arrow crosses a shape, and no labels overlap.
  - 8-class and 7-entity stress diagrams: clean, apart from one crossing that is inherent to a left-to-right layout (Car/Truck → Vehicle/Engine).
- README images `type-class.png` and `type-er.png` were re-shot with the previously crowded diagrams.

## Stage 16 — Diagram formats beyond Mermaid (G10, 2026-09-25)

Requested by the owner ("I don't want it to be just Mermaid"; chose the neutral graph format plus other diagram languages). The spec went in first: PRD Addendum B, E2E_TESTS §5 (E2E-50–52, scripts S25–S29) and `e2e/stage16.spec.ts`.

- `pnpm typecheck && pnpm test`: pass, 115/115. New tests:
  - Parsers (`src/lib/diagram-formats/formats.test.ts`, 15): graph JSON, DOT, D2 (including the README example), PlantUML (component, sequence → Mermaid, class, state, use case), comments, and line-numbered errors.
  - Compound layout (`src/lib/diagram-compound.test.ts`, 4): no shape overlaps; every frame holds exactly its members; frames overlap only when nested; no arrow passes through a shape it doesn't connect; a cross-group label sits outside the frames it crosses.
  - Layout direction (1), mock scripts S25–S29 against the tool schema (6), and `create_diagram` input and its syntax errors reaching the model as a ToolError (2).
- `pnpm format:check`: pass.
- `docker compose up -d --build`, then `BASE_URL=http://127.0.0.1:3000 pnpm test:e2e`: **52/52 pass** (49 earlier plus E2E-50/51/52). Stage 16 was run against the Compose stack, not `pnpm dev`, because the container holds port 3000.
- MCP walkthrough against the container:
  - E2E-50 (graph with a Backend frame): pass.
  - E2E-51 (DOT pipeline with a diamond, PlantUML components, D2 with an AWS frame, PlantUML sequence): pass.
  - E2E-52: the source panel shows `dot` and the original source; a DOT error shows `line 2: expected a name but found ";"` and adds no version. Pass.
  - Stress diagrams: a 3-level nested D2 (Cloud › Edge/App tier/Data) and a top-down DOT with two clusters.

Defects found by screenshot review and fixed before commit:
1. The initial view didn't fit large diagrams. They now zoom out on first load (small ones stay at 100%); the check waits for the scene to arrive.
2. A D2 edge label sat on a group frame's border.
3. Nested D2 frames overlapped and covered unrelated shapes. Fixed by replacing "keep groups together per column" with a compound layout.
4. Arrows leaving a group cut across its other shapes. Fixed with ports.
5. A cross-group label landed on the frame edge. It now sits at an explicit midpoint between the frames.
6. An internal route bent outside its group's frame. Frames now include their routes, and the frames drawn come from the layout itself (`groupFrames` removed).

Known limits:
- DOT, PlantUML and D2 are subsets (docs/DECISIONS.md #23). PlantUML activity diagrams are rejected with a message.
- Arrows between groups can still cross each other in the gaps.
- The real model is untested (no key).

## Real-model testing (2026-09-25)

The first run against a real model: `inclusionai/ling-3.0-flash-vl` through OpenRouter. The owner chose this cheap model on purpose. It is a small reasoning model, so model-side weaknesses (slow reasoning, loose instruction following) are noted but not designed around. Only app bugs, and changes that help any model, were fixed.

- `RUN_SMOKE=1 BASE_URL=http://127.0.0.1:3000 pnpm test:e2e --grep @smoke`: **4/4 pass** (15–17 s), before and after the fixes.
- Manual MCP walkthrough of documents, follow-up edits, highlight-to-edit, quick actions, titles, diagrams in every format, diagram edits via chat, and Ask AI on shapes.
- After the fixes: `pnpm test` 142/142. The mock E2E suite passed 52/52 against the Compose stack, with a compose override that blanks the model settings, because E2E-04/27 need the two mock models.

App bugs found and fixed (each has a unit test built from the real model's output):
1. **Chat titles were always "New chat".** A reasoning model spent the whole 30-token budget thinking. Title calls now turn reasoning off, and `cleanTitle` keeps the first line and strips Markdown (the model kept writing past the title).
2. **Whole-document quick actions failed.** `rewrite_selection` made the model re-type the whole document as `selected_text`; it garbled it, leaking tool-call markup. The selection is now bound on the server and the tool takes only `replacement`, which is faster and robust for any model.
3. **Invalid Mermaid flowcharts failed silently.** They reached the browser, failed there, and left a canvas stuck on "Loading" while the model told the user it had drawn the diagram. There is now a Mermaid flowchart parser (`src/lib/diagram-formats/mermaid-flowchart.ts`) that checks on the server (line-numbered errors go back to the model) and draws in the browser. Anything that still fails in the browser shows the error and a **Fix with AI** button.
4. **Mermaid subgraphs listed after the edges were dropped.** Mentioning a node inside a subgraph now moves it in, as Mermaid does.
5. **DOT with unquoted colours (`color=#4b5563`) was rejected.** It is now accepted.
6. **JSON graphs were rejected for `shape: "cylinder"` or `null` fields.** Both are now accepted; shape names map onto ours.
7. **An empty group was silently drawn as nothing.** The model then claimed it had grouped the nodes. This is now an error that says how to fix it.
8. **Architecture layout: arrows crossed boxes and labels piled up.**
   - Port slots are inside their frames.
   - A new label-placement pass (`src/lib/diagram-labels.ts`) keeps labels clear of shapes, of other labels and of frame borders.
   - Gaps crossed by many labels get extra room.
   - Back edges route through the gaps between columns, beyond all shapes.
9. **An AI-added shape landed on an existing one.** The model chose taken coordinates. `add` now keeps a requested spot only if it is free.
10. **Large diagrams were half hidden.** They fit the canvas, but Excalidraw's own toolbars float over its top and bottom. `fitView` (`src/lib/diagram-view.ts`) fits drawings into the unobstructed area. It also fixed two races: the first view is now set only after Excalidraw has measured the canvas and finished loading.
11. **Failed tool calls showed only "An error occurred."** Malformed tool calls now say so, and unexpected errors are logged on the server.

12. **Button-triggered calls could hang for minutes.** Ask AI once ran 228 s while the model generated a runaway tool argument, then failed with a raw `AI_InvalidToolInputError`. Ask AI and quick actions now have a deadline (60 s for shapes, 110 s for document rewrites) and an output cap (shapes), and errors are explained in plain words (`src/lib/llm/call-limits.ts`). They also get one retry after a tool error, as chat already did.

Also verified on the real model: code (a 36-line Python script in 12 s; "Add comments" in 6 s), a diagram edit via chat, and embedding a diagram in a document via chat (11 s). After the last fixes, the mock E2E suite passed 52/52 again, and `pnpm test` passed 144/144.

Model-side observations (not fixed, because this model is a deliberate cheap choice):
- Replies after tool calls are longer than the prompt asks. The prompt was tightened, and the replies improved.
- Ask AI on a selected shape: this model repeatedly uses the whole-diagram `preset` operation, which the selection guard correctly refuses, or changes the wrong element. With the fixes it now fails within 30–55 s with a clear message instead of hanging. Retest with a stronger model.

## Review: a real model's ML-pipeline diagram (2026-09-25)

Owner's question: is this diagram bad because of the model or the app? **The app.** The model's Mermaid was valid and well structured: six subgraphs, a feedback loop, and one typo ("Pause Type?"). App causes, all fixed:
1. **`sceneBounds` treated an arrow as x…x+width.** Arrow points can run up or left of the start, so four feedback arrows made the drawing look 8,240 px tall instead of 4,358, and the first view was mis-zoomed and mis-centred. It now uses the points.
2. **Arrows between groups ignored the route their groups' common level computed.** Feedback arrows left the bottom of the Feedback group and cut diagonally through the other groups. They now follow that route (the "backbone"), and their ports sit on the edges the route uses: a feedback arrow leaves by the upstream edge and enters by the downstream edge. This takes two passes.
3. **Every arrow crossing a frame reserved a whole row inside the group.** Shapes already in the first or last row now go straight out, so no row is needed.
4. **Multi-point arrows were drawn as curves that swooped past their bends.** They now have sharp corners.
5. **Labels were cut off** ("Post-Processing & Formattin", "Data Ingestio"). Shapes are sized from real Excalifont measurements. The editor re-measured text on load before the font arrived; it now re-measures once the font is in, without saving a version.

- `pnpm test`: 146/146. New fixture: the model's exact flowchart, checked against every geometric invariant (no overlaps, frames hold exactly their members, no arrow through a shape, and no label overlapping a shape, another label or a frame border), plus height under 3,600 px.
- Checked in the running app by redrawing the owner's diagram from its source. That added versions 6 and 7; versions 1–5, including the owner's style changes, remain in the history.
- The mock E2E suite was **not** re-run: it resets the database, which would delete the owner's chats. Run it after exporting anything worth keeping.

## Fix: a shape drawn just after a diagram opens was lost (2026-12-13)

Found by re-running the mock suite on a throwaway database: E2E-22 failed, and on rerun E2E-19 and E2E-22 failed 5 of 10 times. A diagnostic spec showed the rectangle was missing from the live canvas, not only from the saved version.

Cause: the font re-measure added on Sep 25 (`diagram-editor.tsx`) replaced the whole scene as soon as Excalifont arrived. If the user was mid-drag at that moment, the shape being drawn was dropped. The suite had not been re-run locally after that commit, and CI did not hit the timing.

Fix: the re-measure waits until no gesture is under way (`isMidGesture` in `src/lib/diagram-view.ts`).

- `pnpm typecheck && pnpm test`: pass, 149/149 (3 new tests for `isMidGesture`).
- `pnpm test:e2e --grep "E2E-22|E2E-19" --repeat-each 10`: 20/20 pass (5/10 before the fix).
- `pnpm test:e2e` (dev server, mock model, throwaway Postgres on port 5439): **52 passed / 0 failed**.

How the suite is run from now on: against a throwaway Postgres (`docker run … -p 127.0.0.1:5439:5432 postgres:16-alpine`) with `DATABASE_URL` and the mock model ids set in the environment, so the reset route never touches the owner's chats.

## Stage 17 — Eval engine and suite (2026-12-13)

Contract first: PRD Addendum C and E2E_TESTS §6 (E2E-53–66, scripts S30–S36) were committed before any of this code (`5f66b53`).

What was built: the suite (42 cases in ten groups, `SUITE_VERSION` 1), the checks, an in-memory artifact store, the attempt runner on the live call builders (`src/lib/llm/calls.ts`), the run manager, the `eval_runs` and `eval_results` tables (migration `0002_eval_runs`), the model list, the estimate and the seven `/api/evals` routes.

- `pnpm typecheck && pnpm test`: pass, **268/268** in 30 files (149 before). New tests:
  - `suite.test.ts` (22): every case's reference answer passes on its first call when run through the real tools, with the database module mocked to throw on any use; scripts S31–S36 give the outcomes of §6.4; a cancelled attempt is "not run".
  - `checks.test.ts` (27): each check accepts a good answer and rejects the bad one it exists for, including the Sep 25 failures (whole document returned for a passage, markup leak, redrawn diagram, whole-diagram preset on a selection).
  - `attempt.test.ts` (45): for all 42 cases, the call a run builds has the same instructions, context, tool definitions, tool choice, retry limit and deadline as the live feature (M2).
  - `estimate.test.ts` (9), `summary.test.ts` (4), `models.test.ts` (9), `memory-store.test.ts` (4), `runs.test.ts` (1: the statement that marks runs as interrupted at server start).
- `pnpm format:check`: pass.
- `pnpm test:e2e --grep @stage17` (dev server, mock model, throwaway Postgres on port 5439): **6/6 pass**.
- `pnpm test:e2e --grep-invert @stage18`, same setup: **58 passed / 0 failed** (3.0 min). These are all 52 earlier scenarios plus the six new ones, so the move of the tools onto an artifact store changed nothing a user can see.
- MCP walkthrough (`playwright-headless`, `fetch` from a page of the app, as §6.1 says):
  - E2E-53: version 1, ten groups in order, 42 cases, unique ids, `quick-actions` and `title` are `task`. Cases expose only `id` and `request`. Pass.
  - E2E-54: sent the two chat messages in the UI, then ran `mock/alpha`. `done` in 5.3 s, 126/126 results, all `pass` at 1,000/200 tokens and $0.002, summary cost $0.252, median 111 ms. Still one conversation; the document and the diagram are still at version 1. Pass.
  - E2E-55: `mock/alpha` + `mock/beta`, 2 attempts. S31 pass with `firstTry` false (2 calls); S32 fail `edit-applies` after 5 calls; S33 fail `diagram-valid` ("line 2: expected a node after the arrow"); S34 fail `inside-selection`; S35 fail `no-tool-call`; S36 not run ("The provider's rate limit was reached, also on a retry."). The other 72 `mock/beta` results pass first try. Summary: `edit-document` 8 passed, 2 failed, 6 first try; `title` 6 passed, 2 not run. Pass.
  - E2E-56: model answers as specified (`mock/missing` is 404). Estimate: 16 calls and $0.064 per model. All eight refused requests return 400, and no run was stored. Pass.
  - E2E-57: `capped` after 2.1 s, recorded cost $2.00, 8 pass, 118 not run ("The spending cap was reached."). Pass.
  - E2E-58: second start 409; delete of the active run 409; cancel 200; `cancelled`, 42/42 recorded; a new run starts with 201. Pass.
- Restart check (PRD "Cost and limits"; not an E2E scenario): started an 84-call `mock/gamma` run, killed the server process with 48 results stored, and confirmed in Postgres that the run was still `running`. After `pnpm dev` started again the run was `interrupted` with a finish time and its 48 results; a new run started (201) and the interrupted one could be deleted (204).

What surprised me:
1. **Cancel looked slow on the first try.** The walkthrough's first cancel took 1.1 s and let four more calls finish. That was `next dev` compiling the cancel route on its first hit. Repeated: 38 ms, and the four calls in flight were aborted and recorded as not run.
2. **Stopping the background shell does not stop `next dev` on Windows.** The server kept running the eval and holding port 3000 until its `node.exe` was stopped by process id.
3. **The mock's estimate ($0.80 for the full suite) is three times its recorded cost ($0.25).** The estimate allows 1,000 output tokens a call and the mock reports 200. The spec only needs it between $0.01 and $2.

Known limits:
- The real model is untested until SMOKE-5 runs in final acceptance.
- An interrupted run has no rows for the attempts it never reached, so its counts add up to less than cases × attempts.

## Stage 18 — Evals page (2026-12-13)

What was built: `/evals` (sidebar link `evals-link`), in five client components under `src/components/evals/`: the run form (models, task groups, attempts, cap, estimate), the run view (status, progress, comparison table, comparison line, "use a tested model"), the attempt list and detail, and the run history. The comparison line and the money and time formats are pure functions in `src/lib/evals/compare.ts`.

- `pnpm typecheck && pnpm test`: pass, **276/276** in 31 files (8 new, for `compare.ts`).
- `pnpm format:check`: pass.
- `pnpm test:e2e --grep @stage18` (dev server, mock model, throwaway Postgres on port 5439): **8/8 pass**. The first run was 6/8; see "Defects" below.
- `pnpm test:e2e`, same setup, on the final code: **66 passed / 0 failed** (3.5 min). That is every scenario of stages 0–18.
- MCP walkthrough (`playwright-headless`, with screenshots reviewed):
  - E2E-59: one model chip (`mock/alpha`), ten ticked groups, attempts 3, cap 2, 126 calls and "about $0.795", the sequence-diagram note, Run enabled. Unticking Title gives 114 calls. Pass.
  - E2E-60: `mock/missing` → "There is no model called mock/missing."; `mock/no-tools` → "…does not support tool calling…"; a repeated id → "…is already selected."; four models disable Add; after a removal Add works again. Pass.
  - E2E-61: status `running` with a progress row per model (14/42 and 13/42 when read), then `done` at 42/42 each. `mock/alpha` passes every cell. `mock/beta`: Edit document 4 of 5 (3 first try, 1 after a retry), one fail each in Chat answer, Create diagram and Edit selected shapes, Title 3 of 3 with 1 not run. Cost $0.084 and $0.102, median 0.1 s. Line: "5 fewer attempts passed than on mock/alpha (37 of 41, against 42 of 42); about as fast; 1.2× the cost." Pass.
  - E2E-62: the failed shapes attempt shows check `inside-selection`, the `update_diagram` call with `preset`, and the tool's refusal, twice. The Title attempt that did not run shows the rate-limit reason. The retried edit shows `TEXT THAT DOES NOT EXIST` in call 1 and the good edit in call 2. Pass.
  - E2E-63: noted 4 attempts done, left for a new chat for 2 s, came back to `running` at 12. Cancel → `cancelled`; 16 attempts ran, 68 not run; Run enabled again. Pass.
  - E2E-64: cap 0.01 shows the warning and disables Run; cap 2 runs to `capped` at $2.00 with 8 of 126 attempts run. Pass.
  - E2E-65: only Title cells are shown. "Make default model" on `mock/beta` → `GET /api/settings` and the model picker on `/` both say `mock/beta`; back on `/evals` the run is still shown; "Make task model" → `taskModel` is `mock/beta`. `mock/gamma` has no buttons and shows `ALLOWED_MODELS=mock/alpha,mock/beta,mock/gamma`. Pass.
  - E2E-66: two history items, newest first; the older one opens with only `mock/alpha` cells; both survive a reload; deleting asks "Delete this run and its results?", leaves one item, and the deleted run's API answers 404. Pass.

Defects found and fixed before commit:
1. **A model id typed while the previous one was being checked was wiped** (E2E-65 failed on it). Adding a model cleared the input when the check came back. It now clears only the id it added.
2. **Opening a past run left the previous run's table on screen until the new one loaded** (E2E-66 failed on it). The table is now removed at the click.
3. **After a cancel the progress bar was full and read "84 of 84 attempts"**, though 68 never ran (screenshot review). Progress now reads "16 of 84 attempts ran · 68 not run", and the bar shows the unrun part in grey.
4. **The estimate, progress and "use a tested model" rows did not line up** when model ids had different lengths (screenshot review). All three lists use one grid.
5. **The native `<progress>` bar ignored the theme** (green in Chromium). Replaced with a themed bar.
6. **An edit cell showed only "first try"** (screenshot review). It now also shows passes "after a retry" (M12).

What surprised me:
- **Two of my own walkthrough scripts gave wrong results, not the app.** One added a model that was already selected; one read the checkboxes with `locator.all()` before the page had rendered, so it unticked nothing and ran all ten groups. Both looked like app bugs until checked.
- **The MCP server takes over `confirm` dialogs**, so the delete step had to be split in two (click, then `browser_handle_dialog`).

Known limits:
- The real model is untested until SMOKE-5 runs in final acceptance.
- Opening a cell loads every attempt of the run, transcripts included. That is fine at the run sizes the page allows (at most 4 models × 42 cases × 10 attempts).

## v1.3 final acceptance (2026-12-13)

The owner's real stack holds saved chats, so the container under test ran as a second Compose project (`docker compose -p canvas-accept`, with an override file that sets the mock model) on its own volume. It was removed afterwards with `down -v`. The owner's volume `canvas-chat_pgdata` was not touched: 2 conversations, 4 messages, 3 artifacts and 12 versions before and after.

| Step | Result |
|---|---|
| `pnpm format:check` / `pnpm typecheck` / `pnpm test` | clean / pass / **278 unit tests passed** in 31 files |
| `pnpm test:e2e` (dev server, mock model, throwaway Postgres) | **66 passed / 0 failed** (3.5 min). Run before the three small fixes listed below. |
| `docker compose -p canvas-accept … up -d --build`, then `/api/health` | 200 `{"status":"ok","db":"ok"}` on a fresh volume; migration `0002_eval_runs` applied |
| `BASE_URL=http://127.0.0.1:3000 pnpm test:e2e` (container) | **66 passed / 0 failed** (2.8 min). Rebuilt from the final code and run again: **66 passed / 0 failed** (3.1 min). |
| MCP walkthrough on the container | **E2E-53 … E2E-66: 14 pass / 0 fail** (details below), plus a spot check of the older flows: chat reply, document, diagram, and a PDF export (200, `%PDF-`, 15.4 KB) |
| `RUN_SMOKE=1 MOCK_LLM=0 pnpm test:e2e --grep @smoke` (real model) | **5 passed / 0 failed** (25 s), including SMOKE-5, the eval run |

**MCP walkthrough on the container**

- E2E-53: suite version 1, ten groups in order, 42 cases, each exposing only `id` and `request`. Pass.
- E2E-54: after a chat that made a document and a diagram in the UI, a run of `mock/alpha` finished in 3.4 s with 126 of 126 passes at 1,000/200 tokens and $0.002 each. Still one conversation; document and diagram still at version 1. Pass.
- E2E-55: `mock/beta` with 2 attempts: the six scripted outcomes and nothing else (retried edit passes with `firstTry` false; `edit-applies`, `diagram-valid`, `inside-selection` and `no-tool-call` fails; the rate-limited title case not run). Pass.
- E2E-56: model answers (200 with price, 404 for an unknown id), the estimate (16 calls each), eight refused requests with 400, no run stored. Pass.
- E2E-57: `mock/gamma` stopped as `capped` at $2.00 after 8 attempts; 118 not run, "The spending cap was reached." Pass.
- E2E-58: second start 409, delete of the active run 409, cancel 200 in 0.3 s, then a new run 201 and the delete 204. Pass.
- E2E-59 to E2E-66: the same results as in the stage 18 walkthrough above, on the production build. Cancel took 0.1 s; the cancelled run read "12 of 84 attempts ran · 72 not run". Pass.

**Real-model runs of the feature** (dev server, throwaway database, the owner's key; about 5 cents in total)

| Run | Result | Time | Cost (estimate) |
|---|---|---|---|
| `inclusionai/ling-3.0-flash-vl`, 1 attempt | 42 of 42 passed, one after a retry | 33 s | $0.005 ($0.011) |
| The same against `meta-llama/llama-3.1-8b-instruct`, 1 attempt | 42 of 42 against 25 of 41 (16 failed, 1 not run) | 51 s | $0.004 and $0.018 ($0.011 and $0.007) |
| `inclusionai/ling-3.0-flash-vl`, default settings | 123 of 126 passed | 99 s | $0.013 ($0.034) |
| The same again | 120 of 125 passed, 1 not run | 111 s | $0.012 ($0.034) |

The failure reasons read as intended, for example "The model called create_document instead of answering in the chat", "Not connected: Dog → Animal, Cat → Animal" and "The label is "Login", not "Sign in"". The small model's id was checked against OpenRouter's public list (tool calling and price found; an invented id was refused; a model without tool calling was reported as such).

**PRD success metrics (Addendum C)**

| Metric | Target | Measured | Met |
|---|---|---|---|
| Time to a finished comparison of two models | Under 15 minutes | 51 s for two models at one attempt per case. One model at the default three attempts took 99 to 111 s, so two should take under 4 minutes (not measured). | Yes |
| Rows a run writes to the user's tables | 0 | 0 (E2E-54, on the container) | Yes |
| Agreement with hands-on experience | "Edit selected shapes" clearly below the model's other groups | 11 of 12 in both default runs. It is the lowest group, but only one attempt below the others (93–100%). | **No** |
| Repeatability | Two default runs within 10 points | 97.6% and 96.0%: 1.6 points | Yes |
| Estimate accuracy | Recorded cost at most twice the estimate | 0.3 to 0.4 times the estimate for the model that passes. **2.6 times** for the small model. | **Partly** |

**Fixed during acceptance** (each found by the real-model runs; unit tests added)

1. `edit-document/change-date` failed an edit that also moved the packing and unpacking dates by a week. That is a fair reading of the request, so those two lines may now change (DECISIONS #39).
2. The `headings-survive` reason said "The headings changed: 4 before, 4 after" when a model turned `##` headings into `#`. It now says the levels changed, and shows them.
3. A cap of $0.25 was shown as "$0.250".

**Skipped tests:** none. Smoke ran with the real key.

**Known issues**

1. **A model's malformed tool call can count as "not run", not as a fail.** When the provider rejects the call with an HTTP error (400 from Groq), the app cannot tell a model's fault from a provider's, so the attempt is not run and the provider's message is shown. The other case found here, a reply with no tool call where one is required, was scored the same way against the PRD's own rule; that was fixed on 2026-12-14 (see the section below and DECISIONS #40).
2. **The estimate is too low for a model that fails often.** A failing attempt retries, up to five calls in a chat case, and each call re-sends a longer conversation. The estimate assumes one call per attempt and says so on the page. The spending cap still holds: it is checked before every attempt.
3. **The estimate is two to three times too high for a model that passes**, because it allows 1,000 output tokens per call and most replies are far shorter.
4. **The suite did not reproduce the September finding** that this model is weak at editing selected shapes. Either the fixes made since then removed the weakness, or four cases are too few to show it.
5. In both default runs the same two cases failed on attempt 3 and passed on attempts 1 and 2. The app sends the same call each time (no seed, no per-attempt setting), so the difference is on the provider's side. Not investigated.
6. A run's progress is polled, not streamed, and a run does not survive a server restart (it is marked `interrupted`, as the PRD specifies).

## Scoring fix: a reply without a required tool call (2026-12-14)

The PRD's scoring rule lists "no tool call where one was needed" as a fail. In the three groups whose call forces a tool (Rewrite selection, Quick actions, Edit selected shapes) the code scored it as not run, because the AI SDK raises an error for such a reply and every SDK error was treated as a provider fault. The real run on 2026-12-13 hit this once (`quick-actions/comments`, attempt 3).

What changed, in `src/lib/evals/attempt.ts`:

- A reply without the required tool call is added to the transcript and goes to the case's checks. The attempt fails `rewrite-applies` or `edit-applies` with "The model did not call rewrite_selection." (or `update_diagram`), the same wording a chat case already used.
- Tokens and cost are counted per model call, not per finished step, so the call is still charged to the run and its cap.
- HTTP errors from a provider are unchanged: not run, with the provider's message (DECISIONS #40).

Checks:

- `pnpm typecheck && pnpm test`: pass, **282/282** in 31 files. Four new tests: every case of the three groups, answered in plain text by the mock, fails with that reason, shows the reply and records 1,000/200 tokens and $0.002.
- `pnpm format:check`: pass.
- `pnpm test:e2e` (dev server, mock model, throwaway Postgres): **66 passed / 0 failed** (3.4 min). Port 3000 was reserved by Windows after a restart, so the server ran on port 3456 (`next dev -p 3456`, then `BASE_URL=http://127.0.0.1:3456 pnpm test:e2e`).

Not done: the fix was not run against a real model (the real case appeared once in 18 attempts, so it cannot be produced on demand), and the Docker image was not rebuilt. No E2E scenario covers this path; the unit tests drive the real SDK call with a mock model.

## Stage 19 — Module structure (2026-12-14)

What was built (PRD Addendum D, MOD1 to MOD7): one module list in `src/modules/index.ts`, with a declaration for Chat and one for Evals. The sidebar, the startup sequence, the test reset and the tools of a chat turn are built from it. Evals moved into `src/modules/evals/` (server code, components, its two tables, its model and mock) with `git mv`; nothing in it changed except import paths. `DISABLED_MODULES` switches a page module off. `GET /api/modules` lists the modules. `CLAUDE.md` has a "Modules" section.

- `pnpm typecheck && pnpm test`: pass, **309/309** in 33 files (27 new: the module list, the off switch, the import rule, the gates, and `DISABLED_MODULES` in the env).
- `pnpm format:check`: pass.
- `pnpm exec drizzle-kit generate` after the tables moved to `src/modules/evals/schema.ts`: "No schema changes, nothing to migrate". No migration was added.
- The structure tests can fail. With three rules broken on purpose (an import of the Evals module from `src/lib/library.ts`, the suite route's handler unwrapped, the gate removed from the Evals layout), `src/modules/structure.test.ts` failed 3 of 13, each naming the file. Restored: 13 of 13.
- E2E on the dev server (mock model, throwaway Postgres on port 5439, server on port 3456 because Windows has port 3000 reserved): **67 passed / 0 failed** (3.4 min). That is E2E-01 to E2E-67. No spec of stages 0 to 18 was edited.
- E2E-68 on a dev server started with `DISABLED_MODULES=evals,video`: **1 passed**.
- The same two runs with Playwright starting the server itself (`E2E_PORT=3456`, and `MODULES_OFF=1` for the second): E2E-00 and E2E-67 pass; E2E-68 passes. Port 3456 was free afterwards.
- E2E on a container (`docker build`, run against the throwaway Postgres, production build): **67 passed / 0 failed** (2.7 min). Restarted with `DISABLED_MODULES=evals,video`: `/evals`, `/video`, `/api/evals/suite`, `/api/evals/runs` and `/api/video/status` answer 404, `/` and `/settings` answer 200, and E2E-68 passes. The image and both containers were removed afterwards.
- Startup work, on the dev server with a run marked `running` in the database: started with Evals switched off, the run stayed `running`; started with Evals on, it became `interrupted` with a finish time.
- `DISABLED_MODULES=chat`: the server did not start. It printed "Invalid environment: DISABLED_MODULES names chat, which cannot be switched off" and exited with code 1.
- MCP walkthrough (`playwright-headless`):
  - E2E-67, modules on: `/api/modules` lists `chat` (no page, not switchable, five tools, three artifact kinds) and `evals` (`/evals`, switchable), both enabled. The sidebar has one element with `data-module-id`: the link `evals-link` to `/evals`, between New chat and Settings, with its icon. Clicking it opens `/evals` with the heading, the run form and ten task groups. Pass.
  - E2E-68, modules off: `evals` is not enabled; there is no `evals-link`, no `video-link` and no element with `data-module-id`; New chat and Settings are still there; the five module paths answer 404 and `/settings` 200; `say hello` gets "Hello! I am the mock model and streaming works." Pass.

Not run in this stage: the real-model smoke suite (nothing in this stage changes what is sent to a model; `attempt.test.ts` still holds a chat call's tools to the chat tool set). The specs of stages 20 to 23 fail, as expected, until those stages are built.

Defects found and fixed before commit:
1. **Building a chat call read the environment.** The first version of `toolsForChat` asked every module whether it was switched on, which reads `DISABLED_MODULES`. 40 unit tests that build chat calls without an environment failed. A module that adds nothing to chat is now skipped before its switch is read.

What surprised me:
- **A proxy would have changed every request.** The obvious way to switch a module's routes off is one `proxy.ts`. Next's bundled guide says that once a proxy exists, every request body is buffered with a 10 MB limit, and that the matcher must be a constant. The gate in each route avoids both (DECISIONS #41).
- **`notFound()` works in a route handler in Next 16** and serves a real 404, on the dev server and in the production build. For the page, the status is 404 because the gate runs in a layout before anything streams.
- **A long shell command made of several heredocs was refused by the harness's safety check** (it could not parse it), so nothing in it ran. The same edits went through the file tools.

## Stage 20 — Video engine (2026-12-14)

What was built (PRD Addendum D, Part 2: V3, V4, V5, V7 to V9, V11, V12, V14, V15): the Video module in `src/modules/video/` with no page yet. Three tables (`clips`, `clip_attempts`, `media_spend`, migration `0003_video_clips.sql`), media files under `MEDIA_DIR`, the prompt rewrite on the task model, the OpenRouter adapters for stills and image-to-video with the model lists, their scripted mocks (S37 to S46), the clip engine (create, another still, Animate, delete), an in-process worker, and the API under `/api/video` with three test-only routes under `/api/test/video`. The adapters, the video policy and the fixtures are ported from the owner's ClipGen project, which was not changed. `Module` now declares its routes apart from its sidebar entry (DECISIONS #51), and Compose keeps stills and clips in a `media` volume.

- OpenRouter's image and video generation guides and its two public model lists were read again before the adapters were written (no key was sent). Two differences from ClipGen's notes went into the code and its tests (DECISIONS #53).
- `pnpm typecheck && pnpm test`: pass, **445/445** in 41 files (136 new: 118 in the Video module, 6 for the new env settings, and the rest in the module-list and structure tests, which now cover Video's routes and gates). Every line of E2E_TESTS.md §7.6 that belongs to this stage has a test: the two unreadable rewrites, the 60-second still with its late result, the video policy, two Animate requests at the same moment, the cost of a call with the window and the cap, readiness and the 503, the real adapters against the documented shapes with a fake `fetch`, the picture type from bytes, and `Range` parsing.
- `pnpm format:check`: pass.
- `pnpm db:generate --name video_clips`: one migration, three tables. It ran on an empty database at the start of every E2E run below.
- E2E on the dev server (mock model, throwaway Postgres on port 5439, `E2E_PORT=3456`, Playwright starting the server): `--grep @stage20` **8 passed / 0 failed** on the first run; then every scenario of stages 0 to 20, **75 passed / 0 failed** (4.6 min). That is E2E-01 to E2E-67 and E2E-69 to E2E-76. No spec was edited.
- E2E-68 with `MODULES_OFF=1` (the server started with `DISABLED_MODULES=evals,video`): **1 passed**. `/api/video/status` answers 404 there, and the worker is not started.
- Container (`docker build`, production build, run against the throwaway Postgres with a named volume on `/app/data/media`): E2E-67 and E2E-69 to E2E-76, **9 passed / 0 failed**. The process runs as `node`, the media folder is owned by `node`, and the stills and clips were written into the volume. The container, the volume and the image were removed afterwards.
- MCP walkthrough (`playwright-headless`, dev server, the same calls made with `fetch` from a page of the app):
  - E2E-69: status is ready with `mock/image`, `mock/video`, 5 s, 720p, estimates 0.04 and 0.5. `  a red fox in snow  ` returned 201 and reached `still_ready` with the trimmed idea, both mock prompts, the push-in phrase, `stillVersion` 1, no attempts and cost 0.001 + 0.04. The still answered 200 as `image/png` (4,542 bytes); `…/video` answered 404. A 16:9 orbit clip kept its shape and started with the orbit phrase. The five bad bodies each got 400 with a sentence; an unknown id got 404. Pass.
  - E2E-70: two more stills (202 each) gave versions 2 and 3, a new URL and different bytes, the same prompts, and image cost 0.08 then 0.12. On a `[slow-still]` clip, regenerate, animate and delete each answered 409 `state`. Pass.
  - E2E-71: three seconds after the still, no attempt and no job. Animate returned 202 and the clip was `video_pending` on `mock/video` at once; a second Animate got 409 `state`. One attempt, `completed`; the video answered 200 as `video/mp4` (9,511 bytes), `Range: bytes=0-99` got 206 with 100 bytes, and `?download=1` an attachment named `clip-<id>.mp4`. Cost 0.541, one job submitted. Pass.
  - E2E-72: `[flaky-video]` finished on attempt 2 (attempt 1 failed with `mock: provider failure`), cost 0.5, two jobs. `[fail-video]` failed at `video` after two failed attempts, no video, still kept, video cost 0, deleted with 204. `[fail-still]` failed at `still` with `mock: image failure`, cost 0.001 only, and stayed locked. `[flaky-rewrite]` has two `text` spend rows. Pass.
  - E2E-73: with the attempt `in_progress`, the restart route answered 200; the clip finished with one `completed` attempt and one job submitted. Pass.
  - E2E-74: after a chat that wrote the coffee document (version 1 of 1 on the page), the list was `second clip`, `first clip`, each with a still. The three spend rows were text on `mock/alpha` 0.001, image 0.04, video 0.5, all `reported`; spent 0.582. Delete returned 204: the clip, its still and its video answered 404, no file was left, the list held one clip, spent stayed 0.582, and one conversation was still listed. After the reset the list was empty and spent 0. Pass. (The document's version after the delete was checked by the spec, not in the walk.)
  - E2E-75: spent 0.041 after one still, unchanged by 100 dollars dated 25 hours ago. At cap − 0.3, Animate got 429 `cap` ("This clip would pass the spending cap of $5.00 for 24 hours ($4.70 spent).") and no job; another still was allowed, taking spent to 4.74. After 0.25 more, another still and a new clip both got 429 `cap`; one clip listed. Pass.
  - E2E-76: with three `[slow-video]` clips animated in order, the first two had an attempt and the third was `video_pending` with none. After spend equal to the cap was added, all three reached `video_ready` with one job each, and a new clip got 429. Pass.

Not run in this stage: the real-model smoke suite. SMOKE-6 makes one real clip and spends real money, so it waits for the owner's say-so; the real adapters are covered by unit tests against the documented shapes only. The specs of stages 21 to 23 fail, as expected, until those stages are built.

Defects found and fixed before commit:
1. **An unparseable request body answered with the validator's own words** ("Invalid input: expected object, received null"). A unit test of the request schema caught it. It now answers "Send the idea as a JSON object."

What surprised me:
- **E2E-67 and a stage without a page could not both hold** with the module type as stage 19 left it. Listing Video made it a sidebar entry, and E2E-67 opens every sidebar entry. The API contract already listed `page` and `switchable` separately, so the type now does too.
- **OpenRouter's video prices come under several key names** (dollars or cents a second, with or without a resolution suffix), and a model that makes sound has separate prices with and without it. A model priced another way, by token for example, has no per-second figure, so its clip estimate is unknown and the cap allows it until the cap is reached.
- **All eight scenarios passed on their first run.** The engine had been run 25 times in memory before any server started; the unit tests had already found the defect above.

## Stage 21 — Video page (2026-12-14)

What was built (PRD Addendum D: V1, V2, V5, V6, V10, V11, V13 to V15, V18): the Video page. The module now has a sidebar entry, `/video` holds the form (idea, shape, camera move), the spend against the cap and the library, and `/video/<id>` shows one clip: its still or its player, the next step with its price, the prompts, the models, what it has cost, Start again and Delete. The pages are rendered on the server and kept current by reading the API again while a step runs. The route files under `src/app/(app)/video/` only wire the module up; everything else is in `src/modules/video/`.

- `pnpm typecheck && pnpm test`: pass, **459/459** in 42 files (14 new: 12 for the page's wording, frame and money formats in `labels.test.ts`, and the structure test's checks of the new route files).
- `pnpm format:check`: pass.
- E2E on the dev server (mock model, throwaway Postgres on port 5439, `E2E_PORT=3456`, Playwright starting the server): `--grep @stage21` **6 passed / 0 failed** on the first run; then every scenario of stages 0 to 21, **81 passed / 0 failed** (5.2 min). That is E2E-01 to E2E-67 and E2E-69 to E2E-82. No spec was edited.
- E2E-68 with `MODULES_OFF=1`: **1 passed**. With Video switched off its sidebar link is gone, and `/video` and `/api/video/status` answer 404.
- MCP walkthrough (`playwright-headless`, dev server, 1280 × 900, with a screenshot of each state):
  - E2E-77: the sidebar's `video-link` carries `data-module-id` `video` and opens `/video`. The idea field is empty and is labelled "Your idea"; Vertical 9:16 and Slow push-in are checked; `still-cost` is 0.04; the spend reads 0 of 5; the library is empty. With focus on the vertical shape, the right arrow key checked Wide 16:9. Submitting `ab` showed "Describe the clip in 3 to 300 characters.", stayed on `/video` and created no clip. Pass.
  - E2E-78: `a red fox in snow`, Wide, Orbit: the page moved to `/video/<id>` and showed the still (version 1) with "Animate for $0.50" (`data-usd` 0.5), a polite live status, and no player. Try another still gave version 2 with a new URL. After Animate the page went to `video_pending` with both buttons gone and Delete disabled, then to `video_ready` with a `<video controls>`, no still, and a download link ending `?download=1`. Total 0.581. Pass. (The download's bytes were compared by the spec, not in the walk.)
  - E2E-79: `a slow river [slow-video]` was animated, then New chat, two seconds, and back through the sidebar: the library held that one clip as `video_pending`. Opening it reached `video_ready`; after a reload it was still `video_ready` with the player visible. A second clip made through the API was listed first as `still_ready`, the first clip second. Pass.
  - E2E-80: `a kite [fail-video]`, Square, Handheld follow: after Animate the clip failed with `clip-error` at step `video` reading "mock: provider failure", no Animate button, no player, the still kept. Start again opened `/video?from=<id>` with the idea, Square and Handheld follow filled in. `a kite [fail-still]` failed at step `still` with "mock: image failure", no still and no Animate. Pass.
  - E2E-81: with 4.70 of 5.00 spent, the clip's Animate was disabled with a message naming the cap, and Try another still was enabled. On `/video` the spend read 4.7, Make the still was enabled and there was no cap message. After 0.29 more the button was disabled with the message visible, and on the clip Try another still was disabled too. Pass.
  - E2E-82: a finished clip showed both prompts, `mock/image` and `mock/video`, and a total of 0.541. Delete asked for confirmation, then the page returned to `/video` with an empty library; the clip answered 404 and none of its files was left. On a `[slow-still]` clip Delete was disabled. Pass.
  - The browser console held two errors in the whole walk, both from requests I made on purpose (a 404 for the deleted clip, and one mistyped test call).

Not run in this stage: the real-model smoke suite (unchanged since stage 20: SMOKE-6 waits for the owner's say-so). The specs of stages 22 and 23 fail, as expected, until those stages are built.

Defects found and fixed before commit, all three by looking at screenshots in the walk. Every spec passed with them in place:
1. **A wide clip's still was drawn in a tall frame.** The frame had a width and a maximum height, which do not keep an aspect ratio, so a 16:9 clip got a nearly square box and the picture floated in it. The frame's width is now worked out from the shape and the window's height (`frameCss`, unit-tested).
2. **The next step and its price sat far from the picture.** On a vertical clip the details column started 230 pixels to the right of the still. The details now sit beside the picture for all three shapes.
3. **A clip said "Waiting for a free slot" the moment Animate was pressed**, although nothing else was running: the worker had simply not looked yet. It now says the video is starting and may wait for its turn.

What surprised me:
- **Six scenarios passing told me nothing about how the page looked.** All three defects above were visible in the first two screenshots and in no assertion.
- **A clip page with a failed still said "Video: chosen when you animate"**, which can never happen for that clip. It now says "none". Small, and again only seen by reading the page.
- **The shell's sidebar does not fold on a phone-sized window** (it has not since v1.0), so a 390-pixel window leaves the Video page about a third of the screen. The page itself stacks correctly below the `lg` width. Not changed here (DECISIONS #77).
- **The mock's pictures are one flat colour in one shape**, so the README has no screenshot of this page yet. A real one costs a real clip.

## Stage 22 — Video models and reference picture (2026-12-14)

**Built.** The Video page shows the image model and the video model in use with their list prices. "Change" loads the provider's list (`GET /api/video/models`), lists unusable models with the reason and lets the owner pick one; "Use the default" goes back to the `.env` model. A switch applies to the next still or video; a clip in progress keeps its model. A picture of the subject can be added to a clip: it is shrunk in the browser (longest side 1536 px, JPEG), sent as a multipart upload, checked on the server by its bytes (PNG, JPEG or WebP, 5 MB at most) and used for every still of that clip.

**Commands.**

| Command | Result |
| --- | --- |
| `pnpm format:check` | clean |
| `pnpm typecheck` | clean |
| `pnpm test` | 481 passed in 43 files |
| `pnpm test:e2e --grep "@stage22"` | 3 passed (45.4 s), first run |
| `pnpm test:e2e --grep-invert "@smoke\|@modules-off\|@stage23"` (stages 0 to 22, fresh dev server, throwaway Postgres) | 84 passed (5.6 min) |
| `MODULES_OFF=1 pnpm test:e2e` (E2E-68) | 1 passed (20.1 s) |

**Walked with the `playwright-headless` MCP server** (dev server on port 3456, `MOCK_LLM=1`):

| Scenario | Result | Observed |
| --- | --- | --- |
| E2E-83 model lists and prices | pass | Two `video-model` rows (`mock/image` $0.04, `mock/video` $0.50). The video list has three options; `mock/video-text` is disabled and shows "takes no first-frame image". |
| E2E-84 switching models | pass | Chose `mock/video-pro`: the row shows $1.00 and "Use the default", and survives a reload. Unknown and unsuitable models are refused with 400 and nothing changes. A clip animated on the new model costs $1.00; a slow clip started before a switch back finishes on the model it started with. `mock/image-pro` makes an $0.08 still. A refused switch shows its reason under the list and leaves the list open. |
| E2E-85 reference picture | pass | A 2000×1000 PNG previews at 1536×768. The clip has `hasPicture`, the prompt `MOCK IMAGE PROMPT WITH PICTURE: …`, a stored JPEG, and a still that differs from the same idea without a picture; the regenerated still differs again. Deleting the clip removes the picture file. A text file named `.png` shows `clip-picture-error` in the form and is refused with 400 by the API, as is a 6 MB file; no clip is created. |

**Not run.** SMOKE-6 (one real clip) spends real money and needs the owner's say-so (`RUN_SMOKE=1 RUN_VIDEO_SMOKE=1`).

**Defects found and fixed.**

- An empty file part was refused as "not a file": Node reads an unnamed empty part as an empty string. It now counts as no picture (unit test first).
- The reason for a model that lacks shapes read "does not offer the aspect ratio 9:16, 16:9". It now reads "the aspect ratios 9:16 and 16:9", from one function used by the real checks and the mock.

**Surprises.** None in the specs: all three passed on the first run. The lists are loaded only when "Change" is opened, so the page itself never waits on the provider.

## Stage 23 — Chat and Diagrams split (2026-12-14)

**Built.** Chat and Diagrams are separate modules in code (MOD8). 79 files moved into `src/modules/chat/` and `src/modules/diagrams/`. The module list is now Chat, Diagrams, Evals, Video. Diagrams declares the diagram tools, the `diagram` artifact kind, its lines of the model's instructions, what the model sees of an open diagram, and what the browser may save as one; Chat declares the same for documents and code, plus its sidebar section and the mock model. The shell's sidebar no longer names conversations, and the model provider gets the mock model from the module list. No behaviour changed and no spec was edited (`git status e2e docs/E2E_TESTS.md docs/PRD.md` is empty).

The owner chose on 2026-12-14 that Chat's canvas imports the diagram editor directly, under the declared link, and that no browser-side registry is built (DECISIONS #89).

**Commands.**

| Command | Result |
| --- | --- |
| `pnpm format:check` | clean |
| `pnpm typecheck` | clean |
| `pnpm test` | 496 passed in 44 files |
| `pnpm test:e2e --grep-invert "@smoke\|@modules-off"` (stages 0 to 23, fresh dev server, throwaway Postgres) | 85 passed (5.7 min), first run |
| `MODULES_OFF=1 pnpm test:e2e` (E2E-68) | 1 passed (22.4 s) |

**The boundary test** (`src/modules/structure.test.ts`) now covers all four modules and finds no violation in the tree. It fails when the shell or core imports from Chat or Diagrams, when Diagrams imports Chat, when Video imports Chat, and when a route file imports a module other than its own. The declared links are checked against the PRD: Chat uses Diagrams, Evals uses Chat and Diagrams.

**The model's instructions** are assembled from the two modules. A unit test holds the text from before the split and finds the assembled text identical.

**Walked with the `playwright-headless` MCP server** (dev server on port 3456, `MOCK_LLM=1`):

| Scenario | Result | Observed |
| --- | --- | --- |
| E2E-86 the Diagrams module | pass | `GET /api/modules` lists chat, diagrams, evals, video. Diagrams has no page, is not switchable, and has `create_diagram` and `update_diagram` and the kind `diagram`; Chat has the three document and code tools and the kinds `document` and `code`. On `/` the only module links are Evals and Video. "Draw a login flowchart" opened the diagram editor with User, Login and Dashboard, and version 1 of "Login Flow" was saved. |
| The seams that moved | pass | The sidebar shows New chat, the search box and the conversation, now from Chat's section. New chat returns to `/` with an empty chat and the list kept. Saving text that is not a scene as a diagram is refused with 400 "Content is not an Excalidraw scene", and saving as the AI after version 1 with 403, both through the Diagrams declaration. The diagram toolbar (style, source, import, tidy) is present. |

**Not run in this stage.** The real-model smoke suite; it runs in final acceptance.

**Defects found and fixed.** None in the app. Two unit tests needed new expectations because the split is what they describe: the tools of a chat call are now Chat's and Diagrams' together, and a module can be switched off unless it says `alwaysOn`.

**Surprises.** After the scripted move the type checker reported 26 errors, all imports of symbols that had changed module, and nothing else. All 85 scenarios passed on the first run.

## v1.4 final acceptance (2026-12-14)

The owner's stack holds saved chats, so the container under test ran as a second Compose project (`docker compose -p canvas-accept`, with an override file that sets the mock model and the settings the mock suite pins) on its own volumes, on port 3460. It was removed afterwards with `down -v --rmi local`. The owner's containers, image and volume `canvas-chat_pgdata` were not started, rebuilt or changed.

| Step | Result |
| --- | --- |
| `pnpm format:check` / `pnpm typecheck` / `pnpm test` | clean / clean / **496 unit tests passed** in 44 files |
| `pnpm test:e2e` (dev server, mock model, throwaway Postgres) | **85 passed / 0 failed** (5.7 min) |
| `MODULES_OFF=1 pnpm test:e2e` (dev server, Evals and Video switched off) | **1 passed** (E2E-68, 22.4 s) |
| `docker compose -p canvas-accept … up -d --build`, then `/api/health` | 200 `{"status":"ok","db":"ok"}` on fresh volumes. The app runs as `node` and the media volume is writable. |
| `BASE_URL=http://127.0.0.1:3460 pnpm test:e2e` (container) | **85 passed / 0 failed** (4.7 min) |
| The same container restarted with `DISABLED_MODULES=evals,video`, then `MODULES_OFF=1 BASE_URL=… pnpm test:e2e` | **1 passed** (E2E-68, 2.8 s) |
| MCP walkthrough on the container | **E2E-67 to E2E-86: 20 pass / 0 fail** (details below), plus a spot check of the older flows |
| `RUN_SMOKE=1 MOCK_LLM=0 pnpm test:e2e --grep @smoke` (real model, dev server, throwaway Postgres) | **5 passed, 1 skipped** (38.4 s). SMOKE-1 to SMOKE-5 pass on the split code. SMOKE-6 was not run (see below). |

That is all 86 scenarios (E2E-01 to E2E-86) on the dev server and on the production build.

**MCP walkthrough on the container**

The page scenarios (E2E-77 to E2E-85) were walked through the page. The engine scenarios of stage 20 have no page of their own, so they were walked with requests made from the page, as their specs do. The container was built twice from the same commit: the page scenarios E2E-79 to E2E-82, E2E-84 and E2E-76 were walked on the second build.

- Older flows: "Write a document about coffee" made "Coffee Guide" at version 1 with its follow-up reply. The exports answered 200: PDF (`%PDF-`, 15.8 KB), DOCX (8.7 KB) and Markdown. "Draw a login flowchart" opened the diagram editor with User, Login and Dashboard at version 1. An evaluation of `mock/alpha` finished with 126 of 126 passes and left the conversation list at one chat. Pass.
- E2E-67, E2E-86: the module list is Chat, Diagrams, Evals, Video, with the tools and kinds each declares. The sidebar links are Evals and Video; Diagrams has none. Saving text that is not a scene as a diagram is refused with 400. Pass.
- E2E-68: with both modules off, the sidebar reads New chat, Search chats, the chat, Settings. `/evals`, `/video`, `/api/evals/suite` and `/api/video/status` answer 404. Chat still loads. Pass.
- E2E-69, E2E-70: an empty idea is refused with 400. A second still is version 2 and the image cost becomes $0.08. Animate before a still exists is refused with 409 `state`. Pass.
- E2E-71 to E2E-73: `[fail-still]` and `[fail-video]` end as `failed` at the right step, and the failed video costs nothing. `[flaky-video]` ends as `video_ready` after 2 submissions at $0.50. After a simulated restart a pending clip finishes on its 1 submission. Pass.
- E2E-74, E2E-75: spend read $0.541 after one clip. With spend at $4.70 of $5.00, Animate is refused with 429 `cap`. The list held 7 clips; a deleted clip's files are gone. Pass.
- E2E-76: three slow clips animated in order: the third waited as `video_pending` with no attempt while the first two ran. With spend raised by the whole cap, all three still finished (16 s), each on 1 submission, and a new clip was refused with 429 `cap`. Pass.
- E2E-77, E2E-78: the form has the idea field, three shapes, four camera moves and the model rows at $0.04 and $0.50. "a red fox in snow" at 16:9 went to its own URL, reached `still_ready`, showed "Animate for $0.50", and after the click reached `video_ready` with a player and a download link. The still is a PNG and the clip an MP4. Pass.
- E2E-79: a slow clip was animated, then New chat, a 2-second wait, and back to Video: one library item, that clip, `video_pending`. Opened, it reached `video_ready` in 5.6 s. After a reload the status and the player were still there. A second clip appeared first in the library as `still_ready`. Pass.
- E2E-80: `a kite [fail-video]` with Square and Handheld failed at the video step with "The video could not be made. mock: provider failure", with no Animate button and no player. "Start again" returned to `/video` with the idea, Square and Handheld filled in. `a kite [fail-still]` failed at the still step with no still and no Animate button. Pass.
- E2E-81: at $4.70 of $5.00 a clip's page has Animate disabled, the cap message visible and "Another still" enabled; the form shows $4.70, with its button enabled and no message. At $4.99 the form's button is disabled with the message, and "Another still" is disabled. Pass.
- E2E-82: the clip page shows both prompts, both models and a total of $0.541. Delete asked "Delete this clip? Its still and its video are removed for good.", returned to `/video`, and the clip answered 404 with its files gone. A clip whose still is pending has no usable Delete. Pass.
- E2E-83, E2E-84: "Change" on the video row lists three models; `mock/video-text` is marked unusable with the first-frame reason. Choosing `mock/video-pro` shows $1.00 and "Use the default", survives a reload, and "Use the default" returns to `mock/video` at $0.50. Through the API, `mock/video-text` is refused with 400. Pass.
- E2E-85: a 2000 × 1000 picture was shrunk to 1536 × 768 in the browser. The clip has `hasPicture`, the prompt "MOCK IMAGE PROMPT WITH PICTURE: …" and a stored JPEG. Pass.

**PRD success metrics (Addendum D)**

| Metric | Target | Measured | Met |
| --- | --- | --- | --- |
| Existing behaviour changed by stages 19 and 23 | None | All scenarios pass. Since the specs were written, the spec files changed twice: Prettier re-wrapped two lines of `stage20.spec.ts`, and E2E_TESTS.md gained a note on `E2E_PORT`. No assertion changed. | Yes |
| Files outside `src/modules/video/` that Video needs | Route files, the module list, schema and migration, env, the media volume | `git diff` from stage 19 to stage 22: 14 route files, the module list and its two tests, migration `0003_video_clips`, `env.ts` with its test, `.env.example` and `docker-compose.yml`, as planned. Beyond the plan: `routes` moved out of `page` in the module type (and in Evals' declaration), which was the gap fixed in stage 20; a line in the `Dockerfile` so the media folder belongs to `node`; and ignore-file entries. | Yes, with the one recorded gap |
| Idea to still, median | 30 s or less | Not measured: no real still has been made. | Open |
| Animate to a clip that plays, median | 5 min or less | Not measured: no real clip has been made. | Open |
| Approved clips that end as `video_ready` | 90% or more | Not measured, for the same reason. | Open |
| Video jobs submitted without an Animate click | 0 | 0 in every scenario; a clip waits at `still_ready` until Animate is sent. | Yes |
| Recorded cost of one clip with two stills, at 5 s and 720p | $0.70 or less | $0.581 at the mock's prices. Real prices are not measured. | Open |

**Skipped tests**

- **SMOKE-6 (one real clip).** It spends real money, so it waits for the owner's say-so: `RUN_SMOKE=1 RUN_VIDEO_SMOKE=1 pnpm test:e2e --grep SMOKE-6`. Until it runs, the real image and video adapters are covered only by unit tests against OpenRouter's documented request and response shapes.

**Known issues**

1. **No real still or clip has been made.** Four success metrics are open for that reason, and the README has no screenshot of the Video page.
2. **Chat's canvas imports the diagram editor directly.** MOD8 says Chat reaches Diagrams "through its declaration". The server side does. The browser side uses a declared import, by the owner's choice (DECISIONS #89). The boundary test allows exactly the declared links.
3. **A video model priced other than by the second has no estimate**, so the page cannot show its price, and the cap stops it only once recorded spend reaches the cap.
4. **A module is switched on or off at startup only.** Changing `DISABLED_MODULES` needs a restart, as the PRD specifies.
5. `docs/DECISIONS.md`, `docs/KIT_FEEDBACK.md` and `docs/VERIFICATION.md` are not formatted with Prettier. `pnpm format:check` covers `src` and `e2e` only.
6. The known issues of v1.3 (the estimate for a model that fails often, polling for progress) are unchanged.

**To use v1.4 on the owner's stack:** `docker compose up -d --build`. The one new migration, `0003_video_clips`, adds the Video tables at startup and changes no existing table. Compose creates the new `media` volume. This was not run on the owner's stack. Video needs `OPENROUTER_API_KEY`; without it the page lists what is missing.

## Stage 24 — Usage engine (2026-12-14)

**Built.** The Usage module (`src/modules/usage/`), without its page: the fifth entry in the module list, switchable with `DISABLED_MODULES=usage`, using no other module and owning no table. It reads the owner's OpenRouter account through one `Account` interface with two implementations: the real client (three GET requests: `/key` with the app key, `/credits` and `/activity` with the management key) and the scripted mock account of `docs/E2E_TESTS.md` §8.4, which stands in while `MOCK_LLM=1` and never fetches. On top of it: the sums (30 zero-filled UTC days, models across days and providers, totals, the balance level and how long it lasts), a reader that keeps each endpoint's answer for 60 seconds with one call in flight, and the routes `GET /api/usage`, `POST /api/usage/refresh`, `POST /api/test/usage/account` and `GET /api/test/usage/calls`. Two settings were added to `src/lib/env.ts` and `.env.example`: `OPENROUTER_MANAGER_KEY` and `LOW_BALANCE_USD`.

**Commands.**

| Command | Result |
| --- | --- |
| `pnpm format:check` | clean |
| `pnpm typecheck` | clean |
| `pnpm test` | 564 passed in 48 files (68 new: the client, the sums, the reader, the mock account, the env settings) |
| `pnpm test:e2e --grep @stage24` (fresh dev server, throwaway Postgres) | 4 passed (21.8 s), first run |
| `pnpm test:e2e --grep-invert @stage25` (stages 0 to 24, fresh dev server, throwaway Postgres) | 89 passed (5.8 min) |
| `MODULES_OFF=1 pnpm test:e2e` (E2E-68 and E2E-91, `DISABLED_MODULES=evals,video,usage`) | 2 passed (22.4 s) |

The E2E runs were made before the last two unit assertions and the `.env.example` lines were added; no application code changed after them. No spec file was edited in this stage (`git status e2e docs/E2E_TESTS.md docs/PRD.md` is empty).

**Walked with the `playwright-headless` MCP server** (dev server on port 3456, `MOCK_LLM=1`; the API was called with `fetch` from the open page, since this stage has no page of its own):

| Scenario | Result | Observed |
| --- | --- | --- |
| E2E-87 the key's numbers | pass | `/api/modules` lists `usage`: no page, switchable, enabled, no tools and no artifact kinds. `GET /api/usage` is 200; the key has the label `sk-or-v1-moc...key`, spend 0.42 / 3.1 / 9.87 / 41.5, no limit, free requests 12 of 1000, no expiry. With `no-management-key` the balance and the activity are `{ status: "setup" }`, the key is still read, and only the key call was made (calls 2, 1, 1). With `key-limit` the limit is 20 with 10.13 left, `monthly`, and the expiry is `2027-06-30T00:00:00.000Z`. An unknown script and a missing body are refused with 400 and the list of scripts. |
| E2E-88 the balance and the 30 days | pass | Bought 50, used 37.66, left 12.34, level `ok`, line 2, 24 days. The range runs from day 30 to day 1 in 30 entries, oldest first. Days 1, 3 and 7 have 0.3; days 2 and 5 have 1; days 10 and 20 have 0.25; days 8 and 30 have 0; the days add up to 4. Models in order: `mock/alpha` 2.1 (70 requests, 70,000 and 14,000 tokens), `mock/video` 1.4 (2 requests, no tokens), `mock/beta` 0.5 (10 requests, 10,000 and 2,000). Total 4, 82 requests, 80,000 and 16,000. `low-balance`: 1.5 left, `low`, 3 days. `negative-balance`: -0.25, `empty`, no days. `quiet`: no models, every day 0, total 0, balance still 12.34 and no days. |
| E2E-89 each section fails on its own | pass | `management-forbidden`: key read, balance and activity `no_permission`. `key-rejected`: key `key_rejected`, the other two read. `rate-limited`: activity `rate_limited`, the other two read. `unreachable`: all three `unreachable`. Every response was 200, every failed section had a time, and no message contained `sk-or-`. The messages are in plain words, for example "OpenRouter rejected the app key. Check OPENROUTER_API_KEY." |
| E2E-90 the cache and refresh | pass | Calls after reset 0, 0, 0; after the first `GET` 1, 1, 1; after the second 1, 1, 1 with the same three times; after `POST /api/usage/refresh` 2, 2, 2 with later times; after `no-management-key` and a `GET` 3, 2, 2; after `default` and a `GET` 4, 3, 3; after reset 0, 0, 0. `GET /api/usage/refresh` is 405. |
| E2E-91 Usage switched off | pass | A second dev server with `DISABLED_MODULES=evals,video,usage`: `usage` is listed as not enabled, the sidebar has no module link, and `/usage`, `/api/usage`, `POST /api/usage/refresh`, `/api/test/usage/calls` and `POST /api/test/usage/account` all answer 404. `POST /api/test/reset` and `/api/health` answer 200. |

**The real account, by hand.** A dev server was started with `MOCK_LLM=0` and with the management key copied from the owner's Windows system variable into the server's environment under its lowercase name, `openrouter_manager_key`. Neither key was printed or written anywhere. `GET /api/usage` answered 200 with all three sections read: the key's masked label, its four spend windows, a limit and an expiry date; the balance, equal to credits bought less credits used; and 30 days with six models. The response text contained neither the management key nor its first 12 characters. This shows that the lowercase Windows name is read as `OPENROUTER_MANAGER_KEY`, and that OpenRouter's answers have the shape the client expects. The amounts are the owner's and are not recorded here.

**Not run in this stage.** The `@smoke` suite (SMOKE-7 needs the page of stage 25 to be worth running once); it runs in final acceptance.

**Defects found and fixed.** None. Two older unit tests got new expectations because they describe the module list: it now has five modules, and `usage` declares no link to another module.

**Surprises.** The key the app uses is one of several on the account: its total spend is a small part of the account's used credits. The 30 days are therefore the whole account's, on every key, while the key section is this app's key alone. The page of stage 25 says so in each section (DECISIONS #105).

## Stage 25 — Usage page (2026-12-14)

**Built.** The page at `/usage`, with its entry in the sidebar (`usage-link`). It opens with the report the server read and has three sections: the balance (the figure, credits bought and used, how long it lasts, and the low-balance and used-up warnings), this app's key (spend today, this week, this month and in all, the limit, free-model requests and the expiry), and the last 30 days (a bar for each day drawn as plain SVG, the same days as a table, and the spend by model with totals). Each section shows when it was read, or what went wrong in plain words. Without a management key, one note stands in for the balance and the 30 days and says where to create the key and which variable to set. Refresh reads everything again. Docker Compose passes `OPENROUTER_MANAGER_KEY` into the container. The README and `CLAUDE.md` name the fifth module.

**Commands.**

| Command | Result |
| --- | --- |
| `pnpm format:check` | clean |
| `pnpm typecheck` | clean |
| `pnpm test` | 593 passed in 49 files (29 new: the money, date and axis formats) |
| `pnpm test:e2e --grep "@stage24\|@stage25"` (fresh dev server, throwaway Postgres) | 9 passed (24.8 s), first run |
| `pnpm test:e2e` (stages 0 to 25, fresh dev server, throwaway Postgres) | 94 passed (5.9 min) |
| `MODULES_OFF=1 pnpm test:e2e` (E2E-68 and E2E-91, `DISABLED_MODULES=evals,video,usage`) | 2 passed (21.9 s) |

No spec file was edited in this stage or the one before it (`git status e2e docs/E2E_TESTS.md docs/PRD.md` is empty).

**The chart's colour** was checked with the palette validator of the chart guidelines, against both page surfaces: light `#284cac` on `#ffffff` and dark `#688fe8` on `#0d1014` pass the lightness band, the chroma floor and 3:1 contrast. The app's own dark primary (`#7ca2f6`) failed the lightness band, so the dark bar is one step darker.

**Walked with the `playwright-headless` MCP server** (dev server on port 3456, `MOCK_LLM=1`):

| Scenario | Result | Observed |
| --- | --- | --- |
| E2E-92 the page | pass | `/api/modules` gives `usage` the page `/usage`. Clicking `usage-link` on `/` opens `/usage`; the link has `data-module-id` `usage`, and the page has one `h1`, "Usage". `usage-balance` is `ok` with `data-usd` 12.34 and shows $12.34; bought $50.00, used $37.66; "Lasts about 24 days at the pace of the last 7 days" with `data-days` 24. No warning and no setup note. The key's label is `sk-or-v1-moc...key`; today $0.420, this week $3.10, this month $9.87, all time $41.50; "No limit"; "12 of 1,000 used today"; no expiry. Three "Read at" times, one in each section, 11 seconds old. |
| E2E-93 the 30 days | pass | 30 bars from day 30 to day 1; the last has `data-usd` 0.3 and day 2 has 1. Rows in order: `mock/alpha` $2.10, 70 requests, 70,000 and 14,000 tokens; `mock/video` $1.40, 2; `mock/beta` $0.500, 10. The total row shows $4.00, 82, 80,000 and 16,000. After `quiet` and Refresh: "Nothing was used in these 30 days.", no rows, no line about how long the balance lasts, and the balance still 12.34. The Refresh button was disabled while it read. |
| E2E-94 without a management key | pass | The setup note is shown and contains `OPENROUTER_MANAGER_KEY` and `openrouter.ai/settings/management-keys`. There is no balance section, no 30-day section and no warning; the key section still shows today's 0.42 and its own "Read at". After `default` and Refresh the note is gone and the balance is 12.34. |
| E2E-95 a low balance, and the key's limit | pass | `low-balance`: the warning has `data-level` `low` and `role` `status` ("Your balance is low. Less than $2.00 is left…"), the balance is $1.50 and lasts about 3 days. `negative-balance`: the warning has `data-level` `empty` and `role` `alert` ("Your credit is used up…"), the figure is -$0.250 and nothing is said about days. `key-limit`: no warning; the limit reads "$10.13 left of $20.00, resets monthly" with `data-usd` 20 and `data-remaining` 10.13; the key expires "Jun 30, 2027". |
| E2E-96 errors and Refresh | pass | With `management-forbidden`, opening the page made one call to each endpoint (7, 6, 6 to 8, 7, 7). The balance and the 30 days each show "OpenRouter did not let this key read the account…" with code `no_permission` and "Tried at"; the key section still shows its numbers. A reload made no call. With `unreachable`, a click on Refresh made one more call each (9, 8, 8), all three sections show "OpenRouter did not answer. Check the connection, then try Refresh.", and the button was enabled again. With `default`, Refresh cleared every error, the balance is 12.34, and the key's time is later than before. |

**Also checked by hand.** Hovering a bar shows its amount and date above it ("$1.00 Dec 10"). With the keyboard, the chart is one tab stop: the arrow keys, Home and End move between days, the amount follows the focus and goes when the focus leaves. The table under the chart lists the same 30 days, newest first. In dark mode the page, the warning and the chart read well. At a window 760px wide nothing scrolls sideways and the text keeps its size. The browser console showed no error on the page.

**Not run in this stage.** The `@smoke` suite and the container; both are in final acceptance.

**Defects found and fixed.** One, before any E2E run: an edit script dropped the dollar sign from the money format, and nine unit tests failed and named it (KIT_FEEDBACK #88). One design gap: the format rule had no answer for zero or for a charge below a tenth of a cent (DECISIONS #110).

**Surprises.** All five page scenarios passed on the first run. The app's sidebar marks no module link as the current page, on Evals and Video as on Usage; that is the shell's, and was left as it is.

## v1.5 final acceptance (2026-12-14)

As for v1.4, the container under test ran as a second Compose project (`docker compose -p canvas-accept`, with an override file that sets the mock model and the settings the mock suite pins) on its own volumes, on port 3460. It was removed afterwards with `down -v --rmi local`, and the throwaway Postgres of the dev-server runs was stopped. The owner's containers, the image `canvas-chat-app:latest` and the volume `canvas-chat_pgdata` were not started, rebuilt or changed.

| Step | Result |
| --- | --- |
| `pnpm format:check` / `pnpm typecheck` / `pnpm test` | clean / clean / **593 unit tests passed** in 49 files |
| `pnpm test:e2e` (dev server, mock model, throwaway Postgres) | **94 passed / 0 failed** (5.9 min) |
| `MODULES_OFF=1 pnpm test:e2e` (dev server, Evals, Video and Usage switched off) | **2 passed** (E2E-68 and E2E-91, 21.9 s) |
| `docker compose -p canvas-accept … up -d --build`, then `/api/health` | 200 `{"status":"ok","db":"ok"}` on fresh volumes. The app runs as `node`. |
| The management key in the container | Set, 73 characters long. It was passed in by the new line in `docker-compose.yml` from the owner's Windows system variable, whose name is in lowercase. Only its presence and length were read. |
| `BASE_URL=http://127.0.0.1:3460 pnpm test:e2e` (container) | **94 passed / 0 failed** (4.8 min) |
| The same container restarted with `DISABLED_MODULES=evals,video,usage`, then `MODULES_OFF=1 BASE_URL=… pnpm test:e2e` | **2 passed** (E2E-68 and E2E-91, 2.6 s) |
| MCP walkthrough on the container | **E2E-87 to E2E-96: 10 pass / 0 fail** (details below), plus a spot check of the older flows |
| `RUN_SMOKE=1 MOCK_LLM=0 pnpm test:e2e --grep @smoke` (real model and real account, dev server, throwaway Postgres) | **6 passed, 1 skipped** (39.7 s). SMOKE-1 to SMOKE-5 and SMOKE-7 pass. SMOKE-6 was not run (see below). |

That is all 96 scenarios (E2E-01 to E2E-96) on the dev server and on the production build.

**MCP walkthrough on the container**

The engine scenarios of stage 24 have no page of their own, so they were walked with requests made from the page, as their specs do. The page scenarios of stage 25 were walked through the page.

- E2E-87: `/api/modules` lists `usage` with the name "Usage", the page `/usage`, switchable, no tools and no kinds. The key section has the label `sk-or-v1-moc...key`, spend 0.42, 3.1, 9.87 and 41.5, no limit, 12 of 1000 free requests and no expiry. Without a management key the balance and the 30 days are `setup` and only the key endpoint is called. With `key-limit` the limit is $20 with $10.13 left, monthly, and the key expires on 2027-06-30. An unknown script is refused with 400. Pass.
- E2E-88: bought 50, used 37.66, remaining 12.34, level `ok`, 24 days. The 30 days run from day 30 to day 1; days 1, 2, 5, 8, 10, 20 and 30 hold 0.3, 1, 1, 0, 0.25, 0.25 and 0. The models are `mock/alpha` 2.1, `mock/video` 1.4 and `mock/beta` 0.5, and the total is 4 over 82 requests. `low-balance` gives 1.5, `low`, 3 days; `negative-balance` gives -0.25, `empty`, no days; `quiet` gives 12.34 with no models and no days. Pass.
- E2E-89: every answer is 200. `management-forbidden` gives `no_permission` for the balance and the 30 days with the key section `ok`; `key-rejected` gives `key_rejected` for the key only; `rate-limited` gives `rate_limited` for the 30 days only; `unreachable` gives `unreachable` for all three. No message contains `sk-or-`. Pass.
- E2E-90: the calls to the three endpoints went 0, 0, 0; then 1, 1, 1 after the first read; unchanged after a second read, with the same read times; 2, 2, 2 after a refresh, with a later time; 3, 2, 2 after a change to `no-management-key`; 4, 3, 3 after a change back; and 0, 0, 0 after the reset. Pass.
- E2E-91: with the three modules off, `/api/modules` shows `usage` as not enabled, the sidebar reads New chat, Search chats, Settings, and `/usage`, `/api/usage`, the refresh, and both test routes answer 404. The reset and the health check answer 200. Pass.
- E2E-92: clicking `usage-link` on `/` opened `/usage` with one `h1`, "Usage". The balance is $12.34 with $50.00 bought, $37.66 used and "Lasts about 24 days at the pace of the last 7 days." No warning and no setup note. The key section shows $0.420, $3.10, $9.87 and $41.50, "No limit" and 12 of 1,000. Each of the three sections has a "Read at" time. Pass.
- E2E-93: 30 bars from day 30 to day 1; the last holds 0.3 and day 2 holds 1. The rows are `mock/alpha` $2.10, 70, 70,000 and 14,000; `mock/video` $1.40, 2; `mock/beta` $0.500, 10; the total row is $4.00, 82, 80,000 and 16,000. After `quiet` and Refresh: "Nothing was used in these 30 days.", no rows and no line about days. The Refresh button was disabled while it read. Pass.
- E2E-94: with `no-management-key` the setup note names `OPENROUTER_MANAGER_KEY` and `openrouter.ai/settings/management-keys`; there is no balance section, no 30-day section and no warning, and the key section still shows today's 0.42. After `default` and Refresh the note is gone and the balance is 12.34. Pass.
- E2E-95: `low-balance` shows the warning at level `low` with 1.5 and 3 days. `negative-balance` shows it at level `empty` with -$0.250 and no line about days. `key-limit` shows no warning, "$10.13 left of $20.00, resets monthly" and "Jun 30, 2027". Pass.
- E2E-96: with `management-forbidden`, opening the page made one call to each endpoint (7, 6, 6 to 8, 7, 7); the balance and the 30 days show the permission message and the key section its numbers. A reload made no call. With `unreachable`, a click on Refresh made one call each (9, 8, 8), all three sections show `unreachable`, and the button was enabled again. With `default`, Refresh cleared the errors, the balance is 12.34 and the key's time is later. Pass.
- The chart on the production build: the arrow keys move between days, the amount follows the focus ("$1.00 Dec 13"), and the table under the chart has 30 rows.
- Older flows: "Write a document about coffee" made "Coffee Guide" with "Use fresh beans." in the editor and one reply. "Draw a login flowchart" opened the diagram editor with the card "Login Flow". `/evals` and `/video` answer 200. The sidebar links are Evals, Video and Usage. Pass.

**The real account, by hand** (dev server, real model, both keys; the amounts are the owner's and are not recorded here)

- `/usage` answered 200 with all three sections read: the balance, the key (it has a limit and an expiry) and 30 days with a table of models. A real refresh, three calls to OpenRouter, took 0.15 to 0.2 s.
- Neither the page's HTML nor the refresh answer contains the management key or its first 12 characters. SMOKE-7 asserts the same of `/api/usage` for both keys.
- The page looks right with real data: a wide range of amounts, model rows with zero tokens (the video models' rows) and a long runway all read well.

**PRD success metrics (Addendum E)**

| Metric | Target | Measured | Met |
| --- | --- | --- | --- |
| The balance on the page against openrouter.ai at the same moment | The same, to the cent | For the owner, after hand-over. What was checked: the balance is bought minus used as OpenRouter reports them (SMOKE-7). | Open |
| Calls to OpenRouter for one page open | Three or fewer, and none on a reload within 60 seconds | Three, one to each endpoint, and none on a reload (E2E-90, E2E-96). Other pages make none: after a chat page with the Usage link in view, the counts had not moved. | Yes |
| Responses to the browser that contain a key | 0 | 0. The API answers, the page's HTML and every error message were checked, with the mock and with the real keys. The label shown is the masked one OpenRouter itself returns. | Yes |
| Files outside `src/modules/usage/` that the module needs | Route files, the module list, the env file, `.env.example`, one line in Compose | As planned: 7 route files, `src/modules/index.ts`, `src/lib/env.ts`, `.env.example`, `docker-compose.yml`. Beyond the plan, recorded as a gap: three test files that name every module or setting (`src/modules/structure.test.ts`, `src/modules/modules.test.ts`, `src/lib/env.test.ts`), `playwright.config.ts` (the settings the mock suite pins, and the list of modules the switched-off run turns off), and the module lists in `README.md` and `CLAUDE.md`. No shell or core source file other than `env.ts` changed. | Mostly |
| Existing behaviour changed | None: every existing scenario passes with no spec edited | E2E-01 to E2E-86 pass on the dev server and on the container. No existing spec file was edited: `e2e/smoke.spec.ts` gained SMOKE-7 and lost nothing, and the other changes under `e2e/` are new files. | Yes |

**Skipped tests**

- **SMOKE-6 (one real clip).** Unchanged from v1.4: it spends real money, so it waits for the owner's say-so (`RUN_SMOKE=1 RUN_VIDEO_SMOKE=1 pnpm test:e2e --grep SMOKE-6`).

**Known issues**

1. **The 30 days cover the whole account, and the key section covers this app's key.** The owner's account has more than one key, so the two differ. The page says which is which. It does not show this app's share of the 30 days: the activity rows the module reads are by day, model and provider, not by key.
2. **Today is not in the 30 days.** OpenRouter reports completed UTC days only. Today's spend is in the key section.
3. **"How long it lasts" is a rough guide.** It divides the balance by the average of the last 7 completed days, so a quiet week gives a very long answer and one large clip a short one.
4. **Numbers are up to 60 seconds old** unless Refresh is pressed, by design, to stay well inside OpenRouter's limits.
5. **The sidebar does not mark the current page**, for any module. That is the shell's behaviour from before this version.
6. **A system variable set while a terminal is open is not seen by it.** The management key was added as a Windows system variable; a terminal opened before that, and anything started from it, does not have it.
7. The known issues of v1.4 are unchanged.

**To use v1.5 on the owner's stack:** open a new terminal (so it has the system variable) and run `docker compose up -d --build`. There is no migration: Usage has no tables. Without the management key the page still shows this app's key and explains how to add the rest. This was not run on the owner's stack.

## v1.5 on the owner's stack (2026-12-14)

The owner asked for their own stack to be rebuilt and started. This section replaces the last paragraph of the section above, which said it had not been run there and that there was no migration: the owner's database was two migrations behind.

| Step | Result |
| --- | --- |
| The stack before | Both containers stopped; the image was a day old; the database had 2 of 4 migrations applied. |
| The pending migrations, read first | `0002_eval_runs` and `0003_video_clips` only create tables and indexes. They alter no existing table. |
| `docker compose up -d postgres`, then `pg_dump -Fc` | A 75 KB dump with 6 tables of data, copied to `.backups/` in the project (ignored by git through the local exclude file) and checked with `pg_restore -l`. |
| Row counts of every table, before | Written down for the comparison below. |
| `docker compose up -d --build` | The image built and the `media` volume was created. The app container did **not** start: `Ports are not available: exposing port TCP 127.0.0.1:3000 … forbidden by its access permissions`. Windows had reserved ports 2596 to 3295 that day (`netsh interface ipv4 show excludedportrange protocol=tcp`). |
| `PORT=3300 docker compose up -d` | The app started on `http://127.0.0.1:3300`. `/api/health` answers 200 `{"status":"ok","db":"ok"}`. Nothing in `.env` or `docker-compose.yml` was changed for this. |
| Row counts of every table, after | Every existing table has the same number of rows as before. The migration table went from 2 to 4, and the five new tables are empty. The app lists the same chats. |
| The container | Runs as `node`; the media volume is writable; both keys are set (checked by presence and length); the mock model is off, and the test routes answer 404. |
| The app | `/api/modules` lists chat, diagrams, evals, video and usage, all on. `/`, `/usage`, `/evals` and `/video` answer 200. `/api/usage` has all three sections read from the real account, 30 days, and a balance that is bought minus used. Neither the API answer nor the page's HTML contains the management key. |

**Known issue.** The port is set by the command, not by a file. A plain `docker compose up -d` goes back to port 3000 and fails for as long as Windows keeps that port reserved. Either start it with `PORT=3300`, or put `PORT=3300` in `.env`.

## Fix after v1.5 — the Usage page scrolled as a whole (2026-12-14)

**Found** while recording a narrated demo of the app (a Playwright recording of the mock copy, with a voice-over; the scripts are in the git-ignored `.demo/` folder). On `/usage`, scrolling with the mouse wheel to the end of the page moved the whole document up by about 240px, sidebar included, and left an empty band at the bottom.

**Cause.** The two tables on the page have a caption for screen readers (`sr-only`, which is absolutely positioned). Nothing between a caption and the document was positioned, so each caption was placed against the document, below the fold, and the document became taller than the window: 959px in a 720px window.

**Fix.** The page's scrolling frame is now `relative` (`src/modules/usage/components/shell.tsx`), so the captions are placed inside it. One class; no behaviour or selector changed.

| Command | Result |
| --- | --- |
| `pnpm format:check` / `pnpm typecheck` / `pnpm test` | clean / clean / 593 passed in 49 files |
| A probe of `/usage`, `/evals`, `/video` and `/settings` at 1280 × 720: the document's height against the window's | Before: `/usage` 959 of 720, the others 720 of 720. After, on the rebuilt container: all four 720 of 720. |
| `BASE_URL=http://127.0.0.1:3460 pnpm test:e2e` on the rebuilt container | 94 passed (4.8 min) |
| The demo recorded again on the rebuilt container | The Usage scene scrolls to the table of models with the sidebar in place. |

**Why the checks of stage 25 missed it.** The scenarios read the page and click on it; none scrolls with the wheel. The hand walk checked for sideways overflow at a narrow window, not for the document's height.

**Not done.** The owner's own stack was rebuilt before this fix and still has the fault until it is built again. No scenario was added to `docs/E2E_TESTS.md` for it: that is a change to the contract, for the owner to decide.

## The scrolling fix on the owner's stack (2026-12-14)

The owner asked for their stack to be built again so that it has the fix above. This replaces the "Not done" note of that section.

| Step | Result |
| --- | --- |
| Before | The stack was running on port 3300. All 4 migrations were applied, so none was pending. A new `pg_dump` (11 tables with data) went to `.backups/`, and the rows of every table were counted. |
| `PORT=3300 docker compose up -d --build`, with the management key passed in from the system variable | The app container was rebuilt and restarted; the database container was left running. `/api/health` answers 200 `{"status":"ok","db":"ok"}`. |
| `/usage` at 1280 × 720, after the numbers have arrived | All three sections read from the real account, with 30 days. The document is 720 of 720 high and both captions are placed inside the page's frame. After wheel-scrolling to the end of the page the document has moved by 0px, the sidebar is where it was, and the total row is on screen. |
| Row counts, after | The same in all 11 tables. The app lists the same chats. |
| The container and the pages | Runs as `node`; both keys set (by presence and length); the mock model is off and the test reset route answers 404. `/`, `/usage`, `/evals` and `/video` answer 200. |

**One measurement that did not count.** A first probe of the old build on this stack read 720 of 720, because it measured before the page's numbers had arrived. The fault was measured (959 of 720) on the mock copy of the same build, not on this stack. The probe now waits for the key section before it measures.

## Stage 26 — Tracker engine (2026-12-21)

**Built.** The Workflow module (`src/modules/workflow/`), without GitHub and without its page: the sixth entry in the module list, switchable with `DISABLED_MODULES=workflow`, using no other module. Four tables in its own `schema.ts` and one migration, `0004_workflow_tracker`: projects, features, an append-only event log and misses. Pure functions, each with unit tests: the path and key rules (`convention.ts`), the ingest body and the stage and feature of an event (`events.ts`), the state and sentence of each stage from events and misses (`states.ts`), a card's column (`column.ts`), the loop metrics (`metrics.ts`) and the board (`board.ts`). Nine route files under `/api/workflow/` wire them up: projects, features, the ingest endpoint, the event list, the board and misses.

**Commands.**

| Command | Result |
| --- | --- |
| `pnpm test:e2e --grep "@stage2[6-9]"`, before any feature code | 15 failed, as they should: every Workflow address answered 404 |
| `pnpm format:check` | clean, after `pnpm format` re-laid 26 files. Three of them are committed specs (`e2e/stage26.spec.ts`, `e2e/stage28.spec.ts`, `e2e/workflow-helpers.ts`): layout only, checked by comparing each file with its committed version after removing white space, commas and brackets |
| `pnpm typecheck` | clean |
| `pnpm test` | 740 passed in 55 files for this stage's files (176 new). The working tree also held stage 27 files written while the review ran; with them 875 passed in 61 files |
| `pnpm test:e2e --grep @stage26` (fresh dev server, throwaway Postgres) | 3 passed, first run; 3 passed again after the review's fixes (32.3 s) |
| `pnpm test:e2e --grep-invert "@stage2[789]\|@smoke\|@modules-off"` (stages 0 to 26, throwaway Postgres) | 97 passed (6.0 min), before the review's fixes |
| `MODULES_OFF=1 pnpm test:e2e` (E2E-68, E2E-91 and E2E-100, `DISABLED_MODULES=evals,video,usage,workflow`) | 3 passed; 3 passed again after the review's fixes (31.2 s) |

The run of stages 0 to 26 was made before the review's fixes. Those fixes are in the Workflow module only, and the stage 26 scenarios and the switched-off run were repeated after them. The whole suite runs again at stage 27. No assertion of a spec was edited in this stage.

**Walked with the `playwright-headless` MCP server** (dev server on port 3456, `MOCK_LLM=1`, throwaway Postgres; the API was called with `fetch` from the open page, since this stage has no page):

| Scenario | Result | Observed |
| --- | --- | --- |
| E2E-97 projects and features | pass | `/api/modules` lists `workflow`: no page, switchable, enabled, no tools and no artifact kinds; the sidebar has no `workflow-link`. The list is empty. Adding `mock/elsewhere` answers 201 with key `elsewhere`, `CLAUDE.md`, `.github/workflows/ci.yml` and two nulls. No name, `not a repo`, a URL and the key `Has Spaces` answer 400, each with one sentence; the same body again answers 409 with `code` `exists`, and the list still has one. `csv-export` gets every default from its key; `v1.6-workflow` comes back as sent. `Bad Key`, six test paths, `/etc/passwd`, `../secrets.md` and `C:\specs\x.md` answer 400; `csv-export` again 409. The board has both features in order, eight stages named in order, all `not_started`, nothing reported, no evidence, column 1, `live` empty and `github` `setup`. The `PATCH` shows on the board. Deleting the feature and then the project answers 204; the board then answers 404, as do a board, a feature and a miss with an unknown id. |
| E2E-98 events and reported stages | pass | The event on `main` leaves the feature untouched and is listed with `feature` null and stage 2. Then, event by event on `csv-export`: column 1 with stage 1 reported, column 2, column 3, column 4, column 5 after `Bash` with stage 5; `README.md` changes nothing; `docs/LESSONS.md` reports stage 7 and the column stays 5. The sentence of stage 1 reads "1 event reported work on this stage, the latest just now, and GitHub has not confirmed it." `live.active` is true, `live.last` is the lessons edit with `stageName` `Close loop`, and `recent` holds eight. The list has the eight newest first, the `README.md` event with stage null and feature `csv-export`; `?limit=3` returns three. The sent time `2026-01-02T03:04:05.000Z` is kept. The feature `later`, added after its event, shows stage 4 reported and column 4. Every refused body answers 400 (the extra fields with "An event holds project, tool, branch, path, stage and at, and no other field."), `nope` 404, the 5,000-byte body 413, and the count of events did not change. `DELETE` and `PUT` on the ingest address and `DELETE` on the list answer 405. |
| E2E-99 misses and metrics | pass | After "Write a document about coffee" in a chat: the empty metrics are `misses` 0 with three nulls, eight zero rows and no most-missed stage. The first miss comes back trimmed; stage 7 of `one` is `waiting` ("1 of 1 miss has no pull request yet."), `attention.waiting` is 1 and the column is still 1. With `pr` 12 the stage is `reported` and the miss is `unknown` with the link `https://github.com/mock/elsewhere/pull/12`. Three misses give 2 for stage 5 and 1 for stage 3, most missed 5; a fourth makes it a tie, and the earlier stage 3 wins. The seven bad bodies answer 400 and the unknown feature 404. After the delete the count is 3. One conversation was listed before the reset; after it the projects and the conversations are both empty. |
| E2E-100 Workflow switched off | pass | A second dev server with `DISABLED_MODULES=evals,video,usage,workflow` (Next allows one dev server for a folder, so the first was stopped): `workflow` is listed and not enabled, the sidebar shows only `settings-link`, and `GET /workflow`, `GET` and `POST /api/workflow/projects`, `POST /api/workflow/events`, `GET /api/test/workflow/calls` and `POST /api/test/workflow/github` all answer 404. `POST /api/test/reset` answers 200. |

**Reviewed by a fresh subagent.** It was given the staged diff of this stage (39 files), Addendum F and §9, and asked for correctness only. It ran `pnpm typecheck` and the unit tests, read Next's own source for the methods a route file does not export, and reported no serious defect and four low ones. All four were fixed or recorded:

| Finding | What was done |
| --- | --- |
| An event whose `project` holds a null character, or whose `at` is the year 0 or past the year 9999, passed the body check and would have failed in Postgres with a 500 | Fixed: both are refused with 400, with unit tests (DECISIONS #133) |
| `OPTIONS` on the two event addresses was answered by Next with 204 and a list of methods, also while the module is off | Fixed on those two addresses, where §9.2 asks for 405: `OPTIONS` is now one of the module's own handlers. Checked on a switched-off server: `OPTIONS`, `HEAD`, `GET` and `PUT` on both answer 404. For the other addresses it is recorded as a limit that every module shares (DECISIONS #132) |
| The repository name could be `.` or `..`, which in a link or a GitHub address points somewhere else | Fixed: refused with 400, with unit tests |
| With two features on one branch, an event went to one of them by a rule the contract does not state | Changed and recorded: an event on a shared branch now counts for every feature on it, each by its own paths (DECISIONS #131) |

It also noted that a `PATCH` to an unknown id with a bad body answered 400 where a `POST` answers 404. The three `PATCH` handlers now look the row up first.

**Defects found and fixed.** Besides the review's: two unit tests about the module list got new expectations (six modules; `workflow` declares no link), as at stage 24.

**Surprises.**
- Next 16 refuses a second `next dev` in the same folder and names the first one's address. The walkthrough of the switched-off scenario therefore needs the first server stopped.
- `pnpm format:check` is not in CLAUDE.md's list of commands for a stage. It was run late and found 26 files to lay out again, three of them specs committed two commits earlier.
- The review ran on a tree that kept moving. Staging the stage's files gave it a fixed diff (`git diff --cached`) while new stage 27 files were written beside it.

## Stage 27 — GitHub facts (2026-12-21)

**Built.** What GitHub says, and the states it decides. A client that sends GET requests only (`github/rest.ts`), behind one interface (`github/client.ts`) that the scripted fake also implements (`github/mock.ts`, scripts S57 to S64, repository `mock/tracked`). One read of a project (`facts.ts`): the default branch, the instruction file, the CI workflow, the upkeep job's scheduled runs and, for each feature, its spec, its pull request, its branch, the first commits of its tests and its implementation, their order, the check runs of its latest commit and its reviews. Pure functions turn those facts into a verdict for each stage (`verdicts.ts`), and `states.ts` puts a verdict before the events: GitHub decides whenever it has something to say. What was read is kept for 60 seconds for each project (`keep.ts`), failures included, with one read in flight; the strip's read (`…/live`) never calls GitHub. Two more routes (`…/refresh`, `…/live`) and two test-only ones (`/api/test/workflow/github`, `/api/test/workflow/calls`). Two settings in `env.ts`: `GITHUB_TOKEN` (optional) and `UPKEEP_MAX_AGE_DAYS` (default 8).

**Commands.**

| Command | Result |
| --- | --- |
| `pnpm format:check` | clean, before and after the review's fixes |
| `pnpm typecheck` | clean, before and after the review's fixes |
| `pnpm test` | 895 passed in 61 files before the review. After its fixes: 924 passed in 61 files for this stage's files (184 new since stage 26). The working tree also held the stage 29 reporter and its 12 tests, written while the review ran; with them 936 passed in 62 files |
| `pnpm test:e2e --grep "@stage2[67]"` (fresh dev server, throwaway Postgres) | 7 passed, first run (35.5 s); 7 passed again after the review's fixes (36.8 s) |
| `pnpm test:e2e --grep-invert "@stage2[89]\|@smoke\|@modules-off"` (stages 0 to 27, throwaway Postgres) | 101 passed (6.1 min), before the review's fixes |
| `MODULES_OFF=1 pnpm test:e2e` (E2E-68, E2E-91 and E2E-100) | 3 passed (32.8 s); 3 passed again after the review's fixes (31.0 s) |
| `node writes-empty-keep.mjs` (a scratch script against the dev server, after the review's fixes) | Each of the eight writes made no call itself, the next board read called GitHub (11, 19 or 20 calls) and the one after it made none. An event made none and emptied nothing. A project removed and tracked again was read afresh |

The run of stages 0 to 27 was made before the review's fixes. The fixes are in the Workflow module only; the stage 26 and 27 scenarios and the switched-off run were repeated after them, and the whole suite runs again at stage 28. No assertion of a spec was edited in this stage.

**Walked with the `playwright-headless` MCP server** (dev server on port 3456, `MOCK_LLM=1`, throwaway Postgres; the API was called with `fetch` from the open page, since the page comes at stage 28):

| Scenario | Result | Observed |
| --- | --- | --- |
| E2E-101 verified stages and their evidence | pass | `github` is `ok` with a `readAt`, and the project's `defaultBranch` is `main`. `alpha` reads verified six times, not started, verified; it is merged, its `pr` is 1 with state `merged`, its column is 8 and nothing needs attention. Its links: the spec and `CLAUDE.md` under `/blob/main/`, the tests' first commit, pull request 1, the checks of `a900000`, pull request 1 again, the lessons file, and run 800. Stage 8 reads "…succeeded 2 days ago." `beta` reads verified five times, waiting, not started, verified, with pull request 2 open, column 6 and one gate waiting. Its stage 4: "`beta` is 3 commits ahead of `main`, the latest "stage 4: beta build", and pull request 2 from `beta` is open." An event with stage 6 leaves that stage `waiting`, with `reported` true there and nowhere else. The fake had been asked 19 times: the repository 1, files 4, first commits 4, comparisons 3, pull requests by branch 2, check runs 2, reviews 2, scheduled runs 1. |
| E2E-102 failed, waiting and missing gates | pass | `gamma` reads not started, verified, failed, verified, failed, failed, not started, verified, in column 6 with three failed. Its sentences name the commits, the failing check (`test`) and the reviewer. `delta` has stages 2 and 8 verified and the rest not started, column 1, no pull request. Events make `gamma`'s stage 1 `reported` ("…and `specs/gamma.md` is not on `main`.") and `delta`'s stage 4 `reported`, column 4. A marker that is not in the file leaves stage 1 not started and names the marker; changing it to one that is there verifies it. Misses: pull request 4 (merged) verifies stage 7 and closes the miss; adding pull request 5 (open) makes it waiting; pull request 6 (closed without merging) fails it, as does pull request 99, which is not on GitHub. The metrics count 2 misses, 1 closed, 1 rule, 0 tests. `alpha` goes from column 8 to 7 with an open miss, and back to 8 with stage 7 verified once the miss names pull request 4. |
| E2E-103 the token, and reads that fail | pass | With no token: `github` is `{status:"setup"}`, the default branch is null, `alpha` is all not started with no evidence, `delta`'s stage 4 is still reported, `closed` is null and the fake was asked nothing. A rejected token, a used-up rate limit and no answer each give `error` with the code, a `readAt` and one plain sentence; the reported stage stays and nothing is verified. `mock/elsewhere` gives `not_found`. An unknown script name answers 400 with the list of names. No answer anywhere holds `ghp_` or `github_pat_`. |
| E2E-104 the keep, Refresh and the strip's read | pass | 0 calls, then 19 for the first board. A second board: still 19, the same `readAt`. The strip's read: still 19, the same `readAt` and the same features. Refresh answers 200: 38 calls and a later `readAt`. A miss with pull request 5, then the board: 58, and `beta`'s stage 7 is waiting. After the script `moved-on`: the strip's read says `unread`, verifies nothing and adds no call; the board then shows `beta`'s stages 6 and 7 verified. `checks-running`: `beta`'s stage 5 is not started, "1 of 2 checks is still running on `b900000`: `test`."; an event makes it reported and adds no call. `upkeep-stale`: `alpha`'s stage 8 fails, "…was 20 days ago, more than the 8 days allowed." `unreachable` twice: the same answer, one read. After the reset every counter is 0. |

**The one real call.** Before this stage was recorded, the tracker's own client read this repository on GitHub once, with GET requests and no token: 15 calls for a read with two features, and 6 more to look at single answers. What the real data showed that the fake did not:

| Real answer | What it changed |
| --- | --- |
| The API version header `2026-03-10` is accepted | Nothing; it had been written from the documentation |
| `e2e` and `src` were first committed together, in "stage 0: skeleton…" | Nothing in the code. A feature whose paths are whole folders fails stage 3 here, truthfully. With its own files it verifies: `e2e/stage22.spec.ts` came before `src/modules/usage`. The steps for registering Canvas Chat say so |
| Work on the default branch has no branch ahead and no pull request, and this repository has no pull request at all | Stages 4 to 6 stay silent for it. Recorded as the repository's habit, with DECISIONS #130 |
| One spec file was fetched once for each feature that names it | A read now asks each question once: features that share a spec file or a path share the answer |
| `Link` headers point at `/repositories/<id>/…`, and a comparison sends one even for two identical refs | The last page's number is read from the header and the page is asked for at the client's own address. Nothing GitHub sends is followed as an address |
| A check run is named `test`; the workflow run of the same commit is named `CI` | The fallback for a token that may not read check runs shows workflow names. The sentence names whatever was read |
| A workflow with no scheduled run answers an empty list, a workflow file that is not there answers 404, and a folder asked for as a file answers a list | Three cases the client tells apart; each has a unit test |
| A read with no token costs about 15 of the 60 calls an hour GitHub allows | The page asks for a token and never calls without one, as the owner asked |

**Reviewed by a fresh subagent.** It was given the staged diff of this stage (32 files), Addendum F, §9 and ten decisions the build had made, and asked for correctness only. It ran `pnpm typecheck`, 365 unit tests and a probe script of its own, made no network request, and reported no blocking defect, one path that could show `verified` without the fact, and narrower ones. All were fixed or recorded:

| Finding | What was done |
| --- | --- |
| A commit with more than 100 check runs was judged on its first page, so a failure on the second was never seen | Fixed: every page of a commit's check runs and workflow runs is read. A list of more than 10 pages fails the read, so nothing is decided on a part of one |
| Only the first 100 reviews were read, and GitHub sends them oldest first, so the ones dropped were the latest | Fixed: every page is read |
| A pull request closed without merging, whose branch then moved on, had its old head read for stages 3 and 5 | Fixed: while the branch is still on GitHub, the branch speaks. A closed pull request's own head is read only once its branch is gone |
| A branch more than 100 commits ahead with no pull request had no latest commit, so stage 5 said it had no commit of its own | Fixed: the comparison's last page is asked for, one more call for such a branch |
| A request that read its rows before a write, and asked for the facts after it, had its read kept for 60 seconds as if it were of the project as it is now | Fixed: the keep remembers what each read was asked about. A read answers for those features and pull requests only, for the board and for the strip; a different question waits for the read in flight and then reads |
| A branch such as `a/../../../../user` was accepted, and in an address it left the repository | Fixed: refused with 400, as Git refuses it |
| A token that may not read check runs cost one more call for each feature, above the 8 the contract allows | Reduced and recorded: the refusal is met once in a read, and the other features go straight to the workflow runs. Such a read costs one call more than the contract's figure (DECISIONS #139) |
| An upkeep run whose date cannot be read gave "succeeded NaN days ago", verified | Fixed: an unreadable date fails the read with `provider_error` |
| A path with more commits than one page, where GitHub names a next page and no last one, would have taken page 1's oldest commit as the first | Fixed: the pages are followed to the end |
| A review that was dismissed brought an earlier approval back | Changed and recorded: a dismissed review takes its reviewer's say away (DECISIONS #137) |
| The lessons file's link is given without checking the file is on GitHub | Recorded, not changed: the check is a fifth call for the project, and the contract allows four (DECISIONS #138) |
| Refresh during a read joins the read in flight | Recorded as intended (DECISIONS #140) |
| No test asserted the 10-second limit, or the emptying of the keep by three of the eight writes | A unit test now holds the limit. The eight writes were checked by hand on the dev server, in the table above |

**Defects found and fixed.** Besides the review's: none that outlived its own unit test. The 19 calls of the default script were counted by hand from §9.4 before the fake was written, and matched on the first run.

**Surprises.**
- The real repository failed stage 3 for the obvious paths. Its tests and its code arrived in one commit at stage 0, and "tests before code" is only true file by file. The fake's histories had all been tidy.
- GitHub answers check runs to a fine-grained token only on a public repository. The workflow runs of the same commit are the fallback, and their names differ from the check runs' names.
- The reviewer's most serious finding was a page boundary: 100 of 100 passed, with the failure on page 2. Every list the client reads is now read to its end or not judged.

## Stage 28 — The page (2026-12-21)

**Built.** The Workflow page at `/workflow`, behind the module's gate, with its link in the sidebar (`workflow-link`). The server opens the page with the board already read (`openPage` in `service.ts`), for the project named in `?project=` or the first one. The page then shows, in the order Addendum F gives: the live strip (`live-strip.tsx`), GitHub's state with Refresh, the setup note or the failed read's sentence (`github-status.tsx`), the board of eight columns with a card for each feature and a mark for each gate (`board-view.tsx`, `gate-mark.tsx`), and an opened card's eight stages with their sentences and evidence links (`feature-detail.tsx`). While the page is visible it asks `…/live` every 3 seconds and stops while it is hidden; that question never calls GitHub. The project picker opens another project's board. With no project the page says so (`workflow-empty`); the form that adds one comes at stage 29. Which answer is shown when the strip's and Refresh's cross is one small function with its own unit tests (`components/reads.ts`), and the page's reads of its own API never throw (`components/api.ts`).

**Commands.**

| Command | Result |
| --- | --- |
| `pnpm format:check` | clean |
| `pnpm typecheck` | clean |
| `pnpm test` | 937 passed in 62 files before the review, with the stage 29 reporter and its 12 tests in the working tree. After the review's fixes: 937 passed in 63 files for this stage's files alone (12 of them new: the page's reads and the rule for which answer is shown), and 949 in 64 files in the working tree |
| `pnpm test:e2e --grep "@stage28"` (fresh dev server, throwaway Postgres) | 4 passed, first run (55.1 s) |
| `pnpm test:e2e --grep-invert "@stage29\|@smoke\|@modules-off"` (stages 0 to 28, throwaway Postgres) | 105 passed (6.4 min) |
| `MODULES_OFF=1 pnpm test:e2e` (E2E-68, E2E-91 and E2E-100) | 3 passed (32.0 s) |
| `pnpm test:e2e --grep "@stage2[678]"`, after the walkthrough's three fixes | 11 passed (1.0 min) |
| `pnpm test:e2e --grep-invert "@smoke\|@modules-off"` (stages 0 to 29, before the review's fixes) | 109 passed (6.7 min) |
| `pnpm test:e2e --grep "@stage2[6789]"`, after the review's fixes | 15 passed (1.1 min) |
| The staged files of this stage, exported to a folder of their own after the review's fixes: `tsc --noEmit`, `prettier --check src e2e`, `vitest run` | clean, clean, 937 passed in 63 files |

The review's fixes were made with stage 29 already in the working tree, so the scenarios were run again there, with stage 29's four beside them; the staged files were checked alone by the last row. No assertion of a spec was edited in this stage. `e2e/global-setup.ts` gained one line, which opens `/workflow` once before the suite so the first scenario does not wait for the page to compile.

**Walked with the `playwright-headless` MCP server** (dev server on port 3456, `MOCK_LLM=1`, throwaway Postgres, a 1280 by 900 window):

| Scenario | Result | Observed |
| --- | --- | --- |
| E2E-105 the page and the board | pass | `/api/modules` lists `workflow` with the page `/workflow`. The sidebar link opens it, with one `h1`, "Workflow". With no project: `workflow-empty` and no board. With `alpha`, `beta`, `gamma` and `delta`: eight columns in order with 1, 0, 0, 0, 0, 2, 0 and 1 cards; `delta` in column 1, `beta` and `gamma` in 6, `alpha` in 8. `beta`'s gates read verified five times, waiting, not started, verified, and its card says 1 waiting; `gamma`'s says 3 failed. GitHub's state is `ok`, "GitHub's facts were read just now.", with a read time 0.4 s old and no note or error. The document does not scroll. With a second project the picker lists `tracked` and `elsewhere`; choosing `elsewhere` gives `?project=elsewhere`, no cards and the error `not_found`: "GitHub has no repository mock/elsewhere that the token can read…" |
| E2E-106 an opened card | pass | `beta`'s panel links to pull request 2, "Pull request 2, open". Its eight rows carry the same states as the card's gates. Row 6 says "Waiting on you"; row 4 holds "stage 4: beta build". Each evidence link is the address §9.2 gives and opens in a new tab with `rel="noopener noreferrer"`. Every row's text contains the API's sentence, backticks included. After `moved-on` and Refresh: row 6 is verified, nothing is waiting, and the button is enabled again. `gamma` was opened from the keyboard (focus, then Enter; `aria-expanded` true): row 3 is failed with its sentence, and row 1 has no evidence link. |
| E2E-107 without a token, and a failed read | pass | With `no-token`: the setup note names `GITHUB_TOKEN`, links to GitHub's token page and says "read-only"; the state is `setup`, there is no error and no read time; `alpha` is all not started; `delta` is in column 4 with gate 4 reported; the fake was asked nothing. With `token-rejected` and Refresh: the error `token_rejected` in an element with `role="alert"`, the note gone, the gate still reported, the button enabled, one call. A reload shows the same error with no further call. With `default` and Refresh: no error, and `alpha`'s gate 1 is verified. |
| E2E-108 the live strip | pass | The strip starts not active, "No activity yet", with no `aria-live` and no `role`. An event posted from outside the page showed in 3.4 s: active, the tool `Edit`, stage 4, "Edit src/delta/a.ts Build, for delta"; `delta`'s gate 4 became reported and its card moved to column 4, with no reload. Three events list newest first: `Bash` 5, `Write` 3, `Edit` 4. Two more answers to the strip's question added no call to GitHub. With the page hidden for 7 seconds it asked nothing and the strip did not change; shown again, it asked at once and the strip showed `src/delta/b.ts`. |

**Looked at, beyond the scenarios.** Screenshots in the light and the dark theme, at 1280 pixels and at 820. Three things were changed after looking:

| Seen | Changed |
| --- | --- |
| The board was a few pixels wider than a 1280-pixel window, so it scrolled sideways inside its frame | A column's least width went from 7.5rem to 7.25rem; the board now fits |
| A column header read "1 Specify 1": the stage's number and the count of its cards | The count is in a pill at the header's far end |
| The headings went from `h1` to `h3` | The board has an `h2` that names the project, its repository and its default branch |

At 820 pixels the board scrolls inside itself and the page does not scroll sideways.

**Reviewed by a fresh subagent.** It was given the staged diff of this stage (17 files), Addendum F, §9 and nine decisions the build had made, and asked for correctness only. It read the staged files, and it also bundled the staged components and ran them in headless Chromium under React's strict mode with every request answered in-process, so it could make the app's own server fail in ways the suite cannot. It reported nothing that breaks a selector, leaks the token or fails on the paths E2E-105 to E2E-108 walk. Its findings were in the page's timer and its failure paths:

| Finding | What was done |
| --- | --- |
| With nothing kept, the page's timer asked for the board, which read GitHub. That is against W12 and W15, and the strip waited as long as that read took | Fixed: the timer never asks for the board. With nothing kept the page shows what the hooks report and says Refresh reads GitHub again (DECISIONS #146) |
| A 200 answer that was not JSON stopped the timer for good, or left Refresh disabled for good. The page's requests had no time limit | Fixed: the page's reads never throw, and each has a limit (8 seconds for the strip's, 2 minutes for a read). Seven unit tests hold it |
| Refresh's answer could show an older strip than the one on the page, because the server read the events before it waited for GitHub | Fixed on the server: a board is built with the events as they are once GitHub has answered. And while Refresh is under way the strip's answers move the strip only (DECISIONS #147) |
| A 404 for a project that was removed elsewhere was reported as "the server did not answer", and the alert stayed after its cause had gone | Fixed: a removed project gets its own sentence and a link, and the timer stops. The other alert now says what stays true until a read succeeds (DECISIONS #153) |
| Closing the opened card from the keyboard left the focus nowhere. A closed card and the closed list of events named, with `aria-controls`, an element that was not in the page | Fixed: Close puts the focus back on the card, and `aria-controls` is set only while the thing it names is there |
| A project removed between listing the projects and reading one showed "No project is tracked yet" although others were left | Fixed: the page lists again (DECISIONS #154) |
| "Quiet since" shows the event's own time, while "Active" goes by when it arrived | Recorded, not changed: the API gives an event one time (DECISIONS #151) |
| The build's decision to read the board once from the timer "needs the owner's yes" | Not asked for: the decision was withdrawn, and the page now does what the addendum says |

**Walked again after the review's fixes** (the same server and window):

| Check | Observed |
| --- | --- |
| A miss added through the API while the page was open | Within 3 seconds the line read "GitHub's facts have not been read since this project changed or the app started…", and every mark showed only what the hooks report. In the next 7 seconds the page asked the strip's question 3 times and the board's none, and the fake GitHub's count stayed at 24. Refresh brought the marks back (49 calls) |
| The strip's question answered once with a 200 that was a web page | 4 questions in 10.5 seconds, and no error in the page |
| Refresh answered with a 200 that was a web page | The alert "The app's server gave no board just now…", the button enabled again. The alert stayed through the next answers to the strip and went after a Refresh that worked |
| Refresh held back for 7 seconds, and an event posted during it | The button was disabled meanwhile. The strip showed the new event 3.1 seconds in, while Refresh was still reading, and did not go back to the older one afterwards |
| Close on the opened card, from the keyboard | The focus was on the card again. A closed card has no `aria-controls`, an open one names the panel |
| The project removed through the API while the page was open | "Tracked is no longer tracked here, so this board will not change." with a link; no further question was asked in 7 seconds, and the link opened the page with its form |

**Surprises.**
- All four scenarios passed on their first run, and the review still found a path where the page's own timer had GitHub read. E2E-108 asserts that the strip adds no call, with facts kept; nothing asked what the page does with none kept.
- The reviewer found the timer's dead end (one bad answer, and it never asks again) by running the components against a server it scripted itself. The suite's server never answers badly.

## Stage 29 — Misses, metrics and setup (2026-12-21)

**Built.** The rest of the Workflow page. An opened card lists its feature's misses and holds the form that logs one (W16); a miss logged without a pull request can be given one later, where it is listed. Loop metrics under the board (W17): four counts in a line of words, and a chart of misses by the stage that should have caught them, drawn as plain SVG with the same numbers in a table. The setup panel (W18): the form that adds a feature, the reporter script and the hooks snippet with a Copy button each, what the reporter sends, the date the hook format was read, the project's name and files (W21), a form that tracks another project, and "Stop tracking". With no project the page shows the form that adds one (W20). The reporter (W19) is one file with no dependency, kept as text in the module (`reporter.ts`) and tested by running that text with Node as a hook would.

**Commands.**

| Command | Result |
| --- | --- |
| `pnpm format:check` | clean |
| `pnpm typecheck` | clean |
| `pnpm test` | 949 passed in 64 files before the review; 953 in 64 files after its fixes (the reporter's and the keep's new tests) |
| `pnpm test:e2e --grep @stage29` (with stage 28's) | 8 passed (1.1 min) on the first run with the stage wired up |
| `pnpm test:e2e --grep-invert "@smoke\|@modules-off"` (stages 0 to 29) | 109 passed (6.7 min) before the form moved into Setup; 109 passed (6.6 min) before the review; 109 passed (6.6 min) after its fixes |
| `MODULES_OFF=1 pnpm test:e2e` (the switched-off run) | 3 passed (32.4 s) before the review; 3 passed (32.2 s) after its fixes |
| `pnpm test:e2e --grep "@stage2[6789]"`, after the review's fixes | 15 passed (1.2 min) |
| `pnpm test:e2e --list`, with `RUN_SMOKE=1`, and with `MODULES_OFF=1` | 109 scenarios in 30 files; 117 with the 8 smoke tests; 3 in the switched-off run |

Every run used the throwaway database on port 5439 with `MOCK_LLM=1`. No assertion of a spec was edited in this stage.

**Walked with the `playwright-headless` MCP server** (dev server on port 3456, a 1280 by 900 window):

| Scenario | Result | Observed |
| --- | --- | --- |
| E2E-109 A project and a feature from the page | matched | With no project the page showed the form. "not a repo" was refused with "The repository is written owner/name, as on GitHub." and nothing was stored. `mock/tracked` opened the board at `/workflow?project=tracked` with no card. "Add a feature" opened Setup with the cursor in the key; typing `beta` filled the title, `specs/beta.md`, `tests/beta`, `src/beta` and the branch. The card came up in column 6, the form emptied and said "beta is on the board." `Bad Key` was refused with the sentence about keys, and the board kept one card. A feature with `docs/PRD.md` and the marker `## Addendum F` came up with gate 1 verified, and its row read "docs/PRD.md is on main and holds the line ## Addendum F." Removing it left `beta`, closed the panel and put the keyboard on the board's heading |
| E2E-110 Misses on the page | matched | An empty form was refused with "Say what was missed, in 1 to 500 characters." A miss with pull request 5 was listed as open, with a link to the pull request; row 7 went to waiting ("1 of 1 miss has no merged pull request yet.") and the card's count of waiting gates to 2. A second miss with a merged pull request was listed as closed, and the counts read 2 logged, 1 closed, 0 rules, 1 test. Removing the first left one item and row 7 verified |
| E2E-111 Loop metrics | matched | With no miss: zeros and "No miss is logged yet." With four misses: 4 logged, 2 closed, 1 rule, 1 test; "Verify lets the most through: 3 of the 4 misses."; the bars and the table's rows both read 0, 0, 1, 0, 3, 0, 0, 0. With no token and a Refresh: 4 logged, and the other three unknown |
| E2E-112 The setup panel and the reporter | matched | The panel named both files and "…on Dec 21, 2026." The snippet was the JSON of §9.3 with `http://127.0.0.1:3456` and `tracked`; both Copy buttons filled the clipboard. The copied reporter, saved and run by hand as a hook with a Write and then a Bash `pnpm test`, exited 0 in under 300 ms each time (and in 235 ms with the server stopped). The stored events held the tool, `src/delta/secret.ts`, the branch and stage 5 for the test run, and none of the file's content or the command. An open page showed the event on the strip and the card in column 5 within the next poll. This walk used the reporter as it was before the review; the scenario, which copies the script from the page and runs it, passed again with the rewritten one, and the hand run was repeated (below) |

**Looked at, beyond the scenarios.**

| Check | Observed |
| --- | --- |
| The chart, light and dark | Bars are SVG, 24 pixels wide, each centred under its board column, the count on the cap. Tab reaches the chart once and the arrow keys move along the bars. The four counts were first set as four big numbers; they read as a dashboard nobody asked for, and became one quiet line of words |
| The project's files (W21) | Changing the CI workflow to a file that is not there turned gate 2 to "not started" with ".github/workflows/none.yml is not on main."; naming the upkeep workflow turned gate 8 to verified; the new name showed in the picker, the heading and the panel. `../outside.md` was refused with "A path has no empty part and no `..`." |
| A miss without a pull request | Listed as open, "no pull request adds it yet", with a field "Its pull request" and "Name it". Naming pull request 4 made it closed with a link, row 7 verified and the count of closed loops 1 |
| A second project, and stopping it | "Track another project" opened the new board (its repository is not in the fake: `github-error` said not found, and the board stayed usable); the picker listed both. "Stop tracking Elsewhere" asked first, then returned to the first project with its card |
| Setup, light and dark | Read as one panel in both themes: sections in the order of DECISIONS #156 |

**Defects found and fixed.**
- The first build opened the form that adds a feature above the board. Addendum F's page section puts it in Setup. Found by reading the page section against the page before the review; the form was moved, and the scenario and the walk were run again.
- A field's hint was inside its `<label>`, so a screen reader would have read the whole hint as the field's name ("Key Lower-case letters, digits…"). Found when a hand walk looked for the field named "Name" and got the key instead, because the key's hint contains the word "names". The hint is now the field's description (`aria-describedby`).
- An earlier draft of the reporter passed a fraction of a millisecond to `AbortSignal.timeout`, which throws. The script's rule that nothing may fail the tool call hid the error, and the reporter sent nothing. Found by running a copy with the error printed.
- A unit test from stage 27 failed once in a full run: it read the clock before the fake dated its upkeep run, so the run was 1.99 days old and not 2. The test now reads the clock after. It then passed in three full runs.
- The sixteen defects of the review, in the table below.

**Reviewed by a fresh subagent.** It was given the staged diff of this stage (13 files), Addendum F, §9 and thirteen choices the build had made, and asked for correctness only. It read the staged files, extracted the reporter's text unchanged and ran it as a program 33 times with inputs of its own (a 20 MB file, input that is not JSON, standard input that never closes, a stand-in for Git that answers after 4 seconds, a server that hangs), and ran the module's unit tests on 2 and on 4 cores. It found nothing that blocks the stage: in no run did the reporter send content, a command or a prompt, exit with anything but 0, or print. It listed 16 smaller defects:

| Finding | What was done |
| --- | --- |
| The check for a test command was wrong both ways. A commit message that holds "pnpm test passes", a here-document and `vitest --version` reported Verify; `pnpm vitest run`, `pnpm -r test`, `env CI=1 pnpm test`, `pnpm.cmd test` and 24 more reported nothing | Fixed: the reporter reads the line as commands (DECISIONS #164). The unit tests hold 52 commands that count and 23 that do not, the reviewer's among them |
| A write during a read put two reads of GitHub in flight for one project, against "one read in flight for each project". The line is stage 27's; this stage's page reaches it | Fixed in the keep, with a unit test that counts the reads in flight (DECISIONS #169) |
| With no time left, the reporter gave Git a limit of 0, which Node reads as none. With a slow Git, 6 of the reviewer's 56 runs took 5.8 seconds | Fixed: the time left is never 0 (DECISIONS #163) |
| A path was counted from the folder Claude Code was started in, not from the repository's top | Fixed: the nearest folder above that holds `.git` (DECISIONS #167), with a unit test started in `packages/web` |
| A folder given the POSIX way with a file given the Windows way produced an absolute path, which the server refused, so the whole event was lost. The same for a file named `a\b.ts` or `c:x.ts`; and a top folder named `..hidden` lost its path | Fixed: a path the tracker would refuse is left out and the event still goes; `..hidden` keeps its path (DECISIONS #168), with unit tests |
| Under twice as many busy processes as cores, the reporter took 2.3 seconds, and 16 of 18 started at once posted nothing | The limit is 1.5 seconds now, not 1.7. Beyond that it is recorded, not fixed (DECISIONS #163) |
| A removal that failed said nothing | Fixed for a miss, a feature and a project: the server's sentence is shown (DECISIONS #160) |
| Copy did nothing where the browser gives no clipboard, such as the app's address on a local network | Fixed: the text is selected, and the button says so (DECISIONS #172) |
| The keyboard's focus was lost after "Close setup", after a miss was removed and after "Name it" | Fixed (DECISIONS #173) |
| The settings form stored a space typed around the instruction file and the CI workflow | Fixed: every field is trimmed |
| Text that is no number in the pull request field logged the miss with no pull request | Fixed: the form says "A pull request is named by its number, such as 12." (DECISIONS #174) |
| A second repository of the same name could not be tracked from the page | Fixed: the form takes a key (DECISIONS #171) |
| The repository could not be changed in Setup, though W21 and the API allow it | Fixed: Setup has the field |
| After a write nothing showed that the board was being read again, and the form could be used meanwhile | Fixed: the form waits for the board, and Refresh shows the read (DECISIONS #170) |
| The README promised a link to the evidence for every gate | Fixed: "where GitHub has a page for the fact", as W8 says |
| A count's value stood before its term in the list; a label on a block with no role; "Node 18 or later and nothing else", though the branch needs Git | Fixed, all three |

It also wrote, under "not checked", a guess that Node 18 may take `localhost` for `::1` alone. A probe on Node 22 with that choice switched off confirmed it (connection refused against a server on `127.0.0.1`). The reporter now tries `127.0.0.1` once when `localhost` cannot connect (DECISIONS #166).

**Walked again after the review's fixes** (the same server and window):

| Check | Observed |
| --- | --- |
| A second repository of the same name | `other/tracked` was refused with "The key tracked is taken."; with the key `tracked-two` it opened its own board |
| The repository and two paths changed in Setup, with spaces typed around them | Stored as `mock/tracked`, `CLAUDE.md` and `.github/workflows/ci.yml`; the board's line read "mock/tracked on GitHub, default branch main" and GitHub's state was read |
| Close setup, from the keyboard | The focus was on the Setup button |
| "Stop tracking", refused by the server once | "The server could not remove it." beside the button, and both projects still tracked; the second try removed it |
| `1e` typed as a miss's pull request | The field's value was empty and its content unreadable; the form said so and logged nothing |
| A miss logged while the board's read was held back for 2.5 seconds | The form's button and Refresh were disabled until the read ended, and the miss was listed when it did |
| "Name it" with nothing typed, then with 4 | The sentence about a number; then the miss was closed and had the focus |
| A miss's removal, refused once and then allowed | The server's sentence in the miss, and the miss still listed; then removed, with the focus on "Misses" |
| A feature's removal, refused | The server's sentence beside the button, and the card still on the board |
| A feature added while the board's read was held back for 2 seconds | The form stayed disabled and said nothing; when the card was on the board it said "gamma is on the board." |
| Copy with no clipboard in the browser | The button read "Selected: copy it with the keyboard", and the selection was the snippet |
| The reporter by hand, after the rewrite (192 lines) | An edit: 134 ms, exit 0, the tool, the branch and `src/modules/workflow/reporter.ts`, with none of the content. `cd x && SECRET=1 pnpm test:e2e --grep @stage29`: 125 ms, stage 5 and no command. A server that never answers: 1,533 ms. A server that is down: 153 ms. Nothing printed in any run |

**Surprises.**
- The reviewer's most serious finding about the page was in stage 27's code. Nothing wrote during a read until this stage's page did.
- A commit message is a shell command. Claude Code writes its commits with a here-document, so the first version of the reporter would have reported Verify for every commit whose message said that the tests pass.
- Putting the reviewer's 52 commands into one unit test made the test fail: fifty reporters started at once starved each other until the slowest gave up before posting. They now run six at a time.
- A unit test from stage 27 failed once in a full run at this stage, on a difference of a millisecond between two reads of the clock.

## v1.6 final acceptance (2026-12-21)

As for v1.5, the container under test ran as a second Compose project (`docker compose -p canvas-accept`, with an override file that sets the mock model and the settings the mock suite pins) on its own volumes, on port 3460. It was removed afterwards with `down -v --rmi local`, and the throwaway Postgres of the dev-server runs was stopped. The owner's containers, the image `canvas-chat-app:latest` and the volume `canvas-chat_pgdata` were not started, rebuilt or changed: their ids and creation times were read before the build and again after the removal, and they are the same.

| Step | Result |
| --- | --- |
| `pnpm format:check` / `pnpm typecheck` / `pnpm test` | clean / clean / **953 unit tests passed** in 64 files |
| `pnpm test:e2e` (dev server, mock model, scripted GitHub, throwaway Postgres) | **109 passed / 0 failed** (6.6 min) |
| `MODULES_OFF=1 pnpm test:e2e` (dev server, Evals, Video, Usage and Workflow switched off) | **3 passed** (E2E-68, E2E-91 and E2E-100, 32.2 s) |
| `docker compose -p canvas-accept … up -d --build`, then `/api/health` | 200 `{"status":"ok","db":"ok"}` on fresh volumes. The app runs as `node`. Migration `0004_workflow_tracker` ran: the four `workflow_` tables are there. |
| `GITHUB_TOKEN` | Not set: not in the container (length 0), not in `.env`, not in the shell, and not a Windows user or system variable. Only presence and length were read. |
| `BASE_URL=http://127.0.0.1:3460 pnpm test:e2e` (container) | **109 passed / 0 failed** (5.4 min) |
| The same container restarted with `DISABLED_MODULES=evals,video,usage,workflow`, then `MODULES_OFF=1 BASE_URL=… pnpm test:e2e` | **3 passed** (E2E-68, E2E-91 and E2E-100, 5.3 s) |
| MCP walkthrough on the container | **E2E-97 to E2E-112: 16 pass / 0 fail** (details below), plus a spot check of the older flows |
| `RUN_SMOKE=1 pnpm test:e2e --grep @smoke` (real model and real account, dev server, throwaway Postgres) | **1 failed, 7 did not run.** SMOKE-1 failed because the one model `.env` allows is gone from OpenRouter (see below). The smoke tests run in order and stop at the first failure. |
| `RUN_SMOKE=1 pnpm test:e2e --grep "SMOKE-7\|SMOKE-8"` (the two that only read) | **2 passed** (37.6 s). SMOKE-7 read the real account. SMOKE-8 took its branch for no token. |

That is all 112 scenarios (E2E-01 to E2E-112) on the dev server and on the production build.

**MCP walkthrough on the container**

The engine scenarios of stages 26 and 27 have no page of their own, so they were walked with requests made from the page, as their specs do. The page scenarios of stages 28 and 29 were walked through the page.

- E2E-97: `/api/modules` lists `workflow`, switchable and enabled, with no tools and no kinds. The first project came back 201 with key `elsewhere`, `CLAUDE.md`, `.github/workflows/ci.yml` and two nulls. The four bad bodies answer 400 with an `error`, and the same project again answers 409 `exists` with one project listed. `csv-export` took its default paths; `v1.6-workflow` came back as sent. The five bad features answer 400 and a second `csv-export` 409. The board has both features, eight stages each with the names in order, all `not_started`, and a quiet `live`. The rename shows on the board; the deletes answer 204, then the board answers 404, as do an unknown board, feature and miss. Pass.
- E2E-98: the event on `main` left stage 2 `not_started` and is listed with no feature and stage 2. The five events on the branch reported stages 1 to 5 in turn, and `currentStage` followed. `README.md` changed nothing; `docs/LESSONS.md` reported stage 7 with `currentStage` still 5. No stage was `verified`. `live.last` is the lessons edit with `Close loop` and `csv-export`; eight events, newest first; `?limit=3` gives three; the `at` sent is the `at` listed. The feature `later`, added after its event, has stage 4 reported. All eight bad bodies answer 400 and added no event, the unknown project 404, the 5,000-byte body 413, and the three write methods 405. Pass.
- E2E-99: the metrics start at 0 with three nulls. The first miss came back trimmed with no pull request: stage 7 `waiting`, attention 1, `currentStage` 1. With pull request 12 named the stage is `reported` and the miss `unknown` with its link. Three misses give 2 for stage 5, 1 for stage 3 and `mostMissed` 5; a fourth makes a tie, and `mostMissed` is 3. The seven bad misses answer 400 and an unknown feature 404. After a delete there are 3. The chat made beforehand is still the one conversation, with "Coffee Guide" at version 1; after the reset both lists are empty. Pass.
- E2E-100 (the container restarted with the four modules off): `/api/modules` shows `workflow` as not enabled, the sidebar has no module link, and `/workflow`, the projects list, adding a project, posting an event and both test routes answer 404. The reset answers 200. Pass.
- E2E-101: `github.status` is `ok` and the default branch `main`. `alpha` has stages 1 to 6 and 8 verified, is merged with pull request 1, stands at stage 8 with nothing waiting, and its evidence links are the seven the scenario lists. Stage 8 reads "…succeeded 2 days ago." `beta` has stages 1 to 5 and 8 verified, stage 6 `waiting`, stands at stage 6, and its stage 4 reads "`beta` is 3 commits ahead of `main`, the latest "stage 4: beta build"…". An event for stage 6 left it `waiting`, now also reported, and it is the only reported stage. Pass.
- E2E-102: `gamma` reads not started, verified, failed, verified, failed, failed, not started, with 3 failed, at stage 6. Its stage 3 says the implementation's first commit came before the tests', and its stage 5 names the failed check `test`. `delta` has stages 2 and 8 only, at stage 1; one event each moved `gamma`'s stage 1 and `delta`'s stage 4 to `reported`. The marker `## Addendum Z` is not found, and its sentence says so; `## Addendum F` verifies. Misses with pull requests 4, 5, 6 and 99 gave `verified`, `waiting`, `failed` and `failed`; after the deletes `waiting`, with metrics 2, 1, 1 and 0. `alpha` went from stage 8 to 7 with an open miss and back to 8 once pull request 4 was named. Pass.
- E2E-103: with `no-token` the board's `github` is `{ status: "setup" }`, nothing is verified, `delta`'s stage 4 is still reported, `closed` is null and the calls are 0. `token-rejected`, `rate-limited` and `unreachable` each give `error` with that code, a read time and a message, and keep the reported stage. A project for `mock/elsewhere` gives `not_found`. No board text contains `ghp_` or `github_pat_`. Pass.
- E2E-104: the first read made 19 calls, a second read and the strip's read made none, and Refresh made 19 more with a later time. A miss emptied the keep. After `moved-on` the strip's answer is `unread` with nothing verified and no call, and the board then has `beta`'s stages 6 and 7 verified. `checks-running`: stage 5 is not started, "…still running…", and an event makes it reported with no call. `upkeep-stale`: stage 8 failed, "…was 20 days ago, more than the 8 days allowed." Two reads of an unreachable GitHub made one round of calls and gave the same answer. After the reset the calls are 0. Pass.
- E2E-105: `workflow-link` opened `/workflow`, with one `h1` and the empty state. With four features tracked there are eight columns named in order, counting 1, 0, 0, 0, 0, 2, 0, 1; `delta` is in column 1, `beta` and `gamma` in 6, `alpha` in 8. `beta`'s gates read verified five times, waiting, not started, verified, with 1 waiting; `gamma` has 3 failed. The status is `ok` with a read time. With a second project the picker has two options; choosing `elsewhere` puts it in the URL, shows no card and the error `not_found`. Pass.
- E2E-106: the `beta` card opened with the link to pull request 2, eight rows matching the card's gates, "Waiting on you" in row 6, "Verified" in row 1 and "stage 4: beta build" in row 4. The evidence of stage 1 opens `…/blob/main/specs/beta.md` in a new tab with `noopener noreferrer`; stage 6 links to the pull request and stage 7 to the lessons file. After `moved-on` and Refresh, row 6 is verified and the card has 0 waiting. From the keyboard, Enter on the `gamma` card opened it: row 3 failed, row 1 with no evidence link, every row with a sentence. Pass.
- E2E-107: with `no-token` the setup note names `GITHUB_TOKEN`, `github.com/settings/personal-access-tokens` and "read-only"; the status is `setup`; `alpha`'s gates are all not started and `delta` is in column 4 with its gate reported; the calls are 0. After `token-rejected` and Refresh the error reads "GitHub rejected the token. Create a new read-only token and set GITHUB_TOKEN to it.", the setup note is gone and the button is enabled. A reload made no call and still shows the error. After `default` and Refresh the error is gone and `alpha`'s stage 1 is verified. Pass.
- E2E-108: the strip started inactive with "No activity yet". An event posted from outside reached the strip in 3.0 s with no reload: `Edit`, stage 4, the path, "Build" and "delta"; the card moved to column 4 with its gate reported. After two more events the newest is `Bash` at stage 5 and the list reads Bash, Write, Edit. Two more answers from `…/live` made no GitHub call. While the page reported itself hidden, no request went to `…/live` in 7 s; made visible again, it showed `src/delta/b.ts`. Pass.
- E2E-109: `not a repo` was refused with "The repository is written owner/name, as on GitHub." and nothing was added. `mock/tracked` opened the board at `?project=tracked` with no card. The key `beta` filled in `specs/beta.md`, `tests/beta`, `src/beta` and `beta`, and its card landed in column 6. `Bad Key` was refused with one card still there. `marked` with `docs/PRD.md` and `## Addendum F` gave a second card titled "A marked spec" with stage 1 verified. Deleting it from its opened card left one card on the page and in the API. Pass.
- E2E-110: an empty miss was refused with "Say what was missed, in 1 to 500 characters." The first miss is listed as open at stage 5 with its text and the link to pull request 5; row 7 is waiting, the card has 2 waiting and the field is empty again. The second, with pull request 4, is closed, and row 7 still waits. Deleting the first left one item, row 7 verified, 1 waiting, and one miss in the API. Pass.
- E2E-111: with no miss the count is 0, the empty note shows, and there is no bar. With four misses the counts are 4, 2, 1 and 1, and the most missed stage is 5, "Verify". The eight bars and the eight table rows both read 0, 0, 1, 0, 3, 0, 0, 0, and the row for stage 5 reads "5 Verify 3" (the table is behind "Show the stages as a table"). After `no-token` and Refresh the misses are still 4 and the other three are `unknown`. Pass.
- E2E-112: the setup panel names `.claude/settings.json` and `.claude/hooks/workflow-report.mjs`, and says the hook format was read on Dec 21, 2026. The snippet is the JSON of §9.3 with `http://127.0.0.1:3460` and `tracked` filled in, and both Copy buttons put their text on the clipboard. The reporter was run with Node from a new Git folder on branch `delta`, from a file with the same SHA-256 as the text on the page. For a `Write` it exited 0 in 143 ms and the newest event was `Write`, `src/delta/secret.ts`, `delta`, stage 4, feature `delta`. For a `Bash` running `pnpm test --reporter=SECRET-FLAG` it exited 0 in 136 ms: `Bash`, stage 5, no path. The events hold neither `TOP-SECRET-CONTENT` nor `SECRET-FLAG`, and neither does the page. Against `http://127.0.0.1:9` it exited 0 in 118 ms and added no event. It printed nothing in any run. The strip was looked at after both runs: the newest is the `Bash`, the `Write` is listed under it with its path, and `delta`'s gates for stages 4 and 5 are reported. Pass.
- Older flows: "Write a document about coffee" made "Coffee Guide" and "Draw a login flowchart" made "Login Flow" with the diagram editor's canvas, both in one conversation. `/evals`, `/video` and `/usage` each open with their heading and their controls. The sidebar links are Evals, Video, Usage and Workflow. No page error. Pass.

**The smoke run, and the model that is gone**

`.env` allows one model, `inclusionai/ling-3.0-flash-vl`, and names it as the default and the task model. OpenRouter answered SMOKE-1's chat with "inclusionai/ling-3.0-flash-vl is no longer available on OpenRouter: no provider serves this model anymore", and the model is not in OpenRouter's public list of 488 models read the same hour. The v1.5 smoke run passed with a real model a week earlier; which model `.env` named then was not written down.

- This is the settings file, not v1.6: no code of the chat changed in this version, and the same 109 scenarios pass with the mock model.
- No other model was put in its place for the run. The list of allowed models is the owner's control over what their key is billed for, so choosing a model is the owner's decision. Five siblings from the same maker are listed and take tool calls, among them `inclusionai/ling-3.0-flash` and `inclusionai/ling-3.1-flash`.
- The owner's own stack reads the same `.env`. Its chat was not tried, because that would add a chat to the owner's data, but it names the same model.
- What the spec saw: the assistant's message stayed empty for the 30 seconds it waited. What the page shows a person when a model call fails was not looked at in this run.

**PRD success metrics (Addendum F)**

| Metric | Target | Measured | Met |
| --- | --- | --- | --- |
| Stages shown as verified without a fact from GitHub | 0 | 0. Events alone never verify (E2E-98, and the event for stage 6 in E2E-101). With no token, a rejected token, a limit reached or GitHub out of reach, nothing is verified (E2E-103, E2E-107). The strip's answer after a change it has not read is `unread` (E2E-104). | Yes |
| Responses to the browser that contain the token | 0 | 0 with the scripted GitHub: no board or error text contains a token's prefix (E2E-103), and the client's unit tests check its messages. With a real token: for the owner, after hand-over (SMOKE-8 asserts it once `GITHUB_TOKEN` is set). | Yes, with the mock |
| Events stored with file contents, a command or prompt text | 0 | 0. A body with any extra field is refused (E2E-98). The reporter sent neither the file's content nor the command (E2E-112, on the dev server and on the container). | Yes |
| Calls to GitHub for one read of a project with two features | 20 or fewer, and none on a reload within 60 seconds or from the strip | 19 with the scripted GitHub; 15 in the one real read of stage 27. None on a second read, on a reload or from the strip (E2E-104, E2E-107, E2E-108). | Yes |
| From a hook firing to the strip showing it | Under 5 seconds | The reporter takes 0.12 to 0.15 s; the strip showed an event 3.0 s after it was posted, with its 3-second poll. | Yes |
| Canvas Chat's own feature `v1.6-workflow` verified for Prepare, Define done and Build | Once the branch is on GitHub and a token is set | For the owner, after hand-over. Nothing was pushed and no token is set. | Open |
| Files outside `src/modules/workflow/` that the module needs | Route files, the module list, the env file, `.env.example`, one migration, one line in Compose, the Playwright settings, and the tests and documents that name every module | As planned: 3 page files and 12 route files under `src/app/`, `src/modules/index.ts`, `src/lib/env.ts`, `.env.example`, the migration with its snapshot and journal, `docker-compose.yml`, `playwright.config.ts`, `e2e/global-setup.ts` (it warms the new routes), the two tests that name every module, `src/lib/env.test.ts`, and the module lists in `README.md` and `CLAUDE.md`. No shell or core source file other than `env.ts` changed. | Yes |
| Existing behaviour changed | None: every existing scenario passes with no spec edited | E2E-01 to E2E-96 pass on the dev server and on the container. No existing spec lost or changed an assertion: `e2e/smoke.spec.ts` gained SMOKE-8, `e2e/global-setup.ts` gained 15 lines that warm routes, and the other changes under `e2e/` are new files. | Yes |

**Skipped tests**

- **SMOKE-1 failed and SMOKE-2 to SMOKE-5 did not run**, for the reason above. Once `.env` names a model that exists: `RUN_SMOKE=1 pnpm test:e2e --grep @smoke`, with `DATABASE_URL` pointing at a throwaway database. (Added 2026-12-22: the owner had them run once with a stand-in model, and they pass. See the next section.)
- **SMOKE-6 (one real clip).** Unchanged from v1.4: it spends real money, so it waits for the owner's say-so (`RUN_SMOKE=1 RUN_VIDEO_SMOKE=1 pnpm test:e2e --grep SMOKE-6`).
- **SMOKE-8's branch for a token.** No `GITHUB_TOKEN` is set, so the test took its other branch: `github.status` is `setup`, nothing is verified, and GitHub is not called.

**Known issues**

1. **No stage has been verified against the real GitHub with a token.** Every "verified" in this version was shown with the scripted GitHub. The real API was read once, without a token, in stage 27; what it showed is in that section.
2. **Review cannot pass for a solo owner.** GitHub does not let the author of a pull request approve it, so when every pull request is the owner's, stage 6 stays "waiting on you" until a second account or a review app approves (open question 1).
3. **Work done on the default branch leaves Build, Verify and Review silent.** They read the feature's branch and its pull request.
4. **A feature whose paths are whole folders fails Define done.** In this repository `e2e` and `src` began in the same commit. A feature should name its own spec files and its own module folder.
5. **The reporter guesses at Verify.** A script named `test:…` counts whatever it runs, a command inside `sh -c "…"` is not seen, and a container named like a test runner counts (DECISIONS #164). It only sets "reported"; GitHub's checks decide "verified".
6. **Under heavy load the reporter gives up after 1.5 seconds and that event is lost** (DECISIONS #163). It never delays or fails the tool call.
7. **Facts are up to 60 seconds old** unless Refresh is pressed, by design, to stay inside GitHub's limits.
8. **One narrow window on the page.** A poll answered between a write landing and the page's own read can show hollow marks for the length of that read (DECISIONS #170).
9. **The model in `.env` is gone from OpenRouter**, as above. It is not part of v1.6, and it stops the real-model smoke tests and, most likely, chat on the owner's stack.
10. The known issues of v1.5 are unchanged.

**To use v1.6 on the owner's stack.** The owner's database has had migrations `0000` to `0003` (read from its migration table; nothing was changed). It has not had **`0004_workflow_tracker`**, which creates four tables (`workflow_projects`, `workflow_features`, `workflow_events`, `workflow_misses`), their foreign keys and four indexes (corrected on 2026-12-22: this said five), and alters no existing table. Dump the database first (`pg_dump -Fc` into `.backups/`), count the rows of every table, then `PORT=3300 docker compose up -d --build` and compare the counts. This was not run on the owner's stack. (Added 2026-12-22: the owner then asked for it. See "v1.6 on the owner's stack" below.)

## v1.6 smoke run with a stand-in model (2026-12-22)

The owner read the final report and asked for the five smoke tests that had not run, with `inclusionai/ling-3.0-flash` standing in for the model that is gone, for this run only. `.env` was not edited: the three model settings were passed in the environment of the one command, and `.env` was read again after the run and still names `inclusionai/ling-3.0-flash-vl` three times.

| Step | Result |
| --- | --- |
| OpenRouter's public list of models (free, no key sent) | 489 models. `inclusionai/ling-3.0-flash` is listed at $0.021 and $0.063 per million tokens, takes tool calls and reads text only. `inclusionai/ling-3.0-flash-vl` is still not listed. |
| `RUN_SMOKE=1 ALLOWED_MODELS=inclusionai/ling-3.0-flash DEFAULT_MODEL=… TASK_MODEL=… pnpm test:e2e --grep @smoke` (dev server, real model and real account, a new throwaway Postgres on port 5439) | **7 passed, 1 skipped** (50.0 s). SMOKE-1 to SMOKE-5, SMOKE-7 and SMOKE-8 passed. SMOKE-6 was skipped, as before. |

The real-model tests came back in 1.7 to 3.3 seconds each, fast enough to look like the mock model, so what the run stored was read from the throwaway database before the result was written down:

- The conversation's model is `inclusionai/ling-3.0-flash` and its title is "Pong". The mock model's folder has no script that contains "pong", "Smoke Test" or "Changed Heading".
- Each of the four assistant messages has a reasoning part with OpenRouter's metadata. Three of them have a tool call: `create_document`, `edit_document` and `create_diagram`.
- SMOKE-2 and SMOKE-3: the document "Smoke Test" has 2 versions.
- SMOKE-4: the diagram "Simple Flowchart" has 1 version.
- SMOKE-5: the eval run is `done` for `inclusionai/ling-3.0-flash` on the `title` group: 4 results, all `pass`, 316 tokens in and 32 out, $0.0000087 in total, 0.9 to 1.7 s each.
- dotenv reported 8 of the 13 names of `.env` injected, so the five passed in the environment (the three model settings, `RUN_SMOKE` and `DATABASE_URL`) were kept.
- The run's log has no line with "error" in it.

What this run does not show:

- **The cost of the four chat turns was not measured.** The database prices eval results only. At the listed prices the whole run should be a small fraction of a cent; that is an estimate.
- **The owner's settings are as they were.** `.env` still allows only the model that is gone, so known issue 9 of the final acceptance stands: the smoke run fails again without the three settings, and chat on the owner's stack most likely fails until `.env` names a model that exists.
- **SMOKE-6** (one real clip) and **SMOKE-8's branch for a token** are as before: not run.
- **Images.** The stand-in reads text only, by OpenRouter's list. Whether the model `.env` names read images too (its name ends in `-vl`) could not be checked, since it is not listed. No smoke test sends an image.

The throwaway Postgres of 2026-12-21 no longer existed, so a new one was started from the local `postgres:16-alpine` image and stopped after the run. The owner's containers were not touched.

**Later the same day: the model in `.env`, and a second look for a token**

The owner then asked for the model in `.env` to be changed. The three settings now name `inclusionai/ling-3.0-flash`, so the lines above that say `.env` still names the model that is gone are true of the run and no longer of the file.

- Nothing else in the file changed. Its SHA-256 after the edit is the one worked out beforehand for the file with only that name replaced, and it has the same 32 lines.
- `.env` is ignored by Git, so the change is in no commit.
- Not done: the plain smoke command was not run again with the new file. The run above passed with the same three values passed in the environment.
- Not done: the owner's running app was not recreated. It was started with the old values, so its chat most likely still fails until the container is next recreated.
- The owner also asked for the environment to be checked for a GitHub token. There is none: no process, user or system variable has a name like one or a value that starts as a GitHub token does, `GITHUB_TOKEN` and `GH_TOKEN` have length 0 in all three places, and `.env` has no name that starts with `GITHUB_` or `GH_`. Only names, lengths and the first characters' kind were read.

## v1.6 on the owner's stack (2026-12-22)

The owner asked for their own stack to be upgraded, with a dump first, and during the upgrade added a GitHub token as a system variable. This section replaces the last sentence of the final acceptance above, which said the upgrade had not been run there.

| Step | Result |
| --- | --- |
| The stack before | Both containers running, the app on port 3300 from the image of 2026-12-14 (v1.5), started with the model that is gone. The database had 4 of 5 migrations applied. The app listed 4 chats. |
| The pending migration, read first | `0004_workflow_tracker` creates four tables, three foreign keys and four indexes, and alters no existing table. The final acceptance said five indexes; the file was counted this time, and that sentence is corrected. |
| Every table, before | 11 tables. Each was counted and its rows hashed (md5 over every row as text, in a fixed order) for the comparison below. |
| `pg_dump -Fc` | An 85 KB dump with all 11 tables, listed with `pg_restore -l`, copied to `.backups/` (ignored by git) with the same SHA-256 in the container and on disk. |
| The image that was running | Given a second name, `canvas-chat-app:before-v16`, so that it can be started again. |
| `PORT=3300 docker compose up -d --build`, with the management key passed in from the system variable | Exit 0 in 42 s. The image was built and the app container recreated. The database container was left running, with the same id and start time. `/api/health` answers 200 `{"status":"ok","db":"ok"}` on port 3300. Windows has ports 2996 to 3095 reserved today, so port 3000 would have failed again. |
| Every table, after | The ten tables that hold the owner's data have the same number of rows and the same hash as before. The migration table went from 4 to 5. The four `workflow_` tables are there and empty, with their three foreign keys and four indexes. |
| The container | Runs as `node`; the media volume is writable; both OpenRouter keys are set (by presence and length); the three model settings read `inclusionai/ling-3.0-flash`; the mock model is off; a test route that only reads (`GET /api/test/workflow/calls`) answers 404. `/app` holds no dump. |
| The app, by requests made inside the container | `/api/modules` lists chat, diagrams, evals, video, usage and workflow, all on. `/`, `/settings`, `/usage`, `/evals`, `/video` and `/workflow` answer 200. `/api/settings` names the new model, and the app's own check of it says it is allowed and takes tool calls. `/api/conversations` lists 4 chats. `/api/workflow/projects` answers 200 with an empty list. `/api/usage` has all three sections read from the real account, 30 days, and a balance that is bought minus used. No page and no answer contains a key. |
| The app, in a browser | `/workflow` has its one heading, the note that no project is tracked yet and the form for the first one. The sidebar has Evals, Video, Usage, Workflow and Settings. `/` lists the 4 chats, and the model picker offers `inclusionai/ling-3.0-flash` only. No console error or warning. |

**The token**

| Step | Result |
| --- | --- |
| `GITHUB_PAT` | A system variable the owner added during the upgrade. Length 93, and a fine-grained token by its first characters. Only the length and the kind were read. The repository is public (`"private": false` from GitHub), so a token with access to public repositories and no permission is enough. |
| `RUN_SMOKE=1 pnpm test:e2e --grep SMOKE-8`, with the token passed in as `GITHUB_TOKEN` (dev server, a throwaway Postgres) | **1 passed** (39.7 s; the test itself 1.9 s, against 0.14 s without a token). This is SMOKE-8's branch for a token, run for the first time: `github.status` is `ok`, the default branch is read, stages 1 and 2 are verified with links to github.com, stage 4 is not started, and the board's text does not contain the token. The run's log does not contain it either. |
| `PORT=3300 docker compose up -d`, with the token and the management key passed in | The app container was recreated from the same image. Health 200. In the container `GITHUB_TOKEN` has length 93. `/workflow`, `/api/workflow/projects`, `/api/modules`, `/api/settings` and `/` contain neither the token nor a key. All 15 tables have the same rows and hashes as after the upgrade, and the app lists 4 chats. |

This is the first time a stage was verified against the real GitHub with a token: Specify and Prepare, for the feature SMOKE-8 makes. Known issue 1 of the final acceptance now stands for stages 3 to 8 only, and the metric "responses to the browser that contain the token" was measured with a real token once: 0.

**Not done on this stack**

- **No chat was sent.** It would add a chat to the owner's data. The model was proved on the same code in the smoke run above. On this stack the settings and the app's own check of the model were read.
- **The reset route was not called to prove it is off.** If the mock setting were on by mistake, that call would empty every table. The container's setting was read, and a test route that only reads was asked. (The v1.5 record above says the reset route answers 404: it was called then, and should not have been.)
- **No project is registered and no hook is installed.** Those are the owner's steps. So the token was not seen at work on this stack, only in the smoke test on the same code.

**Known issues**

- **The port and the token are set by the command, not by a file.** `.env` has `PORT=3000` and no `GITHUB_TOKEN`. A plain `docker compose up -d` goes to a port Windows has reserved today, and it would recreate the app without the token, because the owner's variable is named `GITHUB_PAT` and Compose looks for `GITHUB_TOKEN`. Start it with both passed in, or add a system variable named `GITHUB_TOKEN`, or put the token in `.env`.
- **`.backups/` is not in `.dockerignore`.** The dumps are sent to Docker with the rest of the folder and stay in the build stage's cache on this machine. They are not in the image that runs. Adding the folder to `.dockerignore` is proposed to the owner.
- **A failing test of a secret would print the secret.** `expect(text).not.toContain(token)` in SMOKE-7 and SMOKE-8 prints the expected text when it fails. The run above wrote its log to a file and read it back with the token replaced. Changing the three assertions so that a failure prints no secret is a change to a spec, and is proposed to the owner.
- **To go back:** `docker tag canvas-chat-app:before-v16 canvas-chat-app:latest`, then start the stack. The v1.5 code should run on the upgraded database, since the migration only added tables; this was not tried. To remove the spare name: `docker rmi canvas-chat-app:before-v16`.

**The first tracked project**

The owner then asked for Canvas Chat to be registered on this stack. The project and its feature were added with requests to the app's own API, with the values given in the final report and a title for the card.

| Step | Result |
| --- | --- |
| `POST /api/workflow/projects` | 201. "Canvas Chat" for `dkmiller321/canvas-chat`, with the key `canvas-chat`, `CLAUDE.md`, `.github/workflows/ci.yml`, no upkeep workflow, and `docs/KIT_FEEDBACK.md` as the lessons log. |
| `POST …/features` | 201. `v1.6-workflow` on the branch of that name, titled "Workflow tracker (v1.6)". The spec is `docs/PRD.md` with the marker `## Addendum F`. The tests are the four stage specs and `e2e/workflow-helpers.ts`. The implementation is `src/modules/workflow` and `src/app/api/workflow`. |
| The board, read with the real token | 200 in 2.6 s. `github.status` is `ok` and the default branch is `main`. Prepare is **verified**: "`CLAUDE.md` and `.github/workflows/ci.yml` are on `main`", with a link to the file on GitHub. The other seven are not started, each with its reason: `docs/PRD.md` is on `main` with no line that starts with `## Addendum F`; no commit touches the feature's paths; the branch is not on GitHub; there is no commit for checks to run on; there is no pull request; no miss is logged; the project names no upkeep workflow. The answer contains neither the token nor a key. |
| A second read, and the strip's read | 9 ms and 8 ms. Both are kept answers. |
| The page | The picker shows Canvas Chat. The card is in column 1 with its second mark filled and seven empty. The status reads "GitHub's facts were read just now", there is no setup note, the strip says no activity yet, and the four metrics are 0. No console error or warning. |
| The database | `workflow_projects` and `workflow_features` have one row each. The other 13 tables are as they were after the upgrade, and the ten tables of the owner's data are as they were before it. |

This is the token at work on the owner's stack, and the first stage verified for Canvas Chat's own feature. Of the three stages Addendum F's metric names for this feature, one is verified: Define done and Build need the branch on GitHub. Specify needs the addendum on `main`. No hook is installed, so nothing is reported yet.

**After the push**

The owner then asked for the branch to be pushed and a pull request opened.

| Step | Result |
| --- | --- |
| Before the push | The lines this branch adds were searched for the shapes of a token or a key: none. The untracked `KICKOFF-v1.6-workflow.md` is the owner's own file and was left out. |
| `git push -u origin v1.6-workflow` | The branch is on GitHub at `23eb34c`, 11 commits ahead of `main`. |
| `gh pr create --base main` | Pull request 1, open and ready for review. |
| Refresh of the owner's board | 200 in 3.6 s, `github.status` `ok`, and the answer contains neither the token nor a key. The card moved from stage 1 to stage 6, with 1 waiting. |

What the board says for `v1.6-workflow` after the refresh:

| Stage | State | The sentence |
| --- | --- | --- |
| 1 Specify | not started | `docs/PRD.md` is on `main` with no line that starts with `## Addendum F`. |
| 2 Prepare | **verified** | `CLAUDE.md` and `.github/workflows/ci.yml` are on `main`. |
| 3 Define done | **verified** | The tests' first commit `444d3b5` came before the implementation's first commit `5b758d0`. |
| 4 Build | **verified** | `v1.6-workflow` is 11 commits ahead of `main`, and pull request 1 from it is open. |
| 5 Verify | not started | 2 of 2 checks are still running on `23eb34c`: `test` and `test`. |
| 6 Review | waiting | Pull request 1 is open with no approving review. |
| 7 Close loop | not started | No miss is logged for this feature. |
| 8 Maintain | not started | The project names no upkeep workflow. |

Each verified stage has a link to GitHub: the instruction file, the tests' first commit and the pull request. This meets the last open metric of Addendum F: Canvas Chat's own feature is verified for Prepare, Define done and Build, from facts on GitHub and with no hook installed.

Still open after this read: the checks had not finished, so Verify was not seen to pass or fail. Review waits on the owner, and GitHub does not let a pull request's author approve it (known issue 2 of the final acceptance). Specify needs the addendum on `main`, which the merge brings. The two checks have the same name because CI runs for the push and for the pull request.

**After the merge**

The owner then asked for the pull request to be merged.

| Step | Result |
| --- | --- |
| Before the merge | Pull request 1 was open at `6364aab`, the commit pushed from here, with no comment and no review. Both checks named `test` had passed on it, and GitHub called it clean to merge. Auto-fix was on at the owner's request and was never needed. |
| `gh pr merge 1 --merge --match-head-commit …` | Merged at 16:48 UTC as the merge commit `e5e134e`, with the parents `049e303` and `6364aab`. It was not squashed, so `main` keeps one commit for each stage. The branch `v1.6-workflow` was not deleted. |
| Local `main` | Fast-forwarded to `e5e134e`. The branch has no commit that `main` lacks. |
| The image the owner's stack runs | It was built before the last commits to the documents. Between the commit it was built from and `main`, only files under `docs/` differ, so it runs the code that is on `main`. |
| Refresh of the owner's board | 200 in 2.9 s, `github.status` `ok`, and no token or key in the answer. The feature is marked merged and stands at stage 8, with nothing failed and nothing waiting. |

What the board says for `v1.6-workflow` after the merge:

| Stage | State | The sentence |
| --- | --- | --- |
| 1 Specify | **verified** | `docs/PRD.md` is on `main` and holds the line `## Addendum F`. |
| 2 Prepare | **verified** | `CLAUDE.md` and `.github/workflows/ci.yml` are on `main`. |
| 3 Define done | **verified** | The tests' first commit `444d3b5` came before the implementation's first commit `5b758d0`. |
| 4 Build | **verified** | Pull request 1 from `v1.6-workflow` is merged. |
| 5 Verify | **verified** | 2 of 2 checks passed on `6364aab`. |
| 6 Review | not started | Pull request 1 was merged with no approving review. |
| 7 Close loop | not started | No miss is logged for this feature. |
| 8 Maintain | not started | The project names no upkeep workflow. |

What this shows:

- **Five stages are verified from the real GitHub, with a token, for the tracker's own feature.** Known issue 1 of the final acceptance now stands for Review, Close loop and Maintain only: none of the three has been verified against the real GitHub.
- **The check runs were read with a fine-grained token on a public repository**, as GitHub's reference said they could be.
- **The tracker did not pass Review.** The pull request was merged by its author with no approving review, and the board says so. The card stands at stage 8 all the same, because a merged feature does.
- **Define done was read from the pull request's head**, which GitHub keeps after a merge of any kind. The verdict did not depend on the merge being a merge commit.

Still not done on the owner's stack: no hook is installed, so no stage is reported and the live strip has not shown a real event there. No chat was sent. The two proposals above (`.dockerignore`, and the assertions that would print a secret) are unchanged.

**The hooks**

The owner asked for the hooks to be installed in this repository. Both files were taken from the setup panel of `/workflow` on the owner's stack, opened at `http://127.0.0.1:3300`, and not typed from memory.

| Step | Result |
| --- | --- |
| `.claude/` before | One file, `settings.local.json`, which was not touched. No `settings.json` and no `hooks` folder. Nothing under `.claude/` is tracked by Git. |
| The reporter | The text of `reporter-script` on the page was saved as `.claude/hooks/workflow-report.mjs`: 8,620 bytes, SHA-256 `028ac34d…7393`, the same hash as `REPORTER_SCRIPT` in `src/modules/workflow/reporter.ts`. `node --check` passed. |
| The hook | The text of `hooks-snippet` on the page became `.claude/settings.json`, with a final newline added and nothing else: one `PostToolUse` entry on `Write\|Edit\|Bash\|PowerShell` that runs `node` on the reporter with the address `http://127.0.0.1:3300` and the key `canvas-chat`, in the background. The file is new, so there was nothing to merge. |
| The tracker before | `workflow_events` held 0 rows. `…/live` answered `active: false` with no last event. |
| One run by hand | The hook's command was run with the input of the call that had just written `settings.json`. It exited 0, and event 1 was stored: `Write`, `.claude/settings.json`, branch `main`, no stage. No content was in the input, and none is in the row. |
| The hook by itself | The next tool calls of the same session were reported with no hand run: `Bash`, `PowerShell`, and the `Edit` that wrote this part, stored with the path `docs/VERIFICATION.md`. |
| A test run | `pnpm typecheck && pnpm test` (clean; 64 files, 953 tests passed) was stored as `Bash` with stage 5. The command itself is not in the row. |
| The tracker unreachable | The reporter run by hand against a port nothing listens on exited 0 after 183 ms. |
| The page | `live-strip` had `data-active="true"`, `live-last` named the tool and the path of the latest call, and the open list showed the ten latest. An edit of `docs/KIT_FEEDBACK.md`, the project's lessons file, was shown as Close loop: the tracker gave it stage 7 from its path, and the reporter had sent no stage. |
| The board | Unchanged: stages 1 to 5 verified, the card at stage 8. |

What this shows:

- **The live strip works on the owner's stack with real hook input**, from the Edit, Bash and PowerShell tools on Windows. The Write tool was shown by the hand run only.
- **The hook was live in the session that installed it.** A new session was expected to be needed. `.claude/` already held a settings file when the session started, and the new `settings.json` beside it was read at once.
- **No event was tied to a feature.** The repository is on `main`, and the one tracked feature's branch is merged and deleted. An event carries a feature only when its branch is a feature's branch, so no stage went to "reported" from these events. That path is covered by the mock suite only.
- **The copy is a paste.** A later change to the reporter in the source does not reach `.claude/hooks/workflow-report.mjs` until it is copied from the page again.
- **The address is this machine's.** A stack started on another port, or a plain `docker compose up -d` on port 3000, gets no events until the address in `.claude/settings.json` is changed. The reporter still exits 0.
