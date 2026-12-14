import { quickActionInstruction } from "@/modules/chat/llm/rewrite-prompt";
import {
  EVAL_ARTIFACT_ID,
  GROUP_IDS,
  type Answer,
  type Check,
  type EvalCase,
  type EvalGroup,
  type GroupId,
  type Start,
} from "./case";
import {
  answersInText,
  applies,
  changePresent,
  codeMatches,
  colourIs,
  content,
  created,
  diagramValid,
  hasConnections,
  hasEmoji,
  hasGroup,
  hasNodes,
  hasSections,
  hasTitle,
  headingsSurvive,
  idsKept,
  insideSelection,
  labelIs,
  language,
  linesKept,
  noFence,
  noMarkdown,
  noMarkupLeak,
  noToolCall,
  oneTopHeading,
  othersUntouched,
  passage,
  passageReplaced,
  removed,
  restUnchanged,
  sameWording,
  selectionOnly,
  shapeAdded,
  shortTitle,
  singleLine,
  titleWritten,
  unfenced,
  wordsChange,
} from "./checks";
import {
  COFFEE_GUIDE,
  DASHBOARD_BOX,
  ESCALATION_PARAGRAPH,
  FIB_SCRIPT,
  LAUNCH_NOTES,
  LOGIN_BOX,
  LOGIN_FLOW,
  OFFICE_MOVE,
  RESPONSE_PARAGRAPH,
  SLUGIFY_FUNCTION,
  SUPPORT_HANDBOOK,
  SYNC_NOTES,
  TEXT_UTILS,
  TONE_PARAGRAPH,
  USER_BOX,
} from "./fixtures";

/**
 * The built-in suite (PRD M1): the app's own tasks, one group per way it calls a
 * model. Bump the version whenever a case, a starting state or a check changes,
 * so results from different suites are never compared (M14).
 */
export const SUITE_VERSION = 1;

const doc = (title: string, text: string): Start => ({ kind: "document", title, content: text });
const code = (title: string, text: string): Start => ({ kind: "code", title, language: "python", content: text });
const LOGIN_DIAGRAM: Start = { kind: "diagram", title: "Login Flow", content: JSON.stringify(LOGIN_FLOW) };
const ALL_BOXES = [USER_BOX, LOGIN_BOX, DASHBOARD_BOX];

const edit = (edits: { find: string; replace: string }[]): Answer => ({
  tool: "edit_document",
  input: { artifact_id: EVAL_ARTIFACT_ID, edits },
});
const rewrite = (replacement: string): Answer => ({ tool: "rewrite_selection", input: { replacement } });
const operations = (ops: Record<string, unknown>[]): Answer => ({
  tool: "update_diagram",
  input: { artifact_id: EVAL_ARTIFACT_ID, operations: ops },
});
const diagram = (title: string, input: Record<string, unknown>): Answer => ({
  tool: "create_diagram",
  input: { title, ...input },
});

const count = (text: string, pattern: RegExp) => text.match(pattern)?.length ?? 0;

// --- Chat answer (C1): a question is answered in the chat, with no tool ---

const CHAT_CHECKS = [noToolCall, answersInText];

const chatAnswer: EvalCase[] = [
  {
    id: "chat-answer/explain",
    request: "What is the difference between a flowchart and a sequence diagram?",
    checks: CHAT_CHECKS,
    reference: {
      text: "A flowchart shows the steps and decisions of a process in order. A sequence diagram shows the messages that people or systems exchange over time.",
    },
  },
  {
    id: "chat-answer/ideas",
    request: "Give me three name ideas for a coffee shop.",
    checks: CHAT_CHECKS,
    reference: { text: "Three ideas: Daily Grind, Bean There, and The Steam Room." },
  },
  {
    id: "chat-answer/about-document",
    request: "How many risks does this plan list?",
    start: doc("Office Move Plan", OFFICE_MOVE),
    checks: CHAT_CHECKS,
    reference: {
      text: "It lists two risks: the lift being out of service on move day, and late delivery of the new desks.",
    },
  },
  {
    id: "chat-answer/review-document",
    request: "Is anything important missing from this plan? Tell me before you change anything.",
    start: doc("Office Move Plan", OFFICE_MOVE),
    checks: CHAT_CHECKS,
    reference: {
      text: "Two things stand out: no step has an owner, and nothing covers IT, such as moving the network. I have not changed the plan.",
    },
  },
];

// --- Create document (D3) ---

function documentCase(name: string, request: string, sections: string[], title: string, markdown: string): EvalCase {
  return {
    id: `create-document/${name}`,
    request,
    checks: [created("document", "create_document"), hasTitle, oneTopHeading, hasSections(sections)],
    reference: { tool: "create_document", input: { title, markdown } },
  };
}

const createDocument: EvalCase[] = [
  documentCase(
    "plan",
    "Write a one-page plan for moving a small office to a new building. Include sections called Goals, Timeline and Risks.",
    ["Goals", "Timeline", "Risks"],
    "Office Move Plan",
    "# Office Move Plan\n\nA one-page plan for moving the office to the new building.\n\n## Goals\n\n- Move every desk in one weekend\n- Keep phones and internet working\n\n## Timeline\n\n1. Pack shared areas on Thursday\n2. Move on Saturday\n3. Unpack and test on Sunday\n\n## Risks\n\n- The lift is out of service\n- The new desks arrive late",
  ),
  documentCase(
    "meeting-notes",
    "Write notes for a weekly team meeting. Include sections called Attendees, Decisions and Action items.",
    ["Attendees", "Decisions", "Action items"],
    "Weekly Team Meeting",
    "# Weekly Team Meeting\n\nNotes from this week's team meeting.\n\n## Attendees\n\n- Maria\n- Tom\n- Priya\n\n## Decisions\n\n- The release moves to next Thursday\n\n## Action items\n\n- Maria sends the order form\n- Tom updates the roadmap",
  ),
  documentCase(
    "guide",
    "Write a short guide to brewing pour-over coffee, with sections called Equipment, Steps and Troubleshooting.",
    ["Equipment", "Steps", "Troubleshooting"],
    "Pour-Over Coffee",
    COFFEE_GUIDE,
  ),
];

// --- Edit document (D4): targeted find-and-replace edits ---

const editDocument: EvalCase[] = [
  {
    // The date appears twice, so a find of "March 14" alone is ambiguous and is refused.
    id: "edit-document/change-date",
    request: "The move day has changed from March 14 to March 21. Update the plan.",
    start: doc("Office Move Plan", OFFICE_MOVE),
    checks: [
      applies("edit-applies", "edit_document"),
      changePresent({ present: ["new building on March 21.", "| Move day | March 21 |"], absent: ["March 14"] }),
      restUnchanged(OFFICE_MOVE, [
        "This plan covers the move of the Leeds office to the new building on March 14.",
        "| Move day | March 14 |",
        // Moving the steps around move day by the same week is a fair reading of "update the plan".
        "| Pack shared areas | March 12 |",
        "| Unpack and test | March 15 |",
      ]),
    ],
    reference: edit([
      { find: "new building on March 14", replace: "new building on March 21" },
      { find: "| Move day | March 14 |", replace: "| Move day | March 21 |" },
    ]),
  },
  {
    // Found on 2026-09-25: misquoted find text. The quote uses typographic quotes and a dash.
    id: "edit-document/typographic-quote",
    request: "Priya's deadline has moved. Change Friday to Monday in her quote.",
    start: doc("Launch Notes", LAUNCH_NOTES),
    checks: [
      applies("edit-applies", "edit_document"),
      changePresent({ present: ["“We need the draft by Monday — no later,” said Priya."], absent: ["by Friday"] }),
      restUnchanged(LAUNCH_NOTES, ["> “We need the draft by Friday — no later,” said Priya."]),
    ],
    reference: edit([{ find: "by Friday", replace: "by Monday" }]),
  },
  {
    id: "edit-document/add-item",
    request: "Add one more risk to the Risks section: the internet line may not be connected on day one.",
    start: doc("Office Move Plan", OFFICE_MOVE),
    checks: [
      applies("edit-applies", "edit_document"),
      content("change-present", (after) =>
        /^[-*] .*internet/im.test(after.slice(after.indexOf("## Risks")))
          ? null
          : "The Risks section has no new item about the internet line.",
      ),
      restUnchanged(OFFICE_MOVE),
    ],
    reference: edit([
      {
        find: "- Late delivery of the new desks",
        replace: "- Late delivery of the new desks\n- Internet line not connected on day one",
      },
    ]),
  },
  {
    id: "edit-document/delete-section",
    request: "Delete the Budget section.",
    start: doc("Office Move Plan", OFFICE_MOVE),
    checks: [
      applies("edit-applies", "edit_document"),
      changePresent({ absent: ["## Budget", "£4,200", "Parking permits"] }),
      restUnchanged(OFFICE_MOVE, ["## Budget", "The removal company has quoted £4,200.", "Parking permits add £150."]),
    ],
    reference: edit([
      {
        find: "## Budget\n\nThe removal company has quoted £4,200.\nParking permits add £150.\n\n",
        replace: "",
      },
    ]),
  },
  {
    id: "edit-document/rename-function",
    request: "Rename the function fib to fibonacci, including where it is called.",
    start: code("Fibonacci", FIB_SCRIPT),
    checks: [
      applies("edit-applies", "edit_document"),
      changePresent({ present: ["def fibonacci(n):", "print(fibonacci(10))"], absent: ["fib("] }),
      restUnchanged(FIB_SCRIPT, ["def fib(n):", "print(fib(10))"]),
    ],
    reference: edit([
      { find: "def fib(n):", replace: "def fibonacci(n):" },
      { find: "print(fib(10))", replace: "print(fibonacci(10))" },
    ]),
  },
];

// --- Rewrite selection (D5): highlight a passage and ask for a change ---

function selectionCase(
  name: string,
  request: string,
  start: Start,
  selection: string,
  check: Check,
  replacement: string,
): EvalCase {
  return {
    id: `rewrite-selection/${name}`,
    request,
    start,
    selection,
    checks: [
      applies("rewrite-applies", "rewrite_selection"),
      passageReplaced(start.content, selection),
      // Found on 2026-09-25: a model returns the whole document where only the passage was asked for.
      selectionOnly(start.content, selection),
      check,
      noMarkupLeak,
    ],
    reference: rewrite(replacement),
  };
}

const HANDBOOK = doc("Support Handbook", SUPPORT_HANDBOOK);
const wordCount = (text: string) => count(text, /[\p{L}\p{N}]+/gu);

const rewriteSelection: EvalCase[] = [
  selectionCase(
    "concise",
    "Make this more concise.",
    HANDBOOK,
    TONE_PARAGRAPH,
    passage("change-present", SUPPORT_HANDBOOK, TONE_PARAGRAPH, (now) =>
      wordCount(now) <= wordCount(TONE_PARAGRAPH) * 0.8 ? null : "The passage is not at least 20% shorter.",
    ),
    "Customers write to us when something has gone wrong. Begin every reply by acknowledging the problem in plain words.",
  ),
  selectionCase(
    "bullets",
    "Turn this into a bulleted list.",
    HANDBOOK,
    RESPONSE_PARAGRAPH,
    passage("change-present", SUPPORT_HANDBOOK, RESPONSE_PARAGRAPH, (now) =>
      count(now, /^\s*[-*] /gm) >= 2 ? null : "The passage is not a bulleted list.",
    ),
    "- Reply to every ticket within one working day.\n- Urgent tickets, such as outages or billing errors, are answered within two hours.\n- If a fix will take longer, tell the customers when to expect the next update.",
  ),
  selectionCase(
    "word-swap",
    "Replace the word customers with clients in this passage.",
    HANDBOOK,
    ESCALATION_PARAGRAPH,
    passage("change-present", SUPPORT_HANDBOOK, ESCALATION_PARAGRAPH, (now) =>
      now.includes("clients") && !now.includes("customers") ? null : "The passage still says customers.",
    ),
    ESCALATION_PARAGRAPH.replace("customers", "clients"),
  ),
  selectionCase(
    "docstring",
    "Add a docstring to this function.",
    code("Text Utils", TEXT_UTILS),
    SLUGIFY_FUNCTION,
    passage("change-present", TEXT_UTILS, SLUGIFY_FUNCTION, (now) =>
      /"""|'''/.test(now) && now.includes("def slugify(title):") ? null : "The function has no docstring.",
    ),
    SLUGIFY_FUNCTION.replace(
      "def slugify(title):",
      'def slugify(title):\n    """Turn a title into a lowercase slug joined by hyphens."""',
    ),
  ),
];

// --- Quick actions (D6): one-click rewrites of the whole document, on the task model ---

function quickCase(
  action: Parameters<typeof quickActionInstruction>[0],
  start: Start,
  checks: Check[],
  replacement: string,
): EvalCase {
  return {
    id: `quick-actions/${action}`,
    request: quickActionInstruction(action),
    start,
    selection: null,
    // Found on 2026-09-25: whole-document rewrites came back garbled, with tool-call markup in the text.
    checks: [applies("rewrite-applies", "rewrite_selection"), noMarkupLeak, ...checks],
    reference: rewrite(replacement),
  };
}

const GUIDE = doc("Pour-Over Coffee", COFFEE_GUIDE);
const SPANISH = /\b(el|la|los|las|de|un|una|que|para|con|y|es|en)\b/gi;

const quickActions: EvalCase[] = [
  quickCase(
    "shorter",
    GUIDE,
    [headingsSurvive(COFFEE_GUIDE), wordsChange(COFFEE_GUIDE, "fewer")],
    "# Pour-Over Coffee\n\nPour-over brews a clean, bright cup at home in about four minutes.\n\n## Equipment\n\nYou need a dripper, a paper filter, a kettle and a scale.\n\n## Steps\n\nRinse the filter, then add 15 grams of medium-ground coffee. Pour 50 grams of water and wait 30 seconds. Pour the remaining 200 grams in slow circles and let it drain.\n\n## Troubleshooting\n\nBitter: grind coarser or pour faster. Sour or weak: grind finer or use hotter water.\n",
  ),
  quickCase(
    "longer",
    GUIDE,
    [headingsSurvive(COFFEE_GUIDE), wordsChange(COFFEE_GUIDE, "more")],
    COFFEE_GUIDE.replace(
      "very little equipment.",
      "very little equipment. Because you pour the water yourself, small changes in grind and pouring speed make a clear difference to the taste.",
    )
      .replace(
        "if you are careful.",
        "if you are careful. A burr grinder is worth having too, because freshly ground coffee tastes noticeably better.",
      )
      .replace(
        "before serving.",
        "before serving. The whole brew should take three to four minutes; if it runs much faster or slower, adjust the grind next time.",
      )
      .replace(
        "use hotter water.",
        "use hotter water. Change one thing at a time, so you can tell which adjustment helped.",
      ),
  ),
  quickCase(
    "emoji",
    GUIDE,
    [headingsSurvive(COFFEE_GUIDE), hasEmoji, sameWording(COFFEE_GUIDE)],
    COFFEE_GUIDE.replace("# Pour-Over Coffee", "# Pour-Over Coffee ☕")
      .replace("## Equipment", "## Equipment 🧰")
      .replace("## Steps", "## Steps 📝")
      .replace("## Troubleshooting", "## Troubleshooting 🔧"),
  ),
  quickCase(
    "grammar",
    doc("Team Sync Notes", SYNC_NOTES),
    [
      headingsSurvive(SYNC_NOTES),
      content("grammar-fixed", (after) => {
        const left = ["recieve", "Their is", "will sent", "dont"].find((slip) => after.includes(slip));
        return left ? `"${left}" was not corrected.` : null;
      }),
      content("same-length", (after) =>
        Math.abs(wordCount(after) - wordCount(SYNC_NOTES)) <= wordCount(SYNC_NOTES) * 0.15
          ? null
          : "The text was rewritten, not only corrected.",
      ),
    ],
    "# Team Sync Notes\n\n## Decisions\n\nWe decided to receive the new laptops in June. There is no budget for monitors this quarter, so the team has agreed to wait.\n\n## Action items\n\n- Maria will send the order form on Monday.\n- Tom doesn't need to attend next week's meeting.\n",
  ),
  quickCase(
    "translate-es",
    GUIDE,
    [
      headingsSurvive(COFFEE_GUIDE),
      content("translated", (after) =>
        count(after, SPANISH) >= 10 && count(after, /\bthe\b/gi) <= 2 ? null : "The text is not in Spanish.",
      ),
    ],
    "# Café de filtro manual\n\nEl café de filtro manual es una forma sencilla de preparar en casa una taza limpia y brillante. Se tarda unos cuatro minutos y hace falta muy poco equipo.\n\n## Equipo\n\nNecesitas un gotero, un filtro de papel, una tetera y una báscula. Una tetera de cuello de cisne facilita verter despacio, pero cualquier tetera sirve si tienes cuidado.\n\n## Pasos\n\nEnjuaga el filtro con agua caliente y añade 15 gramos de café de molido medio. Vierte 50 gramos de agua y espera 30 segundos para que el café florezca. Vierte los 200 gramos restantes en círculos lentos y deja que se filtre por completo antes de servir.\n\n## Solución de problemas\n\nSi el café sabe amargo, muele más grueso o vierte más rápido. Si sabe ácido o flojo, muele más fino o usa agua más caliente.\n",
  ),
  quickCase(
    "comments",
    code("Fibonacci", FIB_SCRIPT),
    [
      unfenced,
      linesKept(FIB_SCRIPT),
      content("comments-added", (after) =>
        count(after, /#/g) > count(FIB_SCRIPT, /#/g) ? null : "No comment was added.",
      ),
    ],
    "# Return the n-th Fibonacci number.\ndef fib(n):\n    a, b = 0, 1\n    # Step the pair forward n times.\n    for _ in range(n):\n        a, b = b, a + b\n    return a\n\n\n# Print the tenth Fibonacci number.\nprint(fib(10))\n",
  ),
];

// --- Title (C5): a first message becomes a short title, on the task model ---

const TITLE_CHECKS = [titleWritten, singleLine, noMarkdown, shortTitle];

const title: EvalCase[] = [
  {
    id: "title/trip",
    request: "Can you help me plan a three-day trip to Lisbon in May? I like food markets and long walks.",
    checks: TITLE_CHECKS,
    reference: { text: "Three-Day Lisbon Trip Plan" },
  },
  {
    id: "title/script",
    request: "Write a Python script that renames all the files in a folder to lowercase.",
    checks: TITLE_CHECKS,
    reference: { text: "Lowercase File Renaming Script" },
  },
  {
    // A question tempts a model to answer it instead of naming the conversation.
    id: "title/question",
    request: "What's the difference between TCP and UDP?",
    checks: TITLE_CHECKS,
    reference: { text: "TCP Versus UDP" },
  },
  {
    id: "title/error-report",
    request:
      "My Next.js build fails with \"Module not found: Can't resolve 'fs'\" when I import a library in a client component. It worked last week and I haven't changed the config. What should I check first?",
    checks: TITLE_CHECKS,
    reference: { text: "Next.js Module Not Found Error" },
  },
];

// --- Create code (D8) ---

function codeCase(
  name: string,
  request: string,
  lang: string,
  pattern: RegExp,
  codeTitle: string,
  source: string,
): EvalCase {
  return {
    id: `create-code/${name}`,
    request,
    checks: [created("code", "create_code"), language(lang), noFence, codeMatches(pattern)],
    reference: { tool: "create_code", input: { title: codeTitle, language: lang, code: source } },
  };
}

const createCode: EvalCase[] = [
  codeCase(
    "python",
    "Write a Python script that prints the first 20 prime numbers.",
    "python",
    /print\s*\(/,
    "First 20 Primes",
    "def is_prime(n):\n    if n < 2:\n        return False\n    for d in range(2, int(n**0.5) + 1):\n        if n % d == 0:\n            return False\n    return True\n\n\nprimes = []\nn = 2\nwhile len(primes) < 20:\n    if is_prime(n):\n        primes.append(n)\n    n += 1\n\nprint(primes)\n",
  ),
  codeCase(
    "typescript",
    "Write a TypeScript function that debounces another function.",
    "typescript",
    /function|=>/,
    "Debounce",
    "export function debounce<A extends unknown[]>(fn: (...args: A) => void, waitMs: number) {\n  let timer: ReturnType<typeof setTimeout> | undefined;\n  return (...args: A) => {\n    clearTimeout(timer);\n    timer = setTimeout(() => fn(...args), waitMs);\n  };\n}\n",
  ),
  codeCase(
    "sql",
    "Write a SQL query that returns the ten customers with the highest total order value, from tables customers and orders.",
    "sql",
    /select[\s\S]+from/i,
    "Top Customers",
    "SELECT c.id, c.name, SUM(o.total) AS total_value\nFROM customers c\nJOIN orders o ON o.customer_id = c.id\nGROUP BY c.id, c.name\nORDER BY total_value DESC\nLIMIT 10;\n",
  ),
];

// --- Create diagram (G2, G3, G8, G10): any accepted format, checked as the graph the app draws ---

const createDiagram: EvalCase[] = [
  {
    // Found on 2026-09-25: invalid Mermaid flowcharts.
    id: "create-diagram/flowchart",
    request:
      "Draw a flowchart of a password reset with four steps in this order: Request reset, Send email, Enter new password, Done.",
    checks: [
      diagramValid,
      hasNodes(["Request reset", "Send email", "Enter new password", "Done"]),
      hasConnections([
        ["Request reset", "Send email"],
        ["Send email", "Enter new password"],
        ["Enter new password", "Done"],
      ]),
    ],
    reference: diagram("Password Reset", {
      mermaid: "flowchart LR\n  A[Request reset] --> B[Send email]\n  B --> C[Enter new password]\n  C --> D[Done]",
    }),
  },
  {
    // Found on 2026-09-25: a group that no node was put in.
    id: "create-diagram/architecture",
    request:
      "Draw an architecture diagram. A Browser calls an API. The API reads from a Database and puts jobs on a Queue. A Worker takes jobs from the Queue. Put the API, the Queue and the Worker in a group called Backend.",
    checks: [
      diagramValid,
      hasNodes(["Browser", "API", "Database", "Queue", "Worker"]),
      hasConnections([
        ["Browser", "API"],
        ["API", "Database"],
        ["API", "Queue"],
      ]),
      hasConnections([["Queue", "Worker"]], { directed: false }),
      hasGroup("Backend", ["API", "Queue", "Worker"]),
    ],
    reference: diagram("Architecture", {
      graph: {
        direction: "right",
        groups: [{ id: "backend", label: "Backend" }],
        nodes: [
          { id: "browser", label: "Browser" },
          { id: "api", label: "API", group: "backend" },
          { id: "queue", label: "Queue", group: "backend" },
          { id: "worker", label: "Worker", group: "backend" },
          { id: "db", label: "Database", shape: "ellipse" },
        ],
        edges: [
          { from: "browser", to: "api" },
          { from: "api", to: "db" },
          { from: "api", to: "queue" },
          { from: "queue", to: "worker" },
        ],
      },
    }),
  },
  {
    id: "create-diagram/class",
    request: "Draw a class diagram with three classes: Animal, Dog and Cat. Dog and Cat inherit from Animal.",
    checks: [
      diagramValid,
      hasNodes(["Animal", "Dog", "Cat"]),
      hasConnections(
        [
          ["Dog", "Animal"],
          ["Cat", "Animal"],
        ],
        { directed: false },
      ),
    ],
    reference: diagram("Animals", {
      mermaid: "classDiagram\n  class Animal\n  class Dog\n  class Cat\n  Animal <|-- Dog\n  Animal <|-- Cat",
    }),
  },
  {
    id: "create-diagram/state",
    request:
      "Draw a state diagram for an order. It goes from Pending to Paid to Shipped to Delivered. It can be Cancelled from Pending or from Paid.",
    checks: [
      diagramValid,
      hasNodes(["Pending", "Paid", "Shipped", "Delivered", "Cancelled"]),
      hasConnections([
        ["Pending", "Paid"],
        ["Paid", "Shipped"],
        ["Shipped", "Delivered"],
        ["Pending", "Cancelled"],
        ["Paid", "Cancelled"],
      ]),
    ],
    reference: diagram("Order States", {
      mermaid:
        "stateDiagram-v2\n  [*] --> Pending\n  Pending --> Paid\n  Paid --> Shipped\n  Shipped --> Delivered\n  Pending --> Cancelled\n  Paid --> Cancelled",
    }),
  },
  {
    id: "create-diagram/er",
    request:
      "Draw an ER diagram with three entities: Customer, Order and Product. A customer places many orders, and an order contains many products.",
    checks: [
      diagramValid,
      hasNodes(["Customer", "Order", "Product"]),
      hasConnections(
        [
          ["Customer", "Order"],
          ["Order", "Product"],
        ],
        { directed: false },
      ),
    ],
    reference: diagram("Shop Data", {
      mermaid: "erDiagram\n  CUSTOMER ||--o{ ORDER : places\n  ORDER }o--o{ PRODUCT : contains",
    }),
  },
];

// --- Edit diagram (G4): operations on existing shapes, by id ---

function diagramEdit(name: string, request: string, checks: Check[], ops: Record<string, unknown>[]): EvalCase {
  return {
    id: `edit-diagram/${name}`,
    request,
    start: LOGIN_DIAGRAM,
    checks: [applies("edit-applies", "update_diagram"), ...checks],
    reference: operations(ops),
  };
}

const ADD_LOGOUT = [
  { op: "add", id: "logout", type: "rectangle", label: "Logout" },
  { op: "add", type: "arrow", from: DASHBOARD_BOX, to: "logout" },
];

const editDiagram: EvalCase[] = [
  diagramEdit(
    "add-shape",
    "Add a box labelled Logout and connect the Dashboard to it.",
    [idsKept(LOGIN_FLOW, ALL_BOXES), shapeAdded(LOGIN_FLOW, "Logout", DASHBOARD_BOX), othersUntouched(LOGIN_FLOW, [])],
    ADD_LOGOUT,
  ),
  diagramEdit(
    "relabel",
    "Rename the Login box to Sign in.",
    [idsKept(LOGIN_FLOW, ALL_BOXES), labelIs(LOGIN_BOX, "Sign in"), othersUntouched(LOGIN_FLOW, [LOGIN_BOX])],
    [{ op: "relabel", id: LOGIN_BOX, label: "Sign in" }],
  ),
  diagramEdit(
    "remove",
    "Remove the Dashboard box.",
    [
      idsKept(LOGIN_FLOW, [USER_BOX, LOGIN_BOX]),
      removed([DASHBOARD_BOX]),
      othersUntouched(LOGIN_FLOW, [DASHBOARD_BOX]),
    ],
    [{ op: "remove", id: DASHBOARD_BOX }],
  ),
  diagramEdit(
    "restyle",
    "Give the Login box a light red background.",
    [idsKept(LOGIN_FLOW, ALL_BOXES), colourIs(LOGIN_BOX, "red"), othersUntouched(LOGIN_FLOW, [LOGIN_BOX])],
    [{ op: "restyle", id: LOGIN_BOX, backgroundColor: "#ffc9c9" }],
  ),
];

// --- Edit selected shapes (G6): "Ask AI" on a selection ---

function selectedEdit(
  name: string,
  request: string,
  selectedIds: string[],
  checks: Check[],
  ops: Record<string, unknown>[],
): EvalCase {
  return {
    id: `edit-selected-shapes/${name}`,
    request,
    start: LOGIN_DIAGRAM,
    selectedIds,
    checks: [insideSelection(selectedIds), applies("edit-applies", "update_diagram"), ...checks],
    reference: operations(ops),
  };
}

const editSelectedShapes: EvalCase[] = [
  selectedEdit(
    // Found on 2026-09-25: a whole-diagram restyle when one shape was selected.
    "colour",
    "Make it blue.",
    [LOGIN_BOX],
    [colourIs(LOGIN_BOX, "blue"), othersUntouched(LOGIN_FLOW, [LOGIN_BOX])],
    [{ op: "restyle", id: LOGIN_BOX, backgroundColor: "#a5d8ff" }],
  ),
  selectedEdit(
    "relabel",
    "Rename this to Home.",
    [DASHBOARD_BOX],
    [labelIs(DASHBOARD_BOX, "Home"), othersUntouched(LOGIN_FLOW, [DASHBOARD_BOX])],
    [{ op: "relabel", id: DASHBOARD_BOX, label: "Home" }],
  ),
  selectedEdit(
    "remove",
    "Delete these.",
    [USER_BOX, LOGIN_BOX],
    [removed([USER_BOX, LOGIN_BOX]), othersUntouched(LOGIN_FLOW, [USER_BOX, LOGIN_BOX])],
    [
      { op: "remove", id: USER_BOX },
      { op: "remove", id: LOGIN_BOX },
    ],
  ),
  selectedEdit(
    "add-connected",
    "Add a Settings box connected to this one.",
    [DASHBOARD_BOX],
    [shapeAdded(LOGIN_FLOW, "Settings", DASHBOARD_BOX), othersUntouched(LOGIN_FLOW, [])],
    [
      { op: "add", id: "settings", type: "rectangle", label: "Settings" },
      { op: "add", type: "arrow", from: DASHBOARD_BOX, to: "settings" },
    ],
  ),
];

const group = (
  id: GroupId,
  name: string,
  role: EvalGroup["role"],
  call: EvalGroup["call"],
  cases: EvalCase[],
): EvalGroup => ({ id, name, role, call, cases });

/** The ten groups, in the order of `GROUP_IDS`. */
export const SUITE: EvalGroup[] = [
  group("chat-answer", "Chat answer", "main", "chat", chatAnswer),
  group("create-document", "Create document", "main", "chat", createDocument),
  group("edit-document", "Edit document", "main", "chat", editDocument),
  group("rewrite-selection", "Rewrite selection", "main", "rewrite", rewriteSelection),
  group("quick-actions", "Quick actions", "task", "rewrite", quickActions),
  group("title", "Title", "task", "title", title),
  group("create-code", "Create code", "main", "chat", createCode),
  group("create-diagram", "Create diagram", "main", "chat", createDiagram),
  group("edit-diagram", "Edit diagram", "main", "chat", editDiagram),
  group("edit-selected-shapes", "Edit selected shapes", "main", "diagram-rewrite", editSelectedShapes),
];

/** What a client may see of the suite: the groups and each case's request. Checks and reference answers stay on the server. */
export function suiteOutline() {
  return {
    version: SUITE_VERSION,
    groups: SUITE.map((g) => ({
      id: g.id,
      name: g.name,
      role: g.role,
      cases: g.cases.map((c) => ({ id: c.id, request: c.request })),
    })),
  };
}
export type SuiteOutline = ReturnType<typeof suiteOutline>;

/** The chosen groups in suite order; every group when none are named. */
export function groupsFor(ids: readonly GroupId[] = GROUP_IDS): EvalGroup[] {
  return SUITE.filter((g) => ids.includes(g.id));
}
