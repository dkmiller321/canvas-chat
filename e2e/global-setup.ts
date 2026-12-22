import type { FullConfig } from "@playwright/test";

/**
 * Hit each route once so `next dev` compiles it before the timed assertions run.
 * Responses are ignored: this only warms the compiler.
 */
export default async function globalSetup(config: FullConfig) {
  const baseURL = config.projects[0]?.use.baseURL;
  if (!baseURL) return;
  const warm = (path: string, init?: RequestInit) => fetch(new URL(path, baseURL), init).catch(() => undefined);
  await warm("/");
  await warm("/settings");
  await warm("/evals");
  await warm("/c/00000000-0000-0000-0000-000000000000");
  await warm("/api/conversations");
  await warm("/api/conversations/00000000-0000-0000-0000-000000000000");
  await warm("/api/artifacts/00000000-0000-0000-0000-000000000000");
  await warm("/api/artifacts/00000000-0000-0000-0000-000000000000/versions");
  await warm("/api/chat", { method: "POST", body: "{}" });
  await warm("/api/settings");
  await warm("/api/evals/suite");
  await warm("/api/evals/models?id=mock/alpha");
  await warm("/api/evals/estimate", { method: "POST", body: "{}" });
  await warm("/api/evals/runs");
  await warm("/api/evals/runs", { method: "POST", body: "{}" });
  await warm("/api/evals/runs/00000000-0000-0000-0000-000000000000");
  await warm("/api/evals/runs/00000000-0000-0000-0000-000000000000/results");
  await warm("/api/evals/runs/00000000-0000-0000-0000-000000000000/cancel", { method: "POST" });
  await warm("/api/modules");
  await warm("/video");
  await warm("/video/00000000-0000-0000-0000-000000000000");
  await warm("/api/video/status");
  await warm("/api/video/clips");
  await warm("/api/video/clips", { method: "POST", body: "{}" });
  await warm("/api/video/clips/00000000-0000-0000-0000-000000000000");
  await warm("/api/video/clips/00000000-0000-0000-0000-000000000000/regenerate", { method: "POST" });
  await warm("/api/video/clips/00000000-0000-0000-0000-000000000000/animate", { method: "POST" });
  await warm("/api/video/clips/00000000-0000-0000-0000-000000000000/still");
  await warm("/api/video/clips/00000000-0000-0000-0000-000000000000/video");
  await warm("/api/video/models");
  await warm("/api/test/video/clips/00000000-0000-0000-0000-000000000000");
  await warm("/workflow");
  await warm("/api/workflow/projects");
  await warm("/api/workflow/projects", { method: "POST", body: "{}" });
  await warm("/api/workflow/projects/00000000-0000-0000-0000-000000000000", { method: "PATCH", body: "{}" });
  await warm("/api/workflow/projects/00000000-0000-0000-0000-000000000000/features", { method: "POST", body: "{}" });
  await warm("/api/workflow/projects/00000000-0000-0000-0000-000000000000/events");
  await warm("/api/workflow/projects/00000000-0000-0000-0000-000000000000/board");
  await warm("/api/workflow/features/00000000-0000-0000-0000-000000000000", { method: "PATCH", body: "{}" });
  await warm("/api/workflow/features/00000000-0000-0000-0000-000000000000/misses", { method: "POST", body: "{}" });
  await warm("/api/workflow/misses/00000000-0000-0000-0000-000000000000", { method: "PATCH", body: "{}" });
  await warm("/api/workflow/events", { method: "POST", body: "{}" });
  await warm("/api/workflow/projects/00000000-0000-0000-0000-000000000000/live");
  await warm("/api/workflow/projects/00000000-0000-0000-0000-000000000000/refresh", { method: "POST" });
  await warm("/api/test/workflow/calls");
  await warm("/api/test/workflow/github", { method: "POST", body: "{}" });
}
