# KIT_FEEDBACK.md — self-improvement log

A running log of issues hit while building from this kit (`CLAUDE.md`, `KICKOFF.md`, `docs/PRD.md`, `docs/E2E_TESTS.md`, `.env.example`). Each entry records what happened, what it cost, and a concrete change for the next kit. The newest entries are at the bottom of each section.

Tags: **[env]** machine/setup · **[contract]** E2E_TESTS.md · **[prd]** PRD gaps · **[process]** CLAUDE.md/KICKOFF workflow · **[stack]** library/version surprises · **[agent]** my own mistakes

## Log

### 2026-09-24 · Kickoff and stage 0

1. **[env] Preconditions weren't checked before kickoff.** Docker Desktop wasn't running, the folder wasn't a git repo (every stage ends in a commit), `git user.name` was unset, and `.env` hadn't been copied. Each one needed a question to the user.
   - *Kit change:* add a `scripts/preflight.sh` (or a KICKOFF step 0) that checks `docker ps`, `git rev-parse`, `git config user.name`, `.env` present, Node/pnpm versions and free ports, and prints fixes.

2. **[env] Port 5432 was already taken by a local Postgres install.** Compose failed to bind. I moved it to 5433 and edited `.env.example`.
   - *Kit change:* default `POSTGRES_HOST_PORT` to something uncommon (e.g. 5433 or 55432) in `.env.example` and Compose from the start, and add the port to the preflight.

3. **[process] The approved-dependency list was too narrow for the PRD.** C2 (markdown + highlighting), D2 (Markdown round-trip), D9 (diff), a Postgres driver for Drizzle, and shadcn's own deps were all missing, which forced a blocking "ask before adding" question at kickoff.
   - *Kit change:* pre-approve `postgres`, `react-markdown`, `remark-gfm`, `shiki`, `@tiptap/markdown`, `@tiptap/extension-table`, `diff`, `radix-ui`, `lucide-react`, `clsx`, `tailwind-merge`, `class-variance-authority` in CLAUDE.md.

4. **[stack] Versions had moved past the model's training data.** The kit names packages but not versions. Installs got AI SDK v7 (LanguageModel spec **V4**), Next 16 and TypeScript 7 (the native port; I pinned `^5.9` so Next's type-check works). I had to read `.d.ts` files to learn the APIs.
   - *Kit change:* pin major versions in CLAUDE.md (e.g. `ai@7`, `next@16`, `typescript@5.9`), or ship a `package.json` skeleton with the lockfile.

5. **[contract] Tests-first baseline is slow.** 27 failing specs × 60 s timeout ≈ 27 minutes of dead time in stage 0.
   - *Kit change:* in stage 0 run only `--grep @stage0` plus `--list`, or set `timeout: 15_000` for the baseline run (`--timeout=15000`).

6. **[stack] Next 16 dev blocks `127.0.0.1` HMR origins** unless `allowedDevOrigins` is set. Playwright uses 127.0.0.1, so this is a warning plus possible flakiness.
   - *Kit change:* include `allowedDevOrigins: ["127.0.0.1"]` and `next dev -H 127.0.0.1` in the scaffold instructions.

7. **[prd] Mermaid conversion needs a DOM, but the tool contract implies the server saves version 1.** `@excalidraw/mermaid-to-excalidraw` only runs in the browser, so the browser has to save diagram v1 (DECISIONS #2).
   - *Kit change:* state this in the PRD's agent-tools table ("converted in the browser, which saves v1") so the builder doesn't have to discover it.

8. **[prd] `HOST=127.0.0.1` conflicts with running in Docker.** A server bound to 127.0.0.1 inside a container can't be reached from outside it.
   - *Kit change:* say "bind 0.0.0.0 inside the container, publish as `127.0.0.1:3000:3000`" in the PRD/CLAUDE.md.

### 2026-09-24 · Stages 1–4

9. **[stack] AI SDK: without `generateMessageId`, reply ids are not unique across conversations.** Persisting replies by id made chat B's reply overwrite chat A's. E2E-07 caught it.
   - *Kit change:* add to CLAUDE.md conventions: "pass `generateMessageId` to `toUIMessageStreamResponse`, and scope message upserts to their conversation."

10. **[contract] The isolated specs missed a real bug that a chained MCP walkthrough caught.** After a manual edit, closing and reopening the canvas showed stale text. Every spec starts from a fresh DB and never combines edit → close → reopen.
    - *Kit change:* add a scenario "manual edit, close canvas, reopen: the edit is shown" (and "close with an unsaved edit: it is still saved"). Also tell the MCP walkthrough to chain scenarios the way a user would, not only replay each spec.

11. **[contract] The mock's timing is too fast to observe with MCP round-trips.** The "Writing document…" status lasts about 50 ms, so step-by-step MCP calls never see it. I used an in-page MutationObserver instead.
    - *Kit change:* have the mock pause ~400 ms *after* the tool call as well (or stream tool input slowly), or say in E2E_TESTS §3 that transient states should be checked with an in-page observer.

12. **[agent] I added an assertion to E2E-13 that contradicted script S7** ("v3 contains `Use fresh beans. My note.`"). S7 inserts the conclusion between the two sentences, so the note moves to after "Enjoy responsibly.". It cost a failed run and a question to the user.
    - *Kit change:* when writing specs, derive any extra assertion from the mock script's exact output, and prefer checking the documented assertions only. Also, E2E_TESTS.md's note under E2E-13 ("still matches because the edit only appends after it") could say explicitly where the note ends up.

13. **[stack] The AI SDK masks tool error text in the UI stream by default** ("An error occurred."), so the user never sees why an edit failed.
    - *Kit change:* CLAUDE.md: "set `onError` on the UI stream to show tool-error messages (not other errors)."

14. **[process] The MCP sandbox has no `fetch`.** `browser_run_code_unsafe` code must use `page.request` for API calls. Also, Playwright's `getByText` is case-insensitive by default, which made a walkthrough check (`COFFEE` vs `Coffee`) pass falsely at first.
    - *Kit change:* add both to E2E_TESTS §3 (MCP walkthrough tips).

15. **[process] Stage-by-stage commits are awkward when shared UI spans stages.** The canvas panel (versions, quick actions, export menu, diagram editor) is one component, so the stage 3 commit contains code that is only verified in stages 4–7.
    - *Kit change:* either accept "stage N commit may contain later-stage code, verified later" in CLAUDE.md, or split milestones along component lines.

### 2026-09-24 · Stages 5–6

16. **[contract] Some P1 requirements have no mock script or scenario:** G3 skeleton diagrams, D9 diff view, and the "Ask AI" path for non-`shorten` instructions. They are built but only covered by unit tests and manual checks.
    - *Kit change:* add S14 `sketch a box` → `create_diagram` with `elements` (two rectangles + an arrow), plus scenarios for D9 ("Changes" shows a removal and an addition after E2E-12's edit).

17. **[contract] The MCP viewport (1280×720) is smaller than the spec viewport (1440×900).** The canvas is about 590 px wide under MCP, and drawing coordinates are proportional, so both happen to work. A fixed-coordinate drag would have diverged.
    - *Kit change:* state one viewport for both the specs and the MCP server (`--viewport-size` on the MCP server config).

18. **[process] Stages 5 and 6 passed on the first run** because the pure tool logic (`applyDiagramOps`) was unit-tested before it was wired up. That pattern worked well.
    - *Kit change:* in CLAUDE.md, have the builder write and unit-test all pure tool modules in stage 0/1, before any UI.

### 2026-09-24 · Stage 7

19. **[stack] Next 16 bans `react-dom/server` imports in the app bundle.** One route's import turned into a compile error that returned 500 from every route, including `/api/test/reset`, so all specs failed at `beforeEach`.
    - *Kit change:* CLAUDE.md stack notes: "no `react-dom/server` in route handlers; render export HTML from the Markdown AST." Also consider a stage-level smoke check (`curl /api/health` after each change) before running E2E.

20. **[agent][env] CRLF line endings silently broke scripted edits.** Search/replace scripts that match `\n` did nothing on files with `\r\n`, with no error. A feature (the settings link) went missing until an E2E spec caught it.
    - *Kit change:* ship a `.gitattributes` (`* text=auto eol=lf`) and `.editorconfig` in the kit. Tell the agent to use exact-match edit tools, or to assert that each scripted replacement matched.

21. **[contract] E2E-26 depends on accessible names that the selector contract doesn't list** ("Regenerate", "Edit message", "Save and send", "Conversation title"). I invented them while writing specs in stage 0.
    - *Kit change:* add `regenerate`, `edit-message`, `edit-message-input`, `edit-message-submit` and `rename-input` testids to the §1.5 contract, so specs and UI agree from day one.

22. **[prd] The E2E contract makes one PRD requirement impossible as written:** D9 "diff view before accepting" versus E2E-12, which applies edits immediately. I resolved it as "diff after apply, reject = restore" (DECISIONS #14).
    - *Kit change:* decide in the PRD whether AI edits need acceptance; if so, add an accept step to the scenarios.

### 2026-09-24 · Final acceptance

23. **[stack] `next build` evaluates route modules.** Anything that validates env at import time (a DB client created at module load) fails the Docker build, which has no `.env`. It only showed up at final acceptance, because local builds read `.env`.
    - *Kit change:* CLAUDE.md conventions: "create clients lazily; env is validated at first use/startup, never at import." Also run `docker compose build` in stage 0, not only at the end. The skeleton stage's "Done when" already says `docker compose up` works, so enforce it.

24. **[stack] Standalone output tracing drops Playwright's runtime files** (`browsers.json`), so server-side PDF export breaks only in the container. `outputFileTracingIncludes` didn't take effect for the dynamic route, and copying the packages in the Dockerfile fixed it.
    - *Kit change:* ship this Dockerfile snippet in the kit, and add "export PDF in the container" to stage 0's done-when (a trivial export route).

25. **[process] Final acceptance was the first time the Docker image ran.** Both container-only bugs above would have been found in stage 0 if each stage's checks included `BASE_URL=… pnpm test:e2e --grep @stageN` against Compose.
    - *Kit change:* make "build the image and run this stage's specs against it" part of every stage (it adds about a minute), or at least stages 0, 3 and 7.

26. **[env] No `OPENROUTER_API_KEY`, so the real-model path is unverified.** Everything tested is mock-only.
    - *Kit change:* KICKOFF could ask up front for a spend-limited key, or say explicitly that the smoke suite is optional. The mock should also cover the real provider's quirks (e.g. partial tool-input streaming, multiple tool calls in one step).

## Summary for the next kit (top 10 by impact)

1. A preflight script: Docker running, git repo + identity, `.env`, free ports (#1, #2).
2. Pin major versions of `ai`, `next`, `typescript` and friends, or ship a lockfile (#4).
3. Widen the pre-approved dependency list to what the PRD actually needs (#3).
4. Build and test against the Docker image from stage 0 (#23–#25).
5. Add a `.gitattributes`/`.editorconfig` for LF endings (#20).
6. Extend the testid contract with regenerate/edit/rename controls (#21).
7. Add scenarios for chained flows (edit → close → reopen) and for G3/D9 (#10, #16).
8. Settle D9 "accept before apply" in the PRD (#22).
9. Put the AI SDK gotchas in CLAUDE.md: `generateMessageId`, `onError` for tool errors, no `react-dom/server` (#9, #13, #19).
10. Speed up the tests-first baseline with a short timeout (#5).

### 2026-09-24 · After delivery: design pass

27. **[prd] The kit had no visual design direction.** "Open WebUI / Open Canvas / Excalidraw parity" was specified functionally only. The first build met every test but looked plain: raw-looking documents and uncoloured diagrams. The user had to supply reference screenshots after delivery.
    - *Kit change:* add a short `docs/DESIGN.md` with 2–3 reference screenshots, a type scale (UI vs reading font), a diagram house style (palette, fill style, grid), and a "definition of done" that includes an MCP screenshot review against the references at stages 3, 5 and 7.

28. **[contract] Tests guard behaviour, not aesthetics.** Every restyle passed all 28 specs unchanged, which is good, but it also means nothing caught the plain look.
    - *Kit change:* add a screenshot checkpoint to each UI stage in CLAUDE.md's workflow ("take MCP screenshots of the stage's screens, compare with DESIGN.md references, list gaps"). Optionally add Playwright visual snapshots for 3–4 key screens once the design settles.

29. **[process] The mock only produces trivial content** (a two-heading coffee guide, a three-box flowchart), so the UI was never exercised with realistic documents: tables, long lists, code, subgraphs.
    - *Kit change:* add a mock script with a rich document (tables, nested lists, quote, code) and a larger diagram (subgraph, decision diamond, data store), so both specs and screenshots cover real layouts.

### 2026-09-24 · v1.1 stages (8+)

30. **[contract] Stage tags don't grep cleanly past 9.** `--grep @stage1` also matches `@stage10`–`@stage15`, and `@stage[0-7]` matches `@stage1x`. Found while adding stages 8–15.
    - *Kit change:* use zero-padded or delimited tags (`@stage01`, or `@stage:1`), or tell the builder to grep with a trailing space (`"@stage1 "`).

31. **[contract] "Text present" assertions pass for invisible UI.** E2E-31's outline passed while the outline rail was hidden at the default canvas width. Only the MCP screenshot revealed it.
    - *Kit change:* use `toBeVisible()` for things a user must see, and state the viewport/canvas split in E2E_TESTS.md.

32. **[env] OS clipboard line endings differ** (Windows `\r\n`). Any clipboard assertion should normalise line endings.
    - *Kit change:* mention it in the harness section, next to the clipboard permission note.

33. **[process] Scope grew after delivery** ("parity with Open Canvas and leading editors"). The PRD's parity table was functional and incomplete (no toolbar, slash menu, branch, code canvas, diagram presets…).
    - *Kit change:* the PRD template should include a competitor feature matrix (rows = features, columns = reference products, plus an in/out-of-scope column), filled in during the brainstorm phase.

34. **[contract] "Contains" assertions miss misplaced content.** E2E-33/34 checked that the Markdown *contained* the new block, and passed while the block was inserted above the title. Only the MCP screenshot showed it.
    - *Kit change:* for editor scenarios, assert position (e.g. "after X", "title unchanged") or compare the whole expected document, not just `toContain`.

35. **[process] MCP walkthrough scripts have their own bugs.** `page.waitForFunction(async () => …)` never waits (a Promise is truthy), which produced a false failure for E2E-39. Real-click walkthroughs also need scene-to-screen coordinates for canvas apps.
    - *Kit change:* add MCP helper snippets to E2E_TESTS §3: wait on `waitForResponse`/`expect.poll`, and a `sceneToViewport` helper for Excalidraw (`(x + scrollX) * zoom + offsetLeft`).

### 2026-09-25 · v1.1 retrospective

36. **[stack] Library claims vs reality.** mermaid-to-excalidraw 2.2 lists class/state/ER support, but in this build they fall back to a flat image (with console errors). Only a spec that asserted "no image elements" (E2E-44) caught it.
    - *Kit change:* for every third-party conversion the PRD depends on, add an E2E assertion on the *shape* of the output (editable elements), not just "something rendered".

37. **[process] Screenshot reviews found 9 real UI defects the specs missed** in v1.1 alone: the hidden outline rail, the typing-after-click bug, a tinted active line, grey sequence actors, an arrow into empty space, an ER label overlapping boxes, the off-screen redraw, the stray Ask AI button, and the PDF task-list layout.
    - *Kit change:* make "MCP screenshot review, list defects, fix, re-shoot" a required step of every UI stage in CLAUDE.md, not an optional extra. It has the best defects-found-per-minute of any check in this build.

38. **[process] Unit-testing pure transforms first paid off again.** Layout, presets, the Mermaid fallback, the selection scope and the export renderers were all pure and unit-tested before wiring, so stages 12–15 mostly passed their E2E specs on the first run.

### 2026-09-25 · README

39. **[process] README screenshots had to be re-shot from scratch.** The build-time screenshots were unusable for a README: a mix of UI generations, the Next.js dev badge, a menu caught mid-fade, placeholder "Mock Title" chats, and toy-sized mock diagrams. Class and ER diagram layouts showed crossing or crowded edges with more than about four nodes, a real gap that the small mock scripts never exercised (since fixed: see VERIFICATION.md).
    - *Kit change:* add a final "README & showcase" stage: a seeded demo script (rich doc, named chats, larger diagrams of each type), shot against the production build at a fixed viewport into a committed `docs/images/`. Add a mock script with a 6+ node class diagram and ER diagram to E2E so layout crowding is caught during the build.

### 2026-09-25 · Stage 16 (diagram formats)

40. **[process] Unit tests passed and E2E passed first time, yet screenshots found 6 layout defects.** The label/text/containment assertions in E2E-50/51 were all true while frames overlapped and arrows cut through shapes. The fixes held only after geometric invariants went into the unit tests: no shape overlaps, frames enclose exactly their members, frames overlap only when nested, no arrow crosses a shape it doesn't connect, and labels sit outside frames they cross.
    - *Kit change:* for any auto-layout feature, the PRD should list the geometric invariants, and the kit should ship a reusable `layoutInvariants(scene)` test helper that every diagram spec calls.

41. **[stack] Grouped layout needs a compound (nested) algorithm from the start.** Keeping group members together within columns is a dead end for nested containers. Laying out each group on its own and placing it as one box is simple (about 250 lines here) and makes frame overlap impossible by construction.
    - *Kit change:* note in the diagramming stack guidance: "groups/containers → compound layout plus ports", and consider ELK (elkjs, EPL-2.0) as a pre-approved option if a project needs orthogonal routing.

### 2026-09-25 · First real-model run

42. **[process] The mock model hid a whole class of bugs.** Each of these would affect any real model, and scripted mocks never produce them: invalid Mermaid, verbose or garbled tool arguments, reasoning tokens consuming a tiny output budget, `null` in optional fields, and extra shape names. 11 app bugs surfaced in about an hour of real use.
    - *Kit change:* make a short real-model session (with a cheap model and a spend cap) a required step before calling any stage with LLM tool calls done. Also add "adversarial" mock scripts that send malformed tool input, `null`s and invalid diagram source, so specs cover the failure paths.

43. **[stack] Anything the model writes should be checked where the model can see the error.** Browser-only conversion (Mermaid) meant failures went unseen by the model, which then told the user it had succeeded. Every tool input should be fully validated in the tool's `execute`.
    - *Kit change:* add to CLAUDE.md conventions: "Tools must reject bad input with an actionable message; never defer validation to the client."

44. **[stack] Don't make the model re-type what the server already knows.** `rewrite_selection` required copying the whole selection verbatim. Bind server-known context in the tool closure instead.

45. **[process] "It looks cut off" needs a measurement, not a guess.** Four rebuilds fixed real races, but the actual cause was Excalidraw's floating toolbars over a correctly fitted canvas. Sampling `appState` through the test hook found it in one step.
    - *Kit change:* when a visual bug survives one fix, measure state (test hook, DOM rects) before changing code again.

### 2026-12-13 · v1.3 evals (stage 17)

46. **[process] A test suite that wipes the developer's database stops being run.** The E2E reset route truncates every table, so after the owner had real chats the suite was skipped (VERIFICATION, Sep 25), and a regression from that day's last commit sat unnoticed for weeks.
    - *Kit change:* the kit's Playwright config should start the app on its own throwaway database (a second Compose service or a `canvas_e2e` database), never on `DATABASE_URL` from `.env`. Then the suite is always safe to run.

47. **[process] One CI retry hid a test that failed half the time.** E2E-19 and E2E-22 failed 5 of 10 runs locally but passed CI on the retry.
    - *Kit change:* run CI with `--fail-on-flaky-tests`, or with no retries, so a flaky test is a failure.

48. **[process] A reference answer per case made the suite testable before any UI existed.** Each case carries a known-good reply. One unit test runs every reference answer through the real tools and expects a pass; another gives every check a bad answer and expects its failure. All six stage 17 E2E specs then passed on their first run.
    - *Kit change:* when a PRD has code-graded checks or validators, require both tests for each: a known-good input passes and a known-bad input fails.

49. **[stack] Tools that take their storage as a parameter were cheap to sandbox.** Moving the agent tools from direct database calls to an `ArtifactStore` argument touched seven files, and the 52 existing E2E specs guarded it.
    - *Kit change:* add to the CLAUDE.md conventions: "Agent tools receive their store as an argument; they never import the database."

50. **[stack] On Windows, stopping a background shell leaves `next dev` running.** The Node child kept port 3000 and kept working.
    - *Kit change:* note in CLAUDE.md: "after stopping the dev server, check the port and stop the `node` process that owns it."

### 2026-12-13 · v1.3 evals (stage 18)

51. **[process] Specs written before the UI caught two real races on their first run.** Both came from the helpers acting faster than a person: typing the next model id while the last was still being checked, and reading the table straight after opening a past run. Neither assertion had to change; the page did.
    - *Kit change:* keep "helpers do not wait between steps" as a rule in the E2E guidance. Fast, unpadded helpers are what expose stale-state bugs.

52. **[process] A hand-written walkthrough script can fail for its own reasons.** Two MCP scripts in this stage produced wrong-looking results (a duplicate model; `locator.all()` read before render). Each cost a few minutes of chasing an app bug that did not exist.
    - *Kit change:* in the MCP walkthrough step, say: "if a walkthrough result disagrees with a passing spec, check the script first: prefer auto-waiting locators, never `all()` straight after navigation."

53. **[process] Screenshot review again found what the specs could not** (4 of the 6 defects): a full progress bar after a cancel, misaligned rows, an unthemed native control, and a missing "after a retry" count. See #37.

### 2026-12-13 · v1.3 final acceptance

54. **[kit] Nothing in the kit asks for the PRD's success metrics to be measured.** Addendum C lists five. The acceptance steps in CLAUDE.md cover tests and walkthroughs only, so the metrics were measured only because I re-read the PRD. Measuring them found a check that failed a good answer, and two metrics that were not met.
    - *Kit change:* add a final-acceptance step: "Measure every success metric in the PRD and record the number, met or not." Write metrics so that one command or one run can measure them.

55. **[process] One real run of the new feature found three things the mock suite could not.** A check that failed a sensible edit, a failure message that said "4 before, 4 after", and model faults that arrive as provider errors. SMOKE-5 runs only four calls and would have found none of them. See #42.
    - *Kit change:* for a feature that judges model output, the smoke scenario should run the whole feature once on a cheap model under a spending cap, and the step should say "read every failure reason".

56. **[env] `docker compose -p <name>` with an override file gave a clean acceptance stack beside the owner's real one.** A second project name gets its own containers, network and volume, so `down -v` cannot touch the owner's data.
    - *Kit change:* write the final-acceptance command this way in CLAUDE.md, with the mock-model override file in the repo. See #46.

### 2026-12-14 · Scoring fix after acceptance

57. **[process] I reported a gap between the code and the PRD as a change to the PRD.** The PRD already scored "no tool call where one was needed" as a fail. The code scored it as not run, and I told the owner that fixing it "would change the PRD's scoring rule". Re-reading the rule took one command.
    - *Kit change:* in "Stop and ask", add: "Before saying a change alters the PRD or a test, quote the line it alters." Also list each PRD scoring or business rule in the stage's unit-test plan, one test per clause.

58. **[env] Port 3000 could not be bound after a restart.** Windows had reserved ports 2596 to 3395 (`netsh interface ipv4 show excludedportrange protocol=tcp`), so `next dev` failed with `EACCES`. The dev script and the Playwright config both hardcode 3000, so the suite ran only by starting Next by hand on another port and setting `BASE_URL`.
    - *Kit change:* read the dev port from one variable (for example `E2E_PORT`, default 3000) in both the dev script and the Playwright config.

### 2026-12-14 · v1.4 contract (modules and video)

59. **[contract] A setting for a later stage made an earlier stage's scenario impossible on paper.** The switched-off run starts the server with `DISABLED_MODULES=evals,video`, and my first draft also said an unknown id stops the app at startup. E2E-68 is a stage 19 scenario, and Video is not a module until stage 20, so stage 19 could never have passed. Found by reading each scenario against the PRD's stage table before any code was written. The rule is now "an id with no module is ignored".
    - *Kit change:* when one contract covers several stages, add a check to the kit's contract step: "for each scenario, can it pass at its own stage with nothing from a later stage?"

60. **[contract] One scenario needs the server started differently, so the suite now needs two runs.** Playwright starts one server per config. E2E-68 has its own tag (`@modules-off`) and its own switch (`MODULES_OFF=1`), and every other run leaves it out, so "all scenarios pass" is two commands.
    - *Kit change:* E2E_TESTS.md §1 should list every run the suite needs (default, switched-off, smoke), and the per-stage checklist in CLAUDE.md should name them.

61. **[contract] The draft test reset would have emptied the whole media folder.** A mock run pointed at the owner's folder would have deleted their clips, the same kind of loss as the suite wiping the owner's chats (#46, #56). The reset now deletes only the files of the clips it removes, and the Playwright config pins the suite's own `MEDIA_DIR`.
    - *Kit change:* a test reset should say what it deletes row by row, never "everything in a place", and the suite should pin every storage path it writes to.

### 2026-12-14 · v1.4 modules (stage 19)

62. **[stack] The framework's "one place for cross-cutting rules" had a cost for every request.** A Next 16 `proxy.ts` would have switched a module's routes off in one file. The bundled guide says a proxy makes Next buffer every request body (10 MB limit) and needs a constant matcher. I chose a gate in each route plus a unit test that proves none was missed.
    - *Kit change:* in CLAUDE.md's stack notes, add: "Before adding a proxy (middleware), read its guide in `node_modules/next/dist/docs/` for what it changes for requests that it does not touch."

63. **[process] A new test that enforces a rule on the source tree passed on its first run, which proved nothing.** I broke each rule once on purpose (a forbidden import, an unwrapped handler, an ungated layout) and watched three tests fail with the file's name.
    - *Kit change:* in the per-stage checklist: "for a test that checks the code's structure, break the rule once and record that the test failed".

64. **[process] Code that pure unit tests reach must not read the environment.** Building the chat tools from the module list read `DISABLED_MODULES`, and 40 unit tests that have no environment failed. One run of `pnpm test` caught it.
    - *Kit change:* add to Conventions: "functions that build model calls or tool sets take what they need as arguments; they do not call `env()`", or name the functions that may.

65. **[env] The reserved port (#58) cost five manual server starts in this stage.** The Playwright config now reads `E2E_PORT`, so `E2E_PORT=3456 pnpm test:e2e` starts its own server. Before that, the config's own way of starting the switched-off server could not be exercised on this machine at all.
    - *Kit change:* put the port variable in the kit's Playwright config from the start (the change #58 asked for).

66. **[tooling] The harness refused one long shell command built from many heredocs**, because it could not be sure how the shell would read it. Nothing ran. Writing each file with the file tools worked.
    - *Kit change:* in KICKOFF.md's working notes: "create and edit files with the file tools; keep shell commands short and single-purpose".

### 2026-12-14 · v1.4 video (stage 20)

67. **[contract] A stage that ships an API with no page collided with an earlier scenario.** E2E-67 opens every module's sidebar link and expects 200, and stage 20 lists Video before its page exists. The module type had tied "can be switched off" to "has a sidebar entry". I split the two (`routes` and `page`), which the API contract already did.
    - *Kit change:* when a milestone delivers part of a feature, the contract should say how the feature shows up in every list during that stage (sidebar, module list, settings).

68. **[process] Reading the provider's current guides before porting the adapters found two changes since ClipGen.** A video job can now end as `cancelled` or `expired`, and per-second prices come under several key names. Both would have shown up only on a real run.
    - *Kit change:* for a port, the PRD's risk table should name the external documents to read again, and the stage's checklist should record the date they were read.

69. **[process] Writing the engine against three small interfaces paid for itself at once.** Storage, files and providers come in as arguments, so 25 engine tests run in a tenth of a second with no database, and all eight E2E scenarios of the stage passed on their first run.
    - *Kit change:* add to Conventions: "background work takes its storage and its providers as arguments, so its rules are unit-tested without a database or a network".

70. **[contract] "400 with `{ error }`" did not say what the error should read like.** A unit test of the request schema found that an unparseable body answered with the validator's own words ("Invalid input: expected object, received null"). It now answers with a sentence.
    - *Kit change:* in E2E_TESTS.md's API rules: "every `error` is one sentence a person can act on", and list a body that is not JSON among the refused bodies.

71. **[process] The unit-test list in the contract (§7.6) was the most useful page of the stage.** Each line named a rule that no browser test could reach (the 60-second still, one job for two requests, the cost of a call), so none of them was left to chance.
    - *Kit change:* keep that section in every kit, and write it before the E2E scenarios, not after.

### 2026-12-14 · v1.4 video (stage 21)

72. **[contract] The selector table was enough to build the page in one pass.** Every element the specs touch had a name, its attributes (`data-status`, `data-usd`, `data-spent`) and one line on when it exists, so all six scenarios passed on their first run.
    - *Kit change:* none. Keep "attribute and when it exists" as columns of the selector table.

73. **[verification] The specs could not see that the picture was the wrong shape.** A wide clip's still was drawn in a tall frame, because a width and a maximum height do not keep an aspect ratio. Every assertion passed; a screenshot in the MCP walk showed it in a second.
    - *Kit change:* in CLAUDE.md's step 4, add: "take a screenshot of each new page in each of its main states and look at it; a passing spec says nothing about layout".

74. **[process] The mock's pictures are one flat colour and one shape**, so a screenshot of the Video page says little, and the README has no picture of it. A real one costs a real clip.
    - *Kit change:* ask for fixtures that look like the real thing (a photo-like still per shape), or plan one paid run for the README's screenshots and say so in the PRD.

75. **[contract] "Usable on mobile" has no scenario**, and the shell's sidebar does not fold on a narrow window. A new page inherits that and cannot fix it alone.
    - *Kit change:* either drop the sentence from the PRD or add one scenario at a phone-sized viewport to the first stage that builds the shell.

### 2026-12-14 · v1.4 video (stage 22)

76. **[contract] An upload scenario did not say what an empty file part means.** Node's form parser turns an unnamed empty part into an empty string, so the first reader refused a form with no picture chosen.
    - *Kit change:* for every upload in the PRD, state the three cases in the scenario: no part, an empty part, and a part that is not the expected type.

77. **[workflow] A full regression run takes six minutes, and source files must not change while it runs.** The time was used to read and plan the next stage.
    - *Kit change:* say in CLAUDE.md that the wait is for reading and planning only, so nobody edits imported files under a running dev server.

### 2026-12-14 · v1.4 Chat and Diagrams split (stage 23)

78. **[contract] "Through its declaration" could not be met for browser code, and the PRD did not say so.** A declaration holds server work (startup, reset), so the browser cannot import it. The owner had to choose between a second, browser-side registry and a declared import.
    - *Kit change:* when a PRD asks for a plug-in seam, have it say for each seam whether it is server-side, browser-side or both, and name the mechanism for the browser side.

79. **[workflow] A refactor stage needs a test that pins the fixed strings before any file moves.** The model's instructions were split between two modules; a unit test holding the old text caught nothing, but only because it was written in the same step as the split.
    - *Kit change:* for a "no behaviour change" stage, list in the PRD the long fixed strings (prompts, error messages) and ask for a pinning test first.

80. **[workflow] Moving 79 files by hand would have taken the stage's whole budget.** One script moved them with `git mv` and rewrote 134 import paths, and the type checker listed what was left: 26 errors, all in importers of symbols that changed module.
    - *Kit change:* tell the builder to move files with a script that rewrites imports, and to stage a checkpoint before each scripted edit so a failed one can be undone.

### 2026-12-14 · v1.4 final acceptance

81. **[contract] One container run cannot pass a scenario that needs different startup settings.** E2E-68 needs two modules switched off at startup, so final acceptance needed a second start of the container and a second run. The acceptance steps in CLAUDE.md list one.
    - *Kit change:* when a scenario needs its own startup settings, have the kit's acceptance steps list one container start and one run for each set of settings.

82. **[workflow] Success metrics that need real spending stay open at acceptance.** Four of the seven metrics of this version need a real clip, and the builder may not spend money unasked.
    - *Kit change:* have the PRD mark each success metric as "measured by the builder" or "measured by the owner after hand-over", and have the final summary list the second kind as the owner's first steps.

### 2026-12-14 · v1.5 usage engine (stage 24)

83. **[contract] A fake account with named scripts and a call counter made the cache testable.** The scenarios pick a script through a test-only route and read how many calls each endpoint received, so "a reload does not call OpenRouter again" is asserted, not assumed. All four API scenarios passed on the first run.
    - *Kit change:* for any module that reads an outside service, have the E2E contract define a scripted fake with named scripts, a route that picks one, and a route that reports the calls made.

84. **[docs] The provider's API pages were not where memory put them.** Four guessed URLs answered 404; the right pages were found through the docs index file. The real account then answered in the documented shape on the first try.
    - *Kit change:* have the kit tell the builder to start from a provider's docs index (`llms.txt` or the sitemap), to write the date the reference was read beside the client, and to make one read-only call against the real service before the stage is recorded.

85. **[env] The owner put the key in a Windows system variable, in lowercase.** A session that is already running does not see a new system variable, Windows ignores the case of the name, and a Linux container does not. The builder had to copy the value into each server it started, without printing it.
    - *Kit change:* have the kickoff prompt say that secrets go in `.env` under the exact upper-case name, and have the builder check that a secret is present by its length, never by its value.

### 2026-12-14 · v1.5 usage page (stage 25)

86. **[design] Two lines in the PRD settled the chart before it was drawn.** "The chart is drawn as plain SVG" and "the chart's numbers are also in a table" left nothing to ask the owner: no library to approve, and the text alternative was already a requirement. The page passed its five scenarios on the first run.
    - *Kit change:* when a feature has a chart, have the PRD name its form, whether a library may be added, and its text alternative.

87. **[contract] A format rule needs its edge cases written down.** "Two decimals from $1, three below" has no answer for zero or for a charge below a tenth of a cent, and both turn up in a real account on the first day. The builder chose (`$0.00` and `<$0.001`) and recorded it.
    - *Kit change:* have every format rule in the E2E contract list zero, a negative value and a value below its precision, each with the expected text.

88. **[tooling] An edit script silently changed code it was not meant to.** A replacement string holding a template literal lost a `$`, because `$$` is an escape in `String.replace`. The unit tests failed within a minute and named the line.
    - *Kit change:* have the kit's working rules say that a scripted edit passes its replacement as a function, and that the unit tests run after every scripted edit, before anything else is built on it.

89. **[workflow] The real service was read once, by hand, before the page existed.** One read-only call through the half-built module showed that the app's key is one of several on the account, so the account's 30 days and the key's spend differ by a lot. The page's wording was written with that known, not found out at acceptance.
    - *Kit change:* for a module that reads an outside service, have the stage that builds the client end with one real read-only call, and have its record say what the real data showed that the mock did not.

### 2026-12-14 · v1.5 final acceptance

90. **[contract] "Files the module needs" left out the tests and docs that name every module.** Addendum E listed route files, the module list, env, `.env.example` and one Compose line. The build also had to touch two tests that list every module, the env test, the Playwright settings and two docs. None is a flaw in the module structure, but the metric reads as missed.
    - *Kit change:* have the PRD's "files outside the module" metric list test files, test settings and docs as expected, so that only a change to shell or core source counts as a gap.

91. **[env] A secret passed through Compose can be checked without printing it.** `docker exec … sh -c 'test -n "$NAME" && echo set'` showed that the new Compose line carries the key into the container, and that Compose on Windows resolves an upper-case name from a lower-case system variable. `docker compose config` would have printed the value.
    - *Kit change:* have the kit's acceptance steps check each secret inside the container by presence and length, and warn against `docker compose config` in a recorded session.

92. **[workflow] The paid-for and the free smoke tests are different decisions.** SMOKE-7 only reads the account, so it ran with the rest. SMOKE-6 spends money and stayed skipped behind its own switch. One switch for both would have blocked the free one.
    - *Kit change:* have the E2E contract give every smoke test that spends money its own switch, and say in the test's first line what it costs.

### 2026-12-14 · v1.5 on the owner's stack

93. **[workflow] Acceptance on fresh volumes says nothing about an upgrade.** The container under test always started from an empty database. The owner's database was two migrations behind, which nobody had recorded, and the hand-over note said "there is no migration". The upgrade went well because the pending migrations were read and the database was dumped first.
    - *Kit change:* have the kit's hand-over steps start with the migrations the owner's database has not yet had, a dump of it, and a row count of every table before and after the upgrade.

94. **[env] A reserved port stops a container as it stops a dev server.** Windows had reserved the range that holds port 3000, so the rebuilt app could not publish it. Entry 58 saw the same with `next dev`; the Compose file still defaults to 3000.
    - *Kit change:* have the kit's Compose file take the host port from a variable documented in `.env.example`, and have the hand-over steps check the port against the reserved ranges before the stack is started.

### 2026-12-14 · demo recording, and a fix after v1.5

95. **[verify] A scripted demo found a fault that 96 scenarios and a hand walk had not.** The demo scrolls with the mouse wheel and is watched as a picture; the scenarios click and read. On the Usage page a hidden table caption made the whole document scroll, sidebar included.
    - *Kit change:* have the kit's page scenarios end with one check that the document is no taller than the window on every page inside the shell, and have the hand walk of a new page include scrolling it to its end with the wheel.

96. **[verify] A voice-over can be checked without ears.** Each clip was sent back through speech-to-text and compared word for word with the script, and the mixed track was measured for silences and loudness. Picture and voice were lined up by a black flash that the mix finds in the recording, because the recorder starts one to two seconds after the page opens, and not by the same amount each time.
    - *Kit change:* when a build includes recorded media, have the kit ask for a machine check of each part (words heard against the script, gaps, loudness, frames at known times) and say plainly that tone was not judged.

### 2026-12-21 · v1.6 contract (Workflow tracker)

97. **[contract] Reading the hook docs before writing the contract changed the design.** The plan was an HTTP hook pointed at the ingest endpoint. The reference says an HTTP hook posts the whole hook input, and for `Write` that includes the file's content, which the owner had ruled out. The hook became a command that runs a small reporter.
   - *Kit change:* when a feature rests on another tool's format, the kickoff should say "read its current docs before the contract", not only "before the code". This kickoff did, and it paid off.

98. **[contract] A provider's reference has a permissions block for each endpoint, and it disagreed with what I remembered.** GitHub lists no fine-grained personal access token for check runs, except on public repositories. A read-only token on a private repository would have shown Verify as empty for ever. Fifteen minutes with the docs found it; the fake would never have.
   - *Kit change:* for a read-only integration, the contract step should list each endpoint with the token type and permission it needs, copied from the provider's docs with the date.

99. **[contract] One of the owner's gates cannot be met by a solo owner.** "The pull request has an approving review" needs a second account, because GitHub does not let an author approve their own pull request. The addendum keeps the rule, shows the stage as waiting, and makes it the first open question.
   - *Kit change:* when a gate depends on another service's rules, check that the person the kit is for can pass it.

100. **[contract] "Current stage" had two honest readings.** A card can sit where the work has got to, or in the first stage whose gate has not passed. The second would have held this repository's own feature in Specify for the whole build. Writing the pure function's cases down before the contract showed the difference.
   - *Kit change:* a kickoff that asks for a board should say what moves a card.

101. **[contract] A stage with no outside service still has to survive the next stage's fake.** Stage 26 has no GitHub; stage 27 adds a fake that verifies stages. The stage 26 scenarios track a repository the fake does not know, so their states hold at every later stage. The same kind of find as #59 and #67, again made by reading each scenario against the stage table.
   - *Kit change:* keep the kickoff's step "every scenario can pass at its own stage"; add "and still passes at every later one".

### 2026-12-21 · v1.6 tracker engine (stage 26)

102. **[workflow] "Review that stage's diff" needs a diff that holds still.** The reviewer takes ten minutes, and the build does not wait. Staging the stage's files gave it `git diff --cached` to read while the next stage's new files were written beside it; files of the stage itself were left alone until it reported.
   - *Kit change:* the kickoff's review step should say how to freeze the diff (stage it, or review the commit), and that the next stage may start in new files meanwhile.

103. **[verify] A fresh reviewer read the framework's source, and found what no scenario asked.** Next answers `OPTIONS` itself for any route file that does not name it, and it does so for a switched-off module too. The reviewer found it in `node_modules`; one `curl` on a switched-off server confirmed it. Every module has had it since v1.4.
   - *Kit change:* the off-switch scenario should send one method the route does not name.

104. **[workflow] The formatter is not in the stage's list of commands.** `pnpm format:check` is in the repository and in earlier verification tables, but not in CLAUDE.md's Workflow step 2. Run late, it re-laid 26 files, three of them specs that were already committed.
   - *Kit change:* name every check a stage must pass in the one list the build follows.

105. **[env] One dev server for a folder.** Next 16 refuses a second `next dev` in the same folder. The hand walk of a switched-off scenario has to stop the first server, which the walkthrough step does not say.
   - *Kit change:* the MCP step should say which scenarios need a server of their own, and that it replaces the first.

### 2026-12-21 · v1.6 GitHub facts (stage 27)

106. **[verify] The one real call earned its place in fifteen requests.** The fake's histories were tidy: tests first, or code first. The real repository's tests and code began in one commit, so the obvious paths fail "tests before code", truthfully. It also showed a spec file fetched once for each feature, and that a read with no token spends a quarter of the hour's allowance.
   - *Kit change:* keep the real call, and ask for it earlier: before the fake's scripts are final, so one script can copy the awkward real case.

107. **[contract] A fake has no second page.** Every list in the scripted GitHub fits in one answer, so nothing in the suite could notice a client that read only the first 100 check runs and called the stage verified. The fresh reviewer found it by asking what happens at 101.
   - *Kit change:* for an outside service that pages, section 9 should name one unit test for each list: an answer on a later page that changes the verdict.

108. **[contract] A call ceiling written before the client meets the service's permissions.** "At most 8 calls for a feature" was written from the documentation. A fine-grained token is refused a commit's check runs on a private repository, and the fallback is a ninth call. The ceiling now holds for the common case and is one over for that token.
   - *Kit change:* when the contract sets a call budget, make the real call first, with the kind of token the owner will use.

109. **[verify] A race found by reading, closed by changing what is stored.** A request read its rows, a write emptied the keep, and the request then asked for facts with the old rows. No test could have met it by chance. The fix was not a lock: the keep now holds the question beside the answer.
   - *Kit change:* in the reviewer's brief, ask by name for interleavings of a read and a write on anything that is kept.

110. **[workflow] A reviewer given the build's decisions checks them, too.** The ten decisions went into the brief as intended behaviour. It came back with two of them set against the contract's own words (the first 100 reviews are the oldest; a link to a file that was never looked for). One was fixed and one recorded with its reason.
   - *Kit change:* the review step should say: list the choices made where the contract was silent, and ask the reviewer to test each against the contract's wording.

111. **[verify] A hand check for wiring that only a database can show.** That each of eight writes empties the keep is one line in each handler, and no unit test reaches it without a database. A forty-line script against the dev server counted GitHub calls before and after each write.
   - *Kit change:* where a rule is "every write does X", name the scenario that walks every write, not three of them.

### 2026-12-21 · v1.6 the page (stage 28)

112. **[workflow] The index is one stage and the working tree is the next.** While a reviewer read the staged diff, the next stage was written as new files beside it. That held until one staged file needed the next stage's wiring. The stage was then committed from the index, and anything the review asked for in that file had to be made twice: in the staged copy and in the working copy.
   - *Kit change:* where a kit asks for a review of each stage and for no waiting, say how the two meet: stage the stage, write the next one in new files, and leave a staged file alone until the review is in.

113. **[verify] The walkthrough found what the suite could not ask.** All four scenarios passed on their first run. The hand walk then found the board a few pixels wider than a 1280-pixel window, a column header that read "1 Specify 1", and a heading order that skipped a level. None is an assertion in section 9, and each is a thing the owner would have seen in the first minute.
   - *Kit change:* ask the walkthrough for three looks the specs do not take: the page at the width the owner uses, the page in the dark theme, and the order of its headings.

114. **[contract] "Asking never calls GitHub" needed a second sentence, and the build wrote the wrong one.** The strip may not call GitHub. After a change made elsewhere nothing is kept, so the strip has no facts to give, and the contract did not say what the page shows then. The build chose to read the board once from the timer, and the reviewer set that against the contract's own words. It was taken out.
   - *Kit change:* for every "this request never does X", the contract should also say what the caller shows when X was needed. And a choice made where the contract is silent should first be read against the sentences that are not.

115. **[verify] An assertion on text decided the markup.** E2E-106 asserts that a row contains the API's sentence, backticks included. The page wanted code set as code, without the backticks. Both hold: the backticks are in the text and hidden from the eye. A "contains this sentence" assertion binds the markup, and that is better known before the design than after it.
   - *Kit change:* when a scenario compares a page's text with an API's sentence, say whether marks of formatting belong to the comparison.

116. **[verify] The reviewer scripted the app's own server.** It bundled the staged components and answered their requests itself: a 200 that was not JSON, a 404, a request that hangs. One bad answer stopped the page's timer for good. The suite's server never answers badly, so no scenario could have shown it.
   - *Kit change:* for a page that polls, section 9 should list unit tests for its reads: an answer that is not the expected one, no answer, and one that never comes.

### 2026-12-21 · v1.6 misses, metrics and setup (stage 29)

117. **[build] The page drifted from the page section of its own addendum.** The addendum puts the form that adds a feature in Setup. The build opened it above the board, where it read well, and all four scenarios passed: they find the form by its test ids, wherever it is. It was found by reading the page section against the page, line by line, before the review.
   - *Kit change:* the workflow for a stage that builds a page should have a step before the review: read the PRD's page section against the page as built, one numbered part at a time. A scenario cannot see where a thing is.

118. **[build] A program that may never fail hides its own bugs.** The reporter exits 0 whatever happens, and prints nothing, so that it cannot fail a tool call. A draft of it passed a fraction of a millisecond to `AbortSignal.timeout`, which throws; the catch-all swallowed it and the reporter sent nothing, quietly. It was found by running a copy with the error printed.
   - *Kit change:* when the contract says "never fails", it should also name a way to see why nothing happened (a variable that makes it print), or list a unit test that the program does send in the plain case. This build has the second.

119. **[verify] A field's hint inside its label becomes its name.** The form's hints were inside each `<label>`, so the key's name for a screen reader was the label and two sentences. Nothing failed. A hand walk that looked for the field named "Name" typed into the key, because the key's hint has the word "names" in it, and the walk timed out.
   - *Kit change:* section 9's accessibility line for a form should say that a field's name is its label alone, and one scenario should find a field by its exact name.

120. **[verify] A test read the clock before the thing it timed.** A unit test of the fake GitHub asked "is the upkeep run 2 days old?" with `Date.now()` read before the fake dated the run. A millisecond between the two made it 1.99 days, and the test failed once, in one full run of 949 tests, three stages after it was written.
   - *Kit change:* a rule for the kit's test notes: when a test compares a time with now, the thing under test runs first and the clock is read after, or the clock is passed in.

121. **[contract] "A shell command that runs tests" was specified by examples of one kind.** Section 9.6 says the test commands of the common runners are stage 5 and other commands are not. The build tested eighteen commands that run tests and eight plain ones that do not. The reviewer tried text that only looks like a run: a commit message with "pnpm test passes" in it, a here-document, `vitest --version`, Gradle with `-x test`. All reported Verify. It also found twenty-eight real runs that reported nothing (`pnpm vitest run`, `pnpm -r test`, `env CI=1 pnpm test`, `pnpm.cmd test`).
   - *Kit change:* when the contract asks a program to recognise a kind of input, section 9.6 should name three lists: what must count, what must not, and what looks like it and must not (quoted, inside a message, asking for the version).

122. **[verify] The review's worst finding was outside the diff.** Stage 29's page reads the board again after each write. That reached a line of stage 27's keep which dropped a read under way, so two reads of GitHub ran for one project. Stage 27's own review could not see it: nothing wrote during a read then.
   - *Kit change:* the brief for a stage's reviewer should say that code from earlier stages is in scope wherever this stage calls it in a new way, and ask for those calls by name.

123. **[contract] Two words for two folders.** W19 says "the file's path inside the repository", and section 9.6 says "a file outside the project". The build took the project's folder, the one Claude Code was started in. Started below the repository's top, every path was wrong or missing.
   - *Kit change:* where a contract speaks of a path, it should say which folder the path is counted from, and what happens when the tool is started in a folder below it.

124. **[build] A test of a program with a time limit started fifty of them at once.** The reporter stops itself after 1.5 seconds. A unit test ran 52 reporters together; the slowest ran out of time before it had posted, and the test failed on its own load. It was also the reviewer's sixth finding, made by accident.
   - *Kit change:* a note for the kit's test rules: programs with a time limit are run a few at a time in tests, and the number is written down.

125. **[verify] A reviewer's "not checked, a guess" is the builder's next probe.** The reviewer guessed that Node 18 may take `localhost` for `::1` while the app listens on `127.0.0.1`, and could not check it without Node 18. One flag on Node 22 (`--no-network-family-autoselection`) showed it in a minute: connection refused. The owner's own container listens on `127.0.0.1`, so every event from a page opened at `localhost` could have been dropped in silence.
   - *Kit change:* the workflow should say that each line under a review's "not checked" is either probed or recorded as a known risk, by name. None is left as it is.

### 2026-12-21 · v1.6 final acceptance

126. **[verify] A model named in a settings file can be gone by the next version.** The smoke run failed at its first test because OpenRouter no longer serves the one model `.env` allows. Nothing in the build had touched the chat. It cost a failed run and a search to find out, and one free request to the provider's public list of models would have said so first.
   - *Kit change:* final acceptance should check, before the paid smoke run and for free, that every model the settings allow is in the provider's list, and report a missing one as a matter of the settings, apart from the build.

127. **[verify] Smoke tests that only read should not wait behind one that spends.** The smoke tests run in order and stop at the first failure. The two that cost nothing and need no model (the real key's usage, a real repository's board) were hidden by a failed chat and had to be run by name.
   - *Kit change:* the template for smoke tests should put the read-only ones first, or outside the series, so a failure of the model does not hide them.

128. **[verify] The kit should say who may choose a stand-in model.** With the owner's model gone, five siblings from the same maker would have run the smoke tests for well under a cent. The list of allowed models is how the owner limits what their key pays for, so the builder did not choose one. It is the right default and it leaves five tests not run.
   - *Kit change:* CLAUDE.md should say it in a line: the builder never bills a model the settings do not allow; the owner may name a fallback model for smoke runs in the settings.

129. **[verify] A hand walk reads what a person can see, and a spec may read more.** A table row inside a closed disclosure has text for the spec (`toContainText` reads the element's text) and none for the walk (`innerText` is empty until it is opened). The walk first recorded a mismatch that was its own.
   - *Kit change:* the walkthrough step should say: when a walk and a passing spec disagree, find out which of the two a person would agree with before calling it a fault. Here the page was right, and the walk had to open the table.

130. **[verify] The browser tool of the walk cannot write a file.** E2E-112 says to save the script shown on the page and run it. The walk could read the text and could not save it, so it ran a file made from the source and showed the two are the same by their SHA-256.
   - *Kit change:* a scenario that needs something taken from the page onto the disk should say how a hand walk may prove it is the same thing, for instance by a hash.

### 2026-12-22 · v1.6 smoke run with a stand-in model

131. **[verify] A pass that comes back fast needs a look at what answered.** Seven smoke tests passed in 50 seconds, each real-model test in 1.7 to 3.3 seconds, which is how the mock model behaves. The pass marks could not tell the two apart. The database could: the conversation's model, the tool call behind each artifact, and the token counts and cost of the eval results.
   - *Kit change:* the smoke step should end by reading back, from the database, which model answered and how many tokens it used, and write that next to the pass count.

132. **[verify] One run with another model needs no edit to the settings file.** The owner approved a stand-in for one run. Passing the three model settings in the environment of the command was enough, because neither dotenv nor Next replaces a variable that is already set. dotenv's line "injected env (8)", for a file of 13 names, showed the five passed in were kept, and the conversation stored the stand-in's name. The settings file was read before and after and is the same.
   - *Kit change:* CLAUDE.md's smoke step should give the one-run form (`ALLOWED_MODELS=… DEFAULT_MODEL=… TASK_MODEL=… pnpm test:e2e --grep @smoke`) for an owner who names a fallback, and say that `.env` is not edited for it.

### 2026-12-22 · v1.6 on the owner's stack

133. **[verify] Proving that a destructive test route is off by calling it bets the owner's data.** The v1.5 upgrade called the reset route on the owner's stack and read its 404. Had the mock setting been on, the proof would have emptied every table. This time the setting was read in the container and a test route that only reads was asked.
   - *Kit change:* the steps for a real stack should name a read-only test route for this proof, and say that the reset route is never called outside a throwaway database.

134. **[verify] A number about a migration, written without counting.** The final acceptance said the migration creates five indexes. It creates four. The upgrade counted the statements in the file and the indexes in the database, and they agree.
   - *Kit change:* the reminder before an upgrade should be made by counting the statements of each pending file (`grep -c`), not written from memory of the schema.

135. **[build] What git ignores, Docker is still sent.** `.backups/` is ignored by git through the local exclude file, and it is not in `.dockerignore`, so each build copies the owner's database dumps into the build stage. They do not reach the image that runs, which was checked, and they stay in the build cache.
   - *Kit change:* the kit's `.dockerignore` should name the backup folder from the start, and the upgrade step should look for dumps in the running image.

136. **[contract] A test that a secret is absent prints the secret when it fails.** `expect(text).not.toContain(token)` reports the text it expected not to find. A failure would have put the owner's token in the run's log.
   - *Kit change:* the template for such a test should assert on a true or false value (`expect(text.includes(token)).toBe(false)`), and a run with a real secret should write its log to a file that is read back with the secret replaced.

137. **[verify] Comparing counts would have passed a changed row.** The agreed check after an upgrade was the number of rows in each table. A hash of each table's rows costs one more query and also shows that no row changed. Here both agree.
   - *Kit change:* the upgrade step should compare a hash of each table's rows as well as the counts, and say that a table the app writes at start will differ.

138. **[verify] A reason given for a choice, without reading the code the reason was about.** The owner was told that the merge commit was needed for Define done to stay verified. The module reads a merged feature's history from the pull request's head, so a squash would have verified the stage too. The choice was sound for another reason, one commit for each stage on `main`. The reason given was wrong, and was corrected in the next message.
   - *Kit change:* when a report gives a reason that rests on how the code behaves, the line of code is read before the reason is written.

139. **[verify] "It takes effect in the next session" was said before it was tried.** The owner was told that newly installed hooks would not fire until a new session. They fired on the next tool call: the folder already held a settings file, so the new one beside it was read at once. The first event was sent by hand for a reason that did not hold, and the hook's own events were then found in the table by reading it.
   - *Kit change:* after a hook is installed, the build makes one tool call and reads the tracker before it says when the hook starts to work.

140. **[verify] A search for where a text starts found the comment that describes it.** The reporter in the source was to be compared with the page's copy by hash. The first comparison failed: the text was cut from the first `String.raw` in the file, which is in the comment above the constant. The hashes were equal once the cut started at the constant's own line.
   - *Kit change:* when two copies are compared by hash and differ, the lengths are compared first, and the cut is checked before the copies are doubted.
