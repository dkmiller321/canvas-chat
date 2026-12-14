import type { ArtifactKind } from "@/lib/artifacts";
import { normalizeLanguage } from "@/modules/chat/code-languages";
import { parseSource, type Graph } from "@/modules/diagrams/formats";
import { isFlowchart, parseFlowchart } from "@/modules/diagrams/formats/mermaid-flowchart";
import { mermaidType, parseFallback } from "@/modules/diagrams/mermaid-fallback";
import { updateDiagramInput, type SkeletonElement } from "@/modules/diagrams/schemas";
import { labelOf, liveElements, parseScene, type Scene, type SceneElement } from "@/modules/diagrams/scene";
import { checkSelectionScope, type CreateDiagramOutput } from "@/modules/diagrams/tools";
import type { Check, Outcome, ToolCall } from "./case";

/**
 * The code checks that score an attempt (PRD M4). Each returns null when it
 * holds, else a reason a user can read. Thresholds here are part of the suite:
 * changing one means a new suite version.
 */

const calls = (o: Outcome): ToolCall[] => o.steps.flatMap((s) => s.toolCalls);
const replyText = (o: Outcome): string =>
  o.steps
    .map((s) => s.text)
    .join("\n")
    .trim();
const succeeded = (o: Outcome, tool: string) => calls(o).filter((c) => c.tool === tool && c.error === undefined);
const snippet = (text: string, max = 60) => (text.length > max ? `${text.slice(0, max)}…` : text);
const wordCount = (text: string) => text.match(/[\p{L}\p{N}]+/gu)?.length ?? 0;
/** Non-blank lines, without trailing spaces. */
const lines = (text: string) =>
  text
    .split("\n")
    .map((l) => l.trimEnd())
    .filter((l) => l.trim() !== "");
const headings = (markdown: string) => lines(markdown).filter((l) => /^#{1,6}\s/.test(l));

// --- Chat answers and titles: the reply itself ---

export const noToolCall: Check = {
  name: "no-tool-call",
  test: (o) => {
    const first = calls(o)[0];
    return first ? `The model called ${first.tool} instead of answering in the chat.` : null;
  },
};

export const answersInText: Check = {
  name: "answers-in-text",
  test: (o) => (replyText(o) ? null : "The model's reply was empty."),
};

export const titleWritten: Check = {
  name: "title-written",
  test: (o) => (replyText(o) ? null : "The model wrote no title."),
};

export const singleLine: Check = {
  name: "single-line",
  test: (o) => {
    const n = lines(replyText(o)).length;
    return n <= 1 ? null : `The reply has ${n} lines; a title is one line.`;
  },
};

export const noMarkdown: Check = {
  name: "no-markdown",
  test: (o) => (/^\s*(#|[-*>]\s)|[*`]/.test(replyText(o)) ? "The title contains Markdown formatting." : null),
};

/** The instructions ask for at most six words; eight leaves room for a model that counts loosely. */
export const shortTitle: Check = {
  name: "short",
  test: (o) => {
    const words = wordCount(replyText(o));
    return words <= 8 ? null : `The title has ${words} words; the limit is 8.`;
  },
};

// --- Tool calls that must go through ---

/** Null when a call to the tool worked; else the last error the model was sent, or that it never called the tool. */
function toolFailure(o: Outcome, tool: string): string | null {
  if (succeeded(o, tool).length > 0) return null;
  return calls(o).findLast((c) => c.tool === tool && c.error)?.error ?? `The model did not call ${tool}.`;
}

/** A call to the tool worked within the feature's retry limit. */
export function applies(name: string, tool: string): Check {
  return { name, test: (o) => toolFailure(o, tool) };
}

/** Exactly one artifact of this kind was created, and nothing else. */
export function created(kind: Exclude<ArtifactKind, "diagram">, tool: string): Check {
  return {
    name: `${kind}-created`,
    test: (o) => {
      const failed = toolFailure(o, tool);
      if (failed) return failed;
      if (o.created.length === 1 && o.created[0]?.kind === kind) return null;
      return `The model created ${o.created.length} artifacts (${o.created.map((a) => a.kind).join(", ")}); one ${kind} was asked for.`;
    },
  };
}

const createdContent = (o: Outcome) => o.created[0]?.currentVersion?.content ?? "";

// --- Documents ---

export const hasTitle: Check = {
  name: "has-title",
  test: (o) => (o.created[0]?.title.trim() ? null : "The document has no title."),
};

export const oneTopHeading: Check = {
  name: "one-top-heading",
  test: (o) => {
    const n = lines(createdContent(o)).filter((l) => /^#\s/.test(l)).length;
    return n === 1 ? null : `The document has ${n} top-level headings; it should have one.`;
  },
};

export function hasSections(names: string[]): Check {
  return {
    name: "has-sections",
    test: (o) => {
      const found = headings(createdContent(o)).map((h) => h.toLowerCase());
      const missing = names.filter((n) => !found.some((h) => h.includes(n.toLowerCase())));
      return missing.length === 0 ? null : `No section heading for: ${missing.join(", ")}.`;
    },
  };
}

/** A check on the starting artifact's content after the attempt. */
export function content(name: string, test: (after: string) => string | null): Check {
  return { name, test: (o) => test(o.after ?? "") };
}

/** The requested change is there: every `present` text is in the result and no `absent` text is. */
export function changePresent({ present = [], absent = [] }: { present?: string[]; absent?: string[] }): Check {
  return content("change-present", (after) => {
    const missing = present.find((t) => !after.includes(t));
    if (missing) return `The result does not contain "${snippet(missing)}".`;
    const left = absent.find((t) => after.includes(t));
    return left ? `The result still contains "${snippet(left)}".` : null;
  });
}

/**
 * Every line outside the requested change is still there, in order. `mayChange`
 * lists the lines of the original that the request is about.
 */
export function restUnchanged(before: string, mayChange: string[] = []): Check {
  const kept = lines(before).filter((l) => !mayChange.includes(l));
  const maxAdded = mayChange.length + 3;
  return content("rest-unchanged", (after) => {
    const now = lines(after);
    let from = 0;
    for (const line of kept) {
      const at = now.indexOf(line, from);
      if (at === -1) return `A line outside the requested change was altered or removed: "${snippet(line)}"`;
      from = at + 1;
    }
    const added = now.length - kept.length;
    return added <= maxAdded ? null : `${added} lines were added or rewritten; the change needs ${maxAdded} at most.`;
  });
}

/** Every original line still starts a line of the result, in order: comments may be added, code may not change. */
export function linesKept(before: string): Check {
  return content("rest-unchanged", (after) => {
    const now = lines(after);
    let from = 0;
    for (const line of lines(before)) {
      const at = now.findIndex((l, i) => i >= from && l.startsWith(line));
      if (at === -1) return `A line of the original was altered or removed: "${snippet(line)}"`;
      from = at + 1;
    }
    return null;
  });
}

// --- Rewrites of a selection or a whole document ---

/** The text now standing where the selection was. */
function replaced(before: string, selection: string, after: string): string {
  const at = before.indexOf(selection);
  return after.slice(at, after.length - (before.length - at - selection.length));
}

export function passageReplaced(before: string, selection: string): Check {
  return content("passage-replaced", (after) =>
    replaced(before, selection, after).trim() === selection.trim() ? "The passage was returned unchanged." : null,
  );
}

/** The replacement holds the passage only. A model that returns the whole document repeats lines from around it. */
export function selectionOnly(before: string, selection: string): Check {
  const outside = lines(before.replace(selection, "")).filter((l) => l.length >= 12);
  return content("rest-unchanged", (after) => {
    const now = lines(replaced(before, selection, after));
    const repeated = outside.find((l) => now.includes(l));
    return repeated ? `The replacement repeats text from outside the selection: "${snippet(repeated)}"` : null;
  });
}

/** A check on the text that replaced the selection. */
export function passage(name: string, before: string, selection: string, test: (now: string) => string | null): Check {
  return content(name, (after) => test(replaced(before, selection, after)));
}

const MARKUP = [
  /<\/?(selection|document|elements|tool_call|function_call|invoke|parameter|arg_value)\b/i,
  /<\|[\w-]+\|>/,
  /rewrite_selection/,
  /"replacement"\s*:/,
];

/** Found on 2026-09-25: a model garbling a long rewrite leaves tool-call markup in the document. */
export const noMarkupLeak: Check = content("no-markup-leak", (after) => {
  const leak = MARKUP.map((m) => after.match(m)?.[0]).find(Boolean);
  return leak ? `Tool-call markup leaked into the text: "${leak}"` : null;
});

/** The same headings, by level and in the same order (their wording may change, as in a translation). */
export function headingsSurvive(before: string): Check {
  const levels = (markdown: string) =>
    headings(markdown)
      .map((h) => h.match(/^#+/)?.[0])
      .join(" ");
  const expected = levels(before);
  const count = headings(before).length;
  return content("headings-survive", (after) => {
    if (levels(after) === expected) return null;
    const found = headings(after).length;
    return found === count
      ? `The heading levels changed: "${expected}" before, "${levels(after)}" after.`
      : `The headings changed: ${count} before, ${found} after.`;
  });
}

/** The word count moved by at least `by` (0.2 = 20%) in the direction asked for. */
export function wordsChange(before: string, direction: "fewer" | "more", by = 0.2): Check {
  const was = wordCount(before);
  return content(direction === "fewer" ? "shorter" : "longer", (after) => {
    const now = wordCount(after);
    const ok = direction === "fewer" ? now <= was * (1 - by) : now >= was * (1 + by);
    return ok ? null : `${was} words before and ${now} after; ${direction} by ${by * 100}% or more was asked for.`;
  });
}

/** The same words in the same order: only what is not a word (emoji, punctuation, spacing) may differ. */
export function sameWording(before: string): Check {
  const words = (text: string) => (text.match(/[\p{L}\p{N}]+/gu) ?? []).join(" ");
  const expected = words(before);
  return content("same-wording", (after) => (words(after) === expected ? null : "The wording was changed."));
}

export const hasEmoji: Check = content("has-emoji", (after) =>
  /\p{Extended_Pictographic}/u.test(after) ? null : "No emoji was added.",
);

// --- Code ---

export function language(expected: string): Check {
  return {
    name: "language",
    test: (o) => {
      const got = normalizeLanguage(o.created[0]?.language ?? "");
      return got === expected ? null : `The artifact's language is "${got}"; ${expected} was asked for.`;
    },
  };
}

const fenced = (code: string) => (/^\s*```/m.test(code) ? "The code is wrapped in a Markdown fence." : null);
/** For a new code artifact. */
export const noFence: Check = { name: "no-fence", test: (o) => fenced(createdContent(o)) };
/** For a rewrite of an existing one. */
export const unfenced: Check = content("no-fence", fenced);

export function codeMatches(pattern: RegExp): Check {
  return {
    name: "has-code",
    test: (o) => (pattern.test(createdContent(o)) ? null : `The code does not contain ${pattern.source}.`),
  };
}

// --- New diagrams: checked as the graph the app would draw ---

function skeletonGraph(elements: SkeletonElement[]): Graph {
  const shapes = elements.filter((e) => e.type !== "arrow" && e.type !== "line");
  return {
    nodes: shapes.map((e, i) => ({
      id: e.id ?? `#${i}`,
      label: e.label?.text ?? e.text ?? "",
      shape: "rectangle",
    })),
    edges: elements.flatMap((e) =>
      e.type === "arrow" && e.start && e.end ? [{ from: e.start.id, to: e.end.id }] : [],
    ),
  };
}

/** The graph a successful create_diagram call draws. Throws with a readable reason when there is none. */
function drawnGraph(o: Outcome): Graph {
  const failed = toolFailure(o, "create_diagram");
  if (failed) throw new Error(failed);
  const out = succeeded(o, "create_diagram").at(-1)?.output as CreateDiagramOutput;
  if (out.mermaid) {
    const graph = isFlowchart(out.mermaid) ? parseFlowchart(out.mermaid) : parseFallback(out.mermaid);
    if (!graph) throw new Error(`A Mermaid "${mermaidType(out.mermaid)}" diagram can only be checked in the browser.`);
    return graph;
  }
  if (out.source) {
    const parsed = parseSource(out.source.language, out.source.code);
    if (!("graph" in parsed)) throw new Error("A sequence diagram can only be checked in the browser.");
    return parsed.graph;
  }
  return skeletonGraph((out.elements ?? []) as SkeletonElement[]);
}

function graphCheck(name: string, test: (graph: Graph) => string | null): Check {
  return {
    name,
    test: (o) => {
      let graph: Graph;
      try {
        graph = drawnGraph(o);
      } catch (e) {
        // Syntax errors are the finding here, not a fault to propagate.
        return e instanceof Error ? e.message : String(e);
      }
      return test(graph);
    },
  };
}

/** The diagram passes the app's own validation: the tool accepted it and it converts to a graph. */
export const diagramValid: Check = graphCheck("diagram-valid", (graph) =>
  graph.nodes.length > 0 ? null : "The diagram has no nodes.",
);

const words = (text: string) => text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];
/** Every word asked for is in the label, allowing a plural or a suffix ("Order" matches "ORDERS"). */
function labelMatches(label: string, wanted: string): boolean {
  const have = words(label);
  return words(wanted).every((w) => have.some((h) => h.startsWith(w)));
}
const nodesFor = (graph: Graph, wanted: string) => graph.nodes.filter((n) => labelMatches(n.label, wanted));

export function hasNodes(labels: string[]): Check {
  return graphCheck("has-nodes", (graph) => {
    const missing = labels.filter((l) => nodesFor(graph, l).length === 0);
    return missing.length === 0 ? null : `No node for: ${missing.join(", ")}.`;
  });
}

/** Each pair is connected. `directed` false accepts the arrow either way round (inheritance, relations). */
export function hasConnections(pairs: [from: string, to: string][], { directed = true } = {}): Check {
  return graphCheck("has-connections", (graph) => {
    const linked = (a: string, b: string) =>
      graph.edges.some(
        (e) => nodesFor(graph, a).some((n) => n.id === e.from) && nodesFor(graph, b).some((n) => n.id === e.to),
      );
    const missing = pairs.filter(([a, b]) => !linked(a, b) && (directed || !linked(b, a)));
    return missing.length === 0 ? null : `Not connected: ${missing.map((p) => p.join(" → ")).join(", ")}.`;
  });
}

/** A group with this label holds these nodes, directly or in a nested group. */
export function hasGroup(label: string, members: string[]): Check {
  return graphCheck("has-groups", (graph) => {
    const groups = graph.groups ?? [];
    const group = groups.find((g) => labelMatches(g.label, label));
    if (!group) return `No group called ${label}.`;
    const within = (id: string | undefined): boolean =>
      id !== undefined && (id === group.id || within(groups.find((g) => g.id === id)?.parent));
    const outside = members.filter((m) => !nodesFor(graph, m).some((n) => within(n.group)));
    return outside.length === 0 ? null : `Not in the ${label} group: ${outside.join(", ")}.`;
  });
}

// --- Diagram edits: checked on the saved scene ---

const SHAPE_TYPES = new Set(["rectangle", "ellipse", "diamond", "text"]);
const shapes = (scene: Scene) =>
  liveElements(scene).filter((e) => SHAPE_TYPES.has(e.type) && !(e.type === "text" && e.containerId));
const arrowBetween = (scene: Scene, a: string, b: string) =>
  liveElements(scene).some(
    (e) =>
      e.type === "arrow" &&
      ((e.startBinding?.elementId === a && e.endBinding?.elementId === b) ||
        (e.startBinding?.elementId === b && e.endBinding?.elementId === a)),
  );

/** A check on the starting diagram after the attempt. */
export function scene(name: string, test: (scene: Scene) => string | null): Check {
  return content(name, (after) => test(parseScene(after)));
}

/** The model's last update_diagram call touches only the selection (the app's own guard). */
export function insideSelection(selectedIds: string[]): Check {
  return {
    name: "inside-selection",
    test: (o) => {
      const last = updateDiagramInput.safeParse(calls(o).findLast((c) => c.tool === "update_diagram")?.input);
      if (!last.success) return null;
      try {
        checkSelectionScope(last.data.operations, selectedIds);
        return null;
      } catch (e) {
        return e instanceof Error ? e.message : String(e);
      }
    },
  };
}

/** These shapes are still there under their own ids: the diagram was edited, not redrawn. */
export function idsKept(before: Scene, ids: string[]): Check {
  return scene("ids-kept", (now) => {
    const live = new Set(liveElements(now).map((e) => e.id));
    const lost = ids.find((id) => !live.has(id));
    const was = before.elements.find((e) => e.id === lost);
    return lost && was ? `"${labelOf(before, was) ?? lost}" lost its id: the diagram was redrawn, not edited.` : null;
  });
}

const STYLE_KEYS = ["strokeColor", "backgroundColor", "strokeWidth", "strokeStyle", "fillStyle"] as const;

/** Shapes outside the request keep their label and style. */
export function othersUntouched(before: Scene, except: string[]): Check {
  return scene("rest-unchanged", (now) => {
    for (const was of shapes(before).filter((e) => !except.includes(e.id))) {
      const el = liveElements(now).find((e) => e.id === was.id);
      const label = labelOf(before, was) ?? was.id;
      if (!el) return `"${label}" was removed.`;
      if (labelOf(now, el) !== labelOf(before, was)) return `"${label}" was relabelled.`;
      if (STYLE_KEYS.some((k) => el[k] !== was[k])) return `"${label}" was restyled.`;
    }
    return null;
  });
}

export function labelIs(id: string, label: string): Check {
  return scene("change-present", (now) => {
    const el = liveElements(now).find((e) => e.id === id);
    const got = el ? labelOf(now, el) : undefined;
    return got?.trim().toLowerCase() === label.toLowerCase() ? null : `The label is "${got ?? ""}", not "${label}".`;
  });
}

export function removed(ids: string[]): Check {
  return scene("change-present", (now) => {
    const left = liveElements(now).find((e) => ids.includes(e.id));
    return left ? `"${labelOf(now, left) ?? left.id}" is still in the diagram.` : null;
  });
}

/** A new shape with this label exists, joined by an arrow to the shape `connectedTo`. */
export function shapeAdded(before: Scene, label: string, connectedTo: string): Check {
  const existing = new Set(before.elements.map((e) => e.id));
  return scene("change-present", (now) => {
    const added = shapes(now).filter((e) => !existing.has(e.id) && labelMatches(labelOf(now, e) ?? "", label));
    if (added.length === 0) return `No new shape labelled "${label}".`;
    return added.some((e) => arrowBetween(now, e.id, connectedTo)) ? null : `"${label}" is not connected as asked.`;
  });
}

const NAMED: Record<string, [number, number, number]> = { red: [255, 0, 0], blue: [0, 0, 255] };

function rgb(colour: unknown): [number, number, number] | null {
  if (typeof colour !== "string") return null;
  const c = colour.trim().toLowerCase();
  const named = Object.keys(NAMED).find((n) => c.includes(n));
  if (named) return NAMED[named]!;
  const hex = c.match(/^#([0-9a-f]{3}|[0-9a-f]{6})$/)?.[1];
  if (!hex) return null;
  const full = hex.length === 3 ? [...hex].map((h) => h + h).join("") : hex;
  return [0, 2, 4].map((i) => parseInt(full.slice(i, i + 2), 16)) as [number, number, number];
}

const HUES = {
  red: ([r, g, b]: [number, number, number]) => r > g + 30 && r > b + 30,
  blue: ([r, g, b]: [number, number, number]) => b > r + 30 && b >= g,
};

/** The shape's fill or outline is now this colour, in any shade. */
export function colourIs(id: string, hue: keyof typeof HUES): Check {
  return scene("change-present", (now) => {
    const el = liveElements(now).find((e) => e.id === id) as SceneElement | undefined;
    const colours = [el?.backgroundColor, el?.strokeColor].map(rgb);
    return colours.some((c) => c && HUES[hue](c)) ? null : `The shape is not ${hue}.`;
  });
}
