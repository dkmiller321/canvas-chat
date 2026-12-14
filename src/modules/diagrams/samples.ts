/** Diagram sources that the mock scripts send and the layout tests draw. */

export const ARCH_GRAPH = {
  direction: "right",
  groups: [{ id: "backend", label: "Backend" }],
  nodes: [
    { id: "web", label: "Web" },
    { id: "api", label: "API", group: "backend" },
    { id: "worker", label: "Worker", group: "backend" },
    { id: "db", label: "Database", shape: "ellipse", group: "backend" },
  ],
  edges: [
    { from: "web", to: "api", label: "HTTPS" },
    { from: "api", to: "db", label: "SQL" },
    { from: "api", to: "worker", label: "jobs", dashed: true },
    { from: "worker", to: "db" },
  ],
};
