# Canvas Chat

**A self-hosted AI chat where the model writes into a canvas beside the conversation.** It drafts rich documents, code and editable Excalidraw diagrams, and you keep editing them yourself or with AI help.

![Canvas Chat: a conversation on the left, a rich document with a table and an embedded diagram on the right](docs/images/hero.png)

<p align="center">
  <a href="#feature-map">Feature map</a> ·
  <a href="#tour">Tour</a> ·
  <a href="#quick-start">Quick start</a> ·
  <a href="#architecture">Architecture</a> ·
  <a href="#testing">Testing</a> ·
  <a href="#project-docs">Docs</a>
</p>

- **Three canvases in one chat:** documents (Tiptap), code (CodeMirror) and diagrams (Excalidraw), opened as tabs next to the conversation.
- **The AI makes targeted edits, and you can review them:** it changes only the part you asked about, every change becomes a version, and you can diff, restore or branch any version.
- **Diagrams stay editable, in the format you like:** Mermaid, a plain JSON graph, Graphviz DOT, PlantUML or D2 all become real Excalidraw shapes, not flat images. Nested containers become frames.
- **Runs on your machine:** one `docker compose up`, with Postgres for storage. It works with any [OpenRouter](https://openrouter.ai) model, or with a built-in mock model that needs no API key.

---

## Feature map

```mermaid
mindmap
  root((Canvas Chat))
    Chat
      Streaming replies
      Model picker
      Stop and regenerate
      Search, rename, delete chats
      Light and dark themes
    Documents
      AI drafting and targeted edits
      Highlight to ask AI
      Quick actions
      Toolbar and slash menu
      Tables and task lists
      Live embedded diagrams
      Outline, word count, Markdown view
    Code
      CodeMirror editor
      Language picker
      Code quick actions
      Source-file export
    Diagrams
      Full Excalidraw editor
      Six Mermaid diagram types
      Graph JSON, DOT, PlantUML, D2
      Nested groups as frames
      Ask AI about a selection
      Style presets
      Tidy-up layout
      Source edit in any format
      Import and shape library
    Versions
      History of every edit
      Diff against previous
      Restore and branch
    Export
      Markdown, PDF, DOCX
      PNG, SVG, .excalidraw
      Source files
    Evals
      Compare up to four models
      42 built-in cases
      Pass rate, time and cost
      Spending cap
    Video
      Idea to still to clip
      Three shapes, four camera moves
      Approve before the costly step
      A picture of your own subject
      Model choice with list prices
      Clip library and MP4 download
      24-hour spending cap
    Usage
      OpenRouter balance
      Spend by day and by model
      Low-balance warning
    Workflow
      Eight-stage board for each project
      Verified only by GitHub
      Live strip from Claude Code hooks
      Misses and loop metrics
```

| Area | What you get | Status |
| --- | --- | --- |
| **Chat** | Streaming replies, per-chat model picker, stop and regenerate, auto-titles, sidebar search, rename and delete, settings page, light and dark themes | ✅ |
| **Documents** | AI creates and edits documents with targeted find/replace edits instead of full rewrites | ✅ |
| | Highlight any text and **Ask AI** to change just that part | ✅ |
| | Quick actions: shorter or longer, simpler or advanced reading level, formal or casual, fix grammar, add emoji, translate | ✅ |
| | Formatting toolbar, `/` slash menu, headings, lists, quotes, code blocks, links | ✅ |
| | Task lists, tables (add and remove rows and columns) | ✅ |
| | **Live diagram embeds** that re-render when the diagram changes | ✅ |
| | Outline panel, word count and reading time, raw-Markdown editing | ✅ |
| **Code** | CodeMirror canvas with syntax highlighting and a picker for 20+ languages | ✅ |
| | AI edits, plus quick actions: add comments, add logging, fix bugs, optimise, port to another language | ✅ |
| **Diagrams** | Full Excalidraw editor: draw, move, restyle, undo | ✅ |
| | AI draws flowchart, sequence, class, state, ER and mind-map diagrams as editable shapes | ✅ |
| | Select shapes and **Ask AI** to recolour, relabel or extend them | ✅ |
| | Style presets (Colourful, Monochrome, Clean, Sketchy) and one-click tidy-up layout | ✅ |
| | **Beyond Mermaid:** a JSON graph (nodes, edges, nested groups), Graphviz DOT, PlantUML and D2, with automatic layout and group frames | ✅ |
| | View and edit the source in any of these formats, then redraw it; syntax errors point to the line | ✅ |
| | `.excalidraw` import and a persisted shape library | ✅ |
| **Versions** | Every AI or user change is a version: step through them, diff against the previous version, restore, or branch into a new artifact | ✅ |
| **Export** | Documents: Markdown, PDF, DOCX (with diagrams rendered in). Code: source file. Diagrams: PNG (optionally transparent), SVG (optionally dark), `.excalidraw` | ✅ |
| **Evals** | Test a model on the app's own tasks before you switch to it: 42 built-in cases in ten task groups, up to four models side by side, with pass rate, time and cost for each | ✅ |
| | A cost estimate before the run and a spending cap during it. Open any attempt to see what the model sent and which check it failed | ✅ |
| **Video** | Turn one sentence into a short clip: the app writes the prompts, makes a still, and animates it only when you approve it | ✅ |
| | Three shapes (vertical, wide, square) and four camera moves. Every clip is kept in a library, plays in the page and downloads as an MP4 | ✅ |
| | Add a picture of your own subject, and the still is made from it. The picture is shrunk in the browser, which also removes camera details such as location | ✅ |
| | Choose the image model and the video model on the page, each with its list price. A model that cannot do the job is listed with the reason | ✅ |
| | The price is shown before each step, and a 24-hour spending cap stops a step that would pass it | ✅ |
| **Usage** | Your OpenRouter balance, how long it lasts at the pace of the last week, and a warning when it runs low | ✅ |
| | What the app's key has spent today, this week, this month and in all, with its limit and expiry | ✅ |
| | The last 30 days of the whole account: a bar for each day, and a table by model with cost, requests and tokens | ✅ |
| **Workflow** | Where each feature of a project stands in an eight-stage build method: a board with a column for each stage, a card for each feature and a mark for each gate (verified, failed, waiting on you, reported, not started) | ✅ |
| | A stage is verified only by a fact on GitHub, read with GET requests: the spec on the default branch, tests committed before the code, passing checks, an approving review. Each gate has a sentence and, where GitHub has a page for the fact, a link to it | ✅ |
| | A live strip of what the agent is doing, from the tracked repository's Claude Code hooks. An event carries a tool name, a path, a stage and a time, and never file contents | ✅ |
| | Misses logged against the stage that should have caught them, open until the pull request with the test or the rule is merged, and loop metrics that show which stage lets the most through | ✅ |
| **Planned** | User-defined custom quick actions | 🔜 |

---

## Tour

### Documents

<table>
  <tr>
    <td width="50%"><img src="docs/images/ask-ai.png" alt="Selecting a paragraph and asking the AI to change it"></td>
    <td width="50%"><img src="docs/images/diff.png" alt="Diff view with the removed words struck through in red and the added words in green"></td>
  </tr>
  <tr>
    <td><b>Highlight to edit.</b> Select any passage and tell the AI what to change. Only that passage is rewritten.</td>
    <td><b>See what changed.</b> Each AI edit is a new version. The diff shows removals in red and additions in green.</td>
  </tr>
  <tr>
    <td><img src="docs/images/slash-menu.png" alt="Slash command menu listing headings, lists, task list, quote, code block and table"></td>
    <td><img src="docs/images/document-embed.png" alt="Task list and an embedded Excalidraw diagram inside a document"></td>
  </tr>
  <tr>
    <td><b>Slash menu and toolbar.</b> Type <code>/</code> for headings, lists, task lists, quotes, code blocks and tables.</td>
    <td><b>Live diagram embeds.</b> Drop a diagram from the same chat into a document. The embed updates when the diagram does.</td>
  </tr>
</table>

### Diagrams

<table>
  <tr>
    <td width="50%"><img src="docs/images/diagram.png" alt="Login flowchart drawn by the AI, with a Cache box it added on request"></td>
    <td width="50%"><img src="docs/images/diagram-ask-ai.png" alt="A selected shape with an Ask AI box reading 'Make it red'"></td>
  </tr>
  <tr>
    <td><b>AI-drawn and fully editable.</b> "Draw a login flowchart", then "Add a cache": the AI updates the existing drawing rather than replacing it.</td>
    <td><b>Ask AI about a selection.</b> Select shapes and describe the change you want.</td>
  </tr>
  <tr>
    <td><img src="docs/images/diagram-styles.png" alt="Style preset menu: Colourful, Monochrome, Clean, Sketchy"></td>
    <td><img src="docs/images/mermaid-source.png" alt="Mermaid source panel beside the diagram"></td>
  </tr>
  <tr>
    <td><b>Style presets and tidy-up.</b> Restyle the whole diagram in one click, or re-lay it out neatly.</td>
    <td><b>Source in, shapes out.</b> Read or edit the source (Mermaid, graph, DOT, PlantUML or D2) and redraw it as a new version.</td>
  </tr>
</table>

**Six diagram types, all drawn as editable shapes:**

| Sequence | Class | State |
| --- | --- | --- |
| ![Sequence diagram](docs/images/type-sequence.png) | ![Class diagram](docs/images/type-class.png) | ![State diagram](docs/images/type-state.png) |
| **ER** | **Mind map** | **Flowchart** |
| ![ER diagram with cardinality labels](docs/images/type-er.png) | ![Mind map](docs/images/type-mindmap.png) | See above ↑ |

### Beyond Mermaid

The AI (or you, in the source panel) can also write a **JSON graph**, **Graphviz DOT**, **PlantUML** or **D2**. Each group is laid out on its own and then placed as one box in its parent, so frames never overlap and arrows leave a group through a clear lane.

![A D2 diagram with nested containers Cloud, Edge, App tier and Data, laid out left to right](docs/images/format-d2.png)

<table>
  <tr>
    <td width="50%"><img src="docs/images/format-graph.png" alt="A JSON graph: Web calling API, Worker and Database inside a Backend frame"></td>
    <td width="50%"><img src="docs/images/format-source-panel.png" alt="The diagram source panel set to Graphviz DOT, showing a line-numbered syntax error"></td>
  </tr>
  <tr>
    <td><b>JSON graph.</b> Nodes, edges and groups; the app does the layout. The AI uses this for architecture diagrams.</td>
    <td><b>Pick a language, see errors by line.</b> Bad source never replaces your drawing.</td>
  </tr>
</table>

```d2
direction: right
users: Users { shape: person }
cloud: Cloud {
  app: App tier { api: API; jobs: Workers }
  data: Data { pg: Postgres; redis: Redis }
}
users -> cloud.app.api: HTTPS
cloud.app.api -> cloud.data.pg: SQL
```

Supported syntax for each language is listed in [`docs/DECISIONS.md`](docs/DECISIONS.md) (#23).

### Code and dark mode

<table>
  <tr>
    <td width="50%"><img src="docs/images/code-quick-actions.png" alt="Python code canvas with the code quick-actions menu open"></td>
    <td width="50%"><img src="docs/images/dark-mode.png" alt="The document canvas in dark mode"></td>
  </tr>
  <tr>
    <td><b>Code canvas.</b> CodeMirror with a language picker, AI edits and one-click code actions.</td>
    <td><b>Dark mode</b> across the chat, documents, code and diagrams.</td>
  </tr>
</table>

### Evals

![The Evals page comparing two models across the ten task groups, with one failed attempt opened](docs/images/evals.png)

**Should you switch models?** Pick up to four, and Canvas Chat runs each through the same prompts and tools it uses in real chats: creating and editing documents, code and diagrams, rewriting a selection, quick actions and titles. Each cell is a pass count you can open to read the model's tool calls. Runs use built-in documents and diagrams, so nothing from your chats is sent or changed. The screenshot is a real run: 84 model calls, 51 seconds, about two cents.

### Video

**One sentence in, a short clip out, and you approve the costly step.** Open **Video** in the sidebar, describe the clip, and pick a shape and a camera move. A text model turns the idea into two detailed prompts, and an image model makes a still from the first. Nothing else is spent until you press **Animate**: if the still is wrong, try another, which costs far less than a clip. An approved still becomes the first frame of the clip, which is made in the background, so you can close the page and find it in the library later.

**Your own subject.** Add a picture (PNG, JPEG or WebP) and the image model uses it as a reference, so the clip shows your product or your pet and not a look-alike.

**Your choice of models.** The page lists OpenRouter's image and video models with their list prices and lets you switch either one. A model that cannot do the job (no first-frame image, or not all three shapes) is shown with the reason and cannot be chosen. A clip in progress keeps the model it started with.

Each button shows what it will cost, each clip lists what it has cost, and the page shows what you spent in the last 24 hours against the cap. A step that would pass the cap is refused.

### Usage

**What is left, and where it went.** Open **Usage** in the sidebar to see what OpenRouter reports: your balance with credits bought and used, how many days it lasts at the pace of the last seven, and a warning when it falls below a line you set. Below that is what this app's own key has spent, and the last 30 days of the whole account as a bar for each day and a table by model.

The numbers are read from OpenRouter when you open the page and kept for a minute; **Refresh** reads them again. Each section loads on its own, so a missing or rejected key is explained in its own section and the rest still shows. The page only reads: it cannot buy credits or change a key.

### Workflow

**Where each feature stands, and who says so.** Open **Workflow** in the sidebar and name a GitHub repository to track. Each of its features gets a card on a board of eight columns, one for each stage of the build method: Specify, Prepare, Define done, Build, Verify, Review, Close loop and Maintain. A card carries a mark for each stage. Open it for a sentence about each one and, where GitHub has a page for the fact, a link to it.

**The agent's word is a report.** The repository's Claude Code hooks post an event after each edit and each command: the tool, the file's path, the branch and the time, and never a file's contents, a command or a prompt. Events drive the strip that shows what the agent is doing now, and they mark a stage as reported. A stage is verified only when GitHub shows it: the spec on the default branch, tests committed before the code, the checks of the latest commit, an approving review. Without a GitHub token the page still shows what was reported and says what a token adds.

**Misses close the loop.** When something gets through, log it on the feature's card with the stage that should have caught it and the pull request that adds the test or the rule. It stays open until that pull request is merged. The loop metrics count misses for each stage, so the stage that lets the most through is plain.

**Setup** on the page has the form that adds a feature and the two things a tracked repository needs: a small reporter script, and a hooks snippet for its `.claude/settings.json`. The page only reads GitHub: it cannot start an agent, comment, or change a repository.

---

## Quick start

**Requirements:** Docker. For real models you also need an OpenRouter API key.

```sh
cp .env.example .env
docker compose up -d --build
# open http://127.0.0.1:3000
```

`.env.example` starts with `MOCK_LLM=1`, which uses a scripted mock model, so you can try the app without a key. Try prompts such as *"Write a document about coffee"*, *"Draw a login flowchart"* or *"Write a python script"*.

To use real models, edit `.env`:

```sh
MOCK_LLM=0
OPENROUTER_API_KEY=sk-or-...
ALLOWED_MODELS=<model-a>,<model-b>   # any OpenRouter model ids, shown in the model picker
DEFAULT_MODEL=<model-a>
TASK_MODEL=<model-b>                 # cheaper model for titles and quick actions
```

Video needs an image model and an image-to-video model from OpenRouter. Choose them on the Video page, or set them here:

```sh
IMAGE_MODEL=<image-model>            # makes the still
VIDEO_MODEL=<video-model>            # animates it; this is the step that costs the most
VIDEO_DAILY_CAP_USD=5                # no step starts once it would pass this within 24 hours
CLIP_SECONDS=5
CLIP_RESOLUTION=720p
```

The Usage page shows what the app's key has spent with no further setup. To see the account's balance and its last 30 days as well, create a management key at [openrouter.ai/settings/management-keys](https://openrouter.ai/settings/management-keys) (a read-only one is enough; a management key cannot call a model) and set it:

```sh
OPENROUTER_MANAGER_KEY=sk-or-...     # read by the server only
LOW_BALANCE_USD=2                    # the page warns when the balance is below this
```

The Workflow page tracks where each feature of a project stands in an eight-stage build method. It shows what the project's Claude Code hooks report with no further setup. To have each stage checked against GitHub as well, create a fine-grained token at [github.com/settings/personal-access-tokens](https://github.com/settings/personal-access-tokens) and set it. A read-only one is enough: "Public repositories" access for a public repository, or read access to Contents, Pull requests and Actions for a private one. The app only ever sends GET requests to GitHub.

```sh
GITHUB_TOKEN=github_pat_...          # read by the server only
UPKEEP_MAX_AGE_DAYS=8                # Maintain fails when the project's last upkeep run is older
```

Stills and clips are files in the Compose volume `media` (`MEDIA_DIR`), and their records are in Postgres. To leave a feature out, list it in `DISABLED_MODULES` (for example `DISABLED_MODULES=video`).

> [!IMPORTANT]
> The app binds to `127.0.0.1` and has **no login**. It is meant for one person on their own machine. Your API key stays on the server and never reaches the browser.

### Develop locally

```sh
pnpm install
pnpm exec playwright install chromium   # used for PDF export and E2E tests
docker compose up -d postgres           # Postgres on 127.0.0.1:5433
pnpm dev                                # http://127.0.0.1:3000, runs migrations on start
```

---

## Architecture

```mermaid
flowchart LR
  subgraph Browser
    UI[Chat UI<br/>React 19]
    DOC[Document canvas<br/>Tiptap]
    CODE[Code canvas<br/>CodeMirror]
    DIA[Diagram canvas<br/>Excalidraw]
  end
  subgraph Server["Next.js 16 server"]
    API[Route handlers]
    AI[Vercel AI SDK<br/>tool calls]
    EXP[Exports<br/>PDF · DOCX · Markdown]
  end
  UI <-->|streaming| API
  DOC & CODE & DIA <-->|versions| API
  API --> AI
  AI -->|OpenRouter or mock| LLM[(LLM)]
  API --> DB[(Postgres 16<br/>Drizzle ORM)]
  API --> EXP
```

- **The model works through tools:** `create_document`, `edit_document`, `rewrite_selection`, `create_code`, `create_diagram` and `update_diagram`. Document edits are find/replace operations rather than full rewrites, so unchanged text stays untouched.
- **Everything is versioned.** Every change by the AI or the user is stored as an immutable artifact version in Postgres. Diffs, restore and branching are built on that history.
- **Diagrams are converted in the browser.** Mermaid becomes Excalidraw shapes through `mermaid-to-excalidraw`. Everything else (Mermaid class, state, ER and mind-map diagrams, JSON graphs, DOT, PlantUML and D2) is parsed into one neutral graph by our own parsers, then laid out as a compound graph and styled. PlantUML sequence diagrams are translated to Mermaid. DOT, PlantUML and D2 are also parsed on the server, so the model gets line-numbered syntax errors back.
- **Exports render on the server.** PDF uses headless Chromium, DOCX uses the `docx` library, and diagram embeds are rendered into both.
- **Features are modules.** Chat, Diagrams, Evals, Video, Usage and Workflow each keep their code in `src/modules/<id>/`. One list in `src/modules/index.ts` declares what each adds: its sidebar entry, startup work, test reset, and its tools, artifact kinds and instructions for a chat turn. The shell is built from that list. A unit test fails when code reaches into a module from outside, or when one module imports another without a declared link (Chat uses Diagrams; Evals uses both). Evals, Video, Usage and Workflow can be switched off with `DISABLED_MODULES` in `.env`.
- **Video runs as jobs.** A clip is a row in Postgres that moves through states (still pending, still ready, video pending, video ready, failed). A worker inside the server picks up waiting clips, runs at most two video jobs at a time, retries a failed job once, and carries on with unfinished clips after a restart. Every paid call is recorded, and the spending cap is checked before each one.
- **Usage only reads.** The Usage page is three GET requests to OpenRouter, made on the server with keys that never reach the browser. Each answer is kept in memory for 60 seconds with one call in flight, so reloading the page calls nothing, and nothing is stored.
- **Workflow never takes the agent's word.** Events from a tracked repository's hooks are stored append-only and can mark a stage as reported, no more. Pure functions turn GitHub's facts into a verdict for each stage, and only a verdict verifies or fails one. GitHub is read with GET requests and a token that stays on the server. A read is kept for 60 seconds, and the strip's question every 3 seconds never calls GitHub.

| Layer | Tech |
| --- | --- |
| Framework | Next.js 16 (App Router), React 19, TypeScript (strict) |
| UI | Tailwind CSS v4, Radix primitives, Inter / Source Serif 4 / JetBrains Mono |
| Editors | Tiptap v3, CodeMirror 6, Excalidraw 0.18 |
| AI | Vercel AI SDK, OpenRouter provider, scripted mock model |
| Data | Postgres 16, Drizzle ORM |
| Tests | Vitest (953 unit tests), Playwright (120 E2E specs) |

---

## Testing

```sh
pnpm typecheck && pnpm test                         # unit tests
pnpm test:e2e                                       # E2E against pnpm dev with MOCK_LLM=1
BASE_URL=http://127.0.0.1:3000 pnpm test:e2e        # E2E against the Compose stack (MOCK_LLM=1 in .env)
RUN_SMOKE=1 pnpm test:e2e --grep @smoke             # real model; needs OPENROUTER_API_KEY and MOCK_LLM=0
```

> **The E2E suite empties the database it runs against** (every chat, artifact, eval run and clip). Point it at a throwaway database, not the one that holds your chats.

The E2E suite runs against the deterministic mock model, so it is fast and needs no network. Each spec maps to an acceptance criterion in [`docs/E2E_TESTS.md`](docs/E2E_TESTS.md).

---

## Project docs

| Doc | What's in it |
| --- | --- |
| [`docs/PRD.md`](docs/PRD.md) | Product requirements and the staged build plan |
| [`docs/E2E_TESTS.md`](docs/E2E_TESTS.md) | The end-to-end test contract |
| [`docs/DECISIONS.md`](docs/DECISIONS.md) | Architecture decisions and why they were made |
| [`docs/VERIFICATION.md`](docs/VERIFICATION.md) | Test results recorded for each stage |
| [`NOTICE.md`](NOTICE.md) | Third-party projects and licences |

## Credits

Built on [Excalidraw](https://github.com/excalidraw/excalidraw), [Tiptap](https://github.com/ueberdosis/tiptap) and [CodeMirror](https://codemirror.net). The document-canvas interaction patterns are inspired by [Open Canvas](https://github.com/langchain-ai/open-canvas). See [`NOTICE.md`](NOTICE.md) for details.

## License

[MIT](LICENSE) © 2026 Donald Miller
