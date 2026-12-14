import type { Graph } from "@/modules/diagrams/formats/graph";
import { placeLabels } from "@/modules/diagrams/labels";
import { edgePoint, tidyLayout } from "@/modules/diagrams/layout";

/**
 * Compound layout for graphs with groups (G10). Each group is laid out on its
 * own, innermost first, and then takes part in its parent's layout as a single
 * box the size of its frame, so frames never overlap each other or an
 * unrelated shape.
 *
 * Arrows inside one level keep the route the layout gave them. An arrow between
 * groups follows the route its groups' common level gave the group boxes (so a
 * feedback arrow goes around the other groups, not across them), and crosses
 * each frame through a "port" on the side that route leaves or enters by. A port
 * is an empty slot in the group's own layout, a clear lane between its shapes.
 * It is skipped for a shape already on that edge, which can go straight out.
 */

type El = Parameters<typeof tidyLayout>[0][number];
type Box = { x: number; y: number; width: number; height: number };
type Point = { x: number; y: number };
/** A group's frame, outermost first in the result. */
export type Frame = Box & { id: string; label: string; depth: number };
/** Which frame edge a port uses: the one facing downstream in the flow, or upstream. */
type Side = "after" | "before";

/** Frame padding around a group's contents, and the extra room above them for its title. */
const FRAME_PAD = 24;
const FRAME_TITLE = 34;
const ROOT = "#root";
const GROUP = "#group:";
const pseudoId = (group: string) => `${GROUP}${group}`;
const isPseudo = (id: string) => id.startsWith(GROUP);

/**
 * Join an arrow's points so its label sits midway along the stretch between the
 * frames. Excalidraw puts a label on the middle point of an odd-length point list,
 * so that midpoint goes in the middle, padded with points along the same stretch.
 */
function labelInTheGap(before: Point[], after: Point[]): Point[] {
  const from = before.at(-1)!;
  const to = after[0]!;
  const lerp = (p: Point, q: Point, t: number) => ({ x: p.x + (q.x - p.x) * t, y: p.y + (q.y - p.y) * t });
  const mid = lerp(from, to, 0.5);
  const padBefore = Math.max(0, after.length - before.length);
  const padAfter = Math.max(0, before.length - after.length);
  return [
    ...before,
    ...Array.from({ length: padBefore }, (_, k) => lerp(from, mid, (k + 1) / (padBefore + 1))),
    mid,
    ...Array.from({ length: padAfter }, (_, k) => lerp(mid, to, (k + 1) / (padAfter + 1))),
    ...after,
  ];
}

export function compoundLayout<T extends El>(
  elements: T[],
  g: Graph,
  ids: Map<string, string>,
): { elements: T[]; frames: Frame[] } {
  const groups = g.groups ?? [];
  if (!groups.length) return { elements: placeLabels(tidyLayout(elements, { direction: g.direction })), frames: [] };

  const down = g.direction === "down";
  /** Position along the flow, and across it. */
  const along = (p: Point) => (down ? p.y : p.x);
  const alongStart = (b: Box) => (down ? b.y : b.x);
  const alongEnd = (b: Box) => (down ? b.y + b.height : b.x + b.width);

  const byId = new Map(elements.map((e) => [e.id, e]));
  const parent = new Map(groups.map((gr) => [gr.id, gr.parent ?? ROOT]));
  const innermost = new Map<string, string>(); // element id → group (or ROOT)
  for (const n of g.nodes) innermost.set(ids.get(n.id)!, n.group ?? ROOT);
  const depth = (gid: string): number => (gid === ROOT ? 0 : 1 + depth(parent.get(gid)!));
  /** A group and its enclosing groups, innermost first (ROOT excluded). */
  const ancestors = (gid: string): string[] => (gid === ROOT ? [] : [gid, ...ancestors(parent.get(gid)!)]);

  /** The item standing for element `el` in level `level`: the element itself, a child group's box, or null. */
  const repAt = (el: string, level: string): string | null => {
    const gid = innermost.get(el);
    if (gid === undefined) return null;
    if (gid === level) return el;
    const child = ancestors(gid).find((a) => parent.get(a) === level);
    return child ? pseudoId(child) : null;
  };

  const arrows = elements.filter((e) => e.type === "arrow" && !e.isDeleted);
  const ends = (a: El) => [a.startBinding?.elementId, a.endBinding?.elementId] as const;

  // Declaration order, so the layout's tie-breaks follow the source.
  const order = new Map<string, number>();
  g.nodes.forEach((n, i) => order.set(ids.get(n.id)!, i));
  groups.forEach((gr, i) => order.set(pseudoId(gr.id), g.nodes.length + i));
  const firstIndex = (item: string): number => {
    if (!isPseudo(item)) return order.get(item) ?? 0;
    const gid = item.slice(GROUP.length);
    const inside = g.nodes.filter((n) => n.group && ancestors(n.group).includes(gid));
    return Math.min(order.get(item)!, ...inside.map((n) => order.get(ids.get(n.id)!)!));
  };
  const levels = [...groups.map((gr) => gr.id), ROOT].sort((a, b) => depth(b) - depth(a));

  /** One layout pass. `sides` says which frame edge each `${arrow}@${group}` port uses. */
  function run(sides: Map<string, Side>) {
    const sizes = new Map<string, { width: number; height: number }>(); // group → frame size
    const offsets = new Map<string, { level: string; dx: number; dy: number }>(); // item → offset in its level
    const routed = new Map<string, { level: string; el: El }>(); // arrow → route within a level
    const backbone = new Map<string, { level: string; points: Point[] }>(); // arrow → route between groups
    const ports = new Map<string, Point[]>(); // `${arrow}@${group}` → waypoints, relative to the frame

    for (const level of levels) {
      const items = [
        ...g.nodes.filter((n) => (n.group ?? ROOT) === level).map((n) => ids.get(n.id)!),
        ...groups.filter((gr) => (gr.parent ?? ROOT) === level && sizes.has(gr.id)).map((gr) => pseudoId(gr.id)),
      ].sort((a, b) => firstIndex(a) - firstIndex(b));
      if (!items.length) continue;

      // A vertical stack as the starting point: nothing contains anything, order follows the source.
      let y = 0;
      const mini: El[] = items.map((item) => {
        const real = byId.get(item);
        const size = real ?? sizes.get(item.slice(GROUP.length))!;
        const el: El = { id: item, type: real?.type ?? "rectangle", x: 0, y, width: size.width, height: size.height };
        y += size.height + 10;
        return el;
      });
      const inLevel = new Set(items);
      for (const a of arrows) {
        const [from, to] = ends(a);
        const rf = from ? repAt(from, level) : null;
        const rt = to ? repAt(to, level) : null;
        if (!rf || !rt || rf === rt || !inLevel.has(rf) || !inLevel.has(rt)) continue;
        mini.push({ ...a, startBinding: { elementId: rf }, endBinding: { elementId: rt } });
        // The arrow's label, so gaps leave room for it.
        for (const t of elements) if (t.type === "text" && t.containerId === a.id) mini.push({ ...t });
      }

      // Arrows with exactly one end inside this group cross its frame.
      const crossing: { arrow: string; rep: string; leaving: boolean; side: Side }[] = [];
      if (level !== ROOT) {
        for (const a of arrows) {
          const [from, to] = ends(a);
          const rf = from ? repAt(from, level) : null;
          const rt = to ? repAt(to, level) : null;
          if (Boolean(rf) === Boolean(rt)) continue;
          const leaving = Boolean(rf);
          const side = sides.get(`${a.id}@${level}`) ?? (leaving ? "after" : "before");
          crossing.push({ arrow: a.id, rep: (rf ?? rt)!, leaving, side });
        }
      }
      // A shape already in the first (or last) column can go straight out of that edge: no slot needed.
      const plain = tidyLayout(mini, { direction: g.direction });
      const plainBoxes = plain.filter((e) => inLevel.has(e.id));
      const minEnd = Math.min(...plainBoxes.map(alongEnd));
      const maxStart = Math.max(...plainBoxes.map(alongStart));
      const onEdge = (rep: string, side: Side) => {
        const b = plainBoxes.find((e) => e.id === rep)!;
        return side === "before" ? alongStart(b) < minEnd : alongEnd(b) > maxStart;
      };
      const portOf = new Map<string, (typeof crossing)[number]>();
      for (const c of crossing) {
        if (onEdge(c.rep, c.side)) continue;
        const id = `#port:${c.arrow}`;
        mini.push({ id, type: "rectangle", x: 0, y, width: 2, height: 2 });
        y += 12;
        // A slot before its shape in the flow when it uses the upstream edge, after it otherwise.
        const after = c.side === "after";
        mini.push({
          id: `${id}:link`,
          type: "arrow",
          x: 0,
          y: 0,
          width: 0,
          height: 0,
          startBinding: { elementId: after ? c.rep : id },
          endBinding: { elementId: after ? id : c.rep },
        });
        portOf.set(id, c);
      }
      const laid = portOf.size ? tidyLayout(mini, { direction: g.direction }) : plain;
      const boxes = new Map(laid.filter((e) => inLevel.has(e.id)).map((e) => [e.id, e]));
      // The frame holds its shapes, the routes between them (a route can bend around a shape)
      // and its ports' slots, so an arrow leaving the group always goes through its own lane.
      const extents: Box[] = [...boxes.values(), ...laid.filter((e) => portOf.has(e.id))];
      for (const a of laid) {
        if (
          a.type !== "arrow" ||
          !boxes.has(a.startBinding?.elementId ?? "") ||
          !boxes.has(a.endBinding?.elementId ?? "")
        )
          continue;
        for (const [px, py] of (a.points as [number, number][] | undefined) ?? []) {
          extents.push({ x: a.x + px, y: a.y + py, width: 0, height: 0 });
        }
      }
      const x0 = Math.min(...extents.map((b) => b.x));
      const y0 = Math.min(...extents.map((b) => b.y));
      const x1 = Math.max(...extents.map((b) => b.x + b.width));
      const y1 = Math.max(...extents.map((b) => b.y + b.height));
      const [ox, oy] = level === ROOT ? [0, 0] : [x0 - FRAME_PAD, y0 - FRAME_PAD - FRAME_TITLE];
      const local = (p: Point) => ({ x: p.x - ox, y: p.y - oy });
      for (const [item, b] of boxes) offsets.set(item, { level, dx: b.x - ox, dy: b.y - oy });
      if (level !== ROOT)
        sizes.set(level, { width: x1 - x0 + 2 * FRAME_PAD, height: y1 - y0 + 2 * FRAME_PAD + FRAME_TITLE });

      // Each crossing arrow leaves (or enters) by its side's frame edge: through its slot if it has one.
      const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
      const edgeAt = (across: Point, side: Side): Point =>
        down
          ? { x: clamp(across.x, x0, x1), y: side === "after" ? y1 + FRAME_PAD : y0 - FRAME_PAD - FRAME_TITLE }
          : { x: side === "after" ? x1 + FRAME_PAD : x0 - FRAME_PAD, y: clamp(across.y, y0, y1) };
      for (const c of crossing) {
        const slotEl = laid.find((e) => e.id === `#port:${c.arrow}`);
        const rep = boxes.get(c.rep)!;
        const through = slotEl
          ? { x: slotEl.x + 1, y: slotEl.y + 1 }
          : { x: rep.x + rep.width / 2, y: rep.y + rep.height / 2 };
        const points = slotEl ? [through, edgeAt(through, c.side)] : [edgeAt(through, c.side)];
        ports.set(`${c.arrow}@${level}`, (c.leaving ? points : points.reverse()).map(local));
      }

      for (const a of laid) {
        if (a.type !== "arrow" || a.id.startsWith("#port:")) continue;
        const [from, to] = ends(byId.get(a.id)!);
        const rel = { ...a, x: a.x - ox, y: a.y - oy };
        // Between two shapes of this level: its own route. Otherwise it links group boxes: a backbone.
        if (from && to && boxes.has(from) && boxes.has(to)) routed.set(a.id, { level, el: rel });
        else {
          const pts = (a.points as [number, number][]).map(([px, py]) => local({ x: a.x + px, y: a.y + py }));
          backbone.set(a.id, { level, points: pts });
        }
      }
    }

    // Absolute positions, from the root down.
    const origin = new Map<string, Point>([[ROOT, { x: 0, y: 0 }]]);
    const placed = new Map<string, Box>();
    for (const level of [...levels].reverse()) {
      const o = origin.get(level);
      if (!o) continue;
      for (const [item, off] of offsets) {
        if (off.level !== level) continue;
        const pos = { x: o.x + off.dx, y: o.y + off.dy };
        if (isPseudo(item)) origin.set(item.slice(GROUP.length), pos);
        else placed.set(item, { ...pos, width: byId.get(item)!.width, height: byId.get(item)!.height });
      }
    }
    return { sizes, routed, backbone, ports, origin, placed };
  }

  // Pass 1 finds how each arrow between groups runs at its groups' common level; pass 2 puts
  // each port on the edge that route uses (a feedback arrow leaves upstream and enters downstream).
  let pass = run(new Map());
  const sides = new Map<string, Side>();
  for (const a of arrows) {
    const bb = pass.backbone.get(a.id);
    if (!bb || bb.points.length < 2) continue;
    const [from, to] = ends(a);
    const o = pass.origin.get(bb.level)!;
    const boxOf = (el: string) => {
      const rep = repAt(el, bb.level)!;
      if (!isPseudo(rep)) return pass.placed.get(rep)!;
      const gid = rep.slice(GROUP.length);
      return { ...pass.origin.get(gid)!, ...pass.sizes.get(gid)! };
    };
    const sideOf = (box: Box, p: Point): Side =>
      along({ x: p.x + o.x, y: p.y + o.y }) <= alongStart(box) + 1 ? "before" : "after";
    const leaveSide = sideOf(boxOf(from!), bb.points[0]!);
    const enterSide = sideOf(boxOf(to!), bb.points.at(-1)!);
    const common = new Set(ancestors(bb.level === ROOT ? ROOT : bb.level));
    for (const gid of ancestors(innermost.get(from!)!)) if (!common.has(gid)) sides.set(`${a.id}@${gid}`, leaveSide);
    for (const gid of ancestors(innermost.get(to!)!)) if (!common.has(gid)) sides.set(`${a.id}@${gid}`, enterSide);
  }
  const needsSecondPass = [...sides].some(([key, side]) => {
    const [arrow, gid] = key.split("@") as [string, string];
    const leaving = ancestors(innermost.get(ends(byId.get(arrow)!)[0]!)!).includes(gid);
    return side !== (leaving ? "after" : "before");
  });
  if (needsSecondPass) pass = run(sides);
  const { sizes, routed, backbone, ports, origin, placed } = pass;

  const frames: Frame[] = groups
    .filter((gr) => origin.has(gr.id) && sizes.has(gr.id))
    .map((gr) => ({ id: gr.id, label: gr.label, depth: depth(gr.id), ...origin.get(gr.id)!, ...sizes.get(gr.id)! }))
    .sort((a, b) => a.depth - b.depth);

  const delta = new Map<string, { dx: number; dy: number }>();
  for (const [id, box] of placed) delta.set(id, { dx: box.x - byId.get(id)!.x, dy: box.y - byId.get(id)!.y });
  const laidOut = elements.map((e) => {
    const own = delta.get(e.id) ?? (e.containerId ? delta.get(e.containerId) : undefined);
    if (own && e.type !== "arrow") return { ...e, x: e.x + own.dx, y: e.y + own.dy };
    if (e.type !== "arrow") return e;
    const route = routed.get(e.id);
    if (route) {
      const o = origin.get(route.level)!;
      return { ...e, x: route.el.x + o.x, y: route.el.y + o.y, points: route.el.points, roundness: route.el.roundness };
    }
    const [from, to] = ends(e);
    const a = from ? placed.get(from) : undefined;
    const b = to ? placed.get(to) : undefined;
    if (!a || !b) return e;
    // Out through the ports of the groups it leaves (innermost first), along the backbone,
    // in through the ports of those it enters.
    const leaves = ancestors(innermost.get(from!)!);
    const enters = ancestors(innermost.get(to!)!);
    const waypoints = (groupsCrossed: string[]) =>
      groupsCrossed.flatMap((gid) => {
        // Port points are relative to the group's frame, whose absolute position is its origin.
        const port = ports.get(`${e.id}@${gid}`);
        const at = origin.get(gid);
        return port && at ? port.map((p) => ({ x: p.x + at.x, y: p.y + at.y })) : [];
      });
    const out = waypoints(leaves.filter((gid) => !enters.includes(gid)));
    const into = waypoints(enters.filter((gid) => !leaves.includes(gid)).reverse());
    const bb = backbone.get(e.id);
    const bo = bb ? origin.get(bb.level)! : { x: 0, y: 0 };
    // The backbone's ends sit on the group boxes; its bends in between are what we follow.
    const bends = bb ? bb.points.slice(1, -1).map((p) => ({ x: p.x + bo.x, y: p.y + bo.y })) : [];
    const centre = (r: Box) => ({ x: r.x + r.width / 2, y: r.y + r.height / 2 });
    const firstVia = out[0] ?? bends[0] ?? into[0];
    const lastVia = into.at(-1) ?? bends.at(-1) ?? out.at(-1);
    const start = edgePoint(a, firstVia ?? centre(b));
    const end = edgePoint(b, lastVia ?? centre(a));
    const via = [...out, ...bends, ...into];
    const all = !via.length
      ? [start, end]
      : bends.length
        ? [start, ...via, end]
        : labelInTheGap([start, ...out], [...into, end]);
    const xs = all.map((p) => p.x);
    const ys = all.map((p) => p.y);
    return {
      ...e,
      x: start.x,
      y: start.y,
      width: Math.max(...xs) - Math.min(...xs),
      height: Math.max(...ys) - Math.min(...ys),
      points: all.map((p) => [p.x - start.x, p.y - start.y] as [number, number]),
      ...(via.length ? { roundness: null } : {}), // sharp corners follow the port and backbone bends
    };
  });
  return { elements: placeLabels(laidOut, frames), frames };
}
