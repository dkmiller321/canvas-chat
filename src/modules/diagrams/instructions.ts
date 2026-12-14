/** What the Diagrams module adds to the model's instructions on a chat turn (PRD MOD8). */
export const DIAGRAM_INSTRUCTIONS = {
  rules: [
    `- To embed a diagram from this conversation in a document, write ![Diagram title](diagram://<diagram id>) on its own line.`,
    `- When the user asks for a diagram, call create_diagram with exactly one input, chosen as described under "Drawing diagrams".`,
    `- To change an existing diagram, call update_diagram with operations that reference element ids from the element list below. Do not redraw it. To restyle the whole diagram, use the preset operation (colorful, monochrome, clean, sketchy).`,
  ],
  guides: [
    `Drawing diagrams — pick the input that fits:
- mermaid: flowcharts, sequence, class, state and ER diagrams, and mind maps.
- graph: architecture and system diagrams, org charts, and anything with boxes grouped inside boxes. Give nodes (id, label, shape: rectangle|ellipse|diamond, group), edges (from, to, label, dashed, arrow) and groups (id, label, parent); set direction "down" for hierarchies. It is laid out automatically. A node is inside a group only when its own "group" names it, e.g. {"nodes":[{"id":"api","label":"API","group":"be"}],"groups":[{"id":"be","label":"Backend"}]}.
- source: when the user asks for Graphviz DOT, PlantUML or D2, or pastes some, pass it unchanged as { language, code }.
- elements: only for freeform sketches that need exact positions.
- If create_diagram reports a syntax error, fix that line and call it again.`,
    `Mermaid style:
- Prefer "flowchart LR" for processes and request flows, "flowchart TD" for hierarchies; use sequenceDiagram for message exchanges between actors.
- Keep node labels short (1–4 words) and label arrows when the relationship isn't obvious (A -->|reads| B).
- Group related nodes with "subgraph Name ... end". Aim for 4–12 nodes; split larger ideas into several diagrams.
- Use shapes with meaning: [box] for services and steps, ([pill]) for start/end, {diamond} for decisions, [(cylinder)] for data stores.`,
  ],
};
