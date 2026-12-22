"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import type { Board, ProjectSettings } from "../types";
import { getLive, refreshBoard, type BoardAnswer } from "./api";
import { BoardView, cardId } from "./board-view";
import { FeatureDetail } from "./feature-detail";
import { GateLegend } from "./gate-mark";
import { GitHubStatus } from "./github-status";
import { LiveStrip } from "./live-strip";
import { readsLedger } from "./reads";
import { WorkflowShell } from "./shell";

/** How often the strip asks while the page is visible (W15). */
const ASK_EVERY_MS = 3_000;

/** A `<select>` of the tracked projects. Choosing one opens its board. */
function ProjectPicker({ projects, current }: { projects: ProjectSettings[]; current: string }) {
  const router = useRouter();
  return (
    <label className="flex items-center gap-2 text-sm">
      <span className="text-muted-foreground">Project</span>
      <select
        data-testid="project-picker"
        value={current}
        onChange={(event) => router.push(`/workflow?project=${encodeURIComponent(event.target.value)}`)}
        className="h-8 rounded-md border border-input bg-background px-2 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        {projects.map((project) => (
          <option key={project.id} value={project.key}>
            {project.name}
          </option>
        ))}
      </select>
    </label>
  );
}

/**
 * One project's tracker: the strip, GitHub's state, the board and the opened card. It
 * opens with the board the server read, and then follows the strip's answers.
 */
function Tracker({ projects, initial }: { projects: ProjectSettings[]; initial: Board }) {
  const [board, setBoard] = useState(initial);
  const [reading, setReading] = useState(false);
  // Why the board on show could not be read again, when it could not.
  const [trouble, setTrouble] = useState<"refused" | "gone" | null>(null);
  const [openKey, setOpenKey] = useState<string | null>(null);
  const projectId = initial.project.id;
  const [reads] = useState(readsLedger);
  const lost = trouble === "gone";

  useEffect(() => {
    // A project the server no longer tracks is not asked about again.
    if (lost) return;
    let timer: ReturnType<typeof setInterval> | undefined;
    let asking = false;
    let left = false;

    // The strip's question (W15). The server answers it from what it keeps, and the page never has
    // GitHub read because of it: with nothing kept the answer verifies nothing, and the page says so.
    async function ask() {
      if (asking) return;
      asking = true;
      const poll = reads.poll();
      const next = await getLive(projectId);
      asking = false;
      if (left || next === null) return;
      if (next === "gone") return setTrouble("gone");
      const may = poll.answer();
      if (may === "board") setBoard(next);
      // A read the owner asked for is under way, and what it brings is newer than this board: only the strip moves.
      if (may === "strip") setBoard((now) => ({ ...now, live: next.live }));
    }
    const start = () => {
      timer ??= setInterval(() => void ask(), ASK_EVERY_MS);
    };
    const stop = () => {
      clearInterval(timer);
      timer = undefined;
    };
    // A hidden page asks nothing. Shown again, it asks at once and then every few seconds.
    const onVisibility = () => {
      if (document.visibilityState !== "visible") return stop();
      void ask();
      start();
    };

    if (document.visibilityState === "visible") start();
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      left = true;
      stop();
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [projectId, reads, lost]);

  /** A read the owner asked for. Of two that cross, the one asked for last is the one shown. */
  async function read(ask: (projectId: string) => Promise<BoardAnswer>) {
    const mine = reads.start();
    const answer = await ask(projectId);
    if (!mine.end()) return;
    if (answer === "gone") return setTrouble("gone");
    if (answer) setBoard(answer);
    setTrouble(answer ? null : "refused");
  }

  async function refresh() {
    setReading(true);
    await read(refreshBoard);
    setReading(false);
  }

  function closeCard(key: string) {
    setOpenKey(null);
    // Back to the card that opened the panel, so the keyboard is not left on a button that is gone.
    document.getElementById(cardId(key))?.focus();
  }

  const opened = board.features.find((feature) => feature.key === openKey) ?? null;
  return (
    <WorkflowShell action={<ProjectPicker projects={projects} current={board.project.key} />}>
      <LiveStrip live={board.live} />
      <GitHubStatus github={board.github} reading={reading} onRefresh={refresh} />
      {trouble === "refused" && (
        <p role="alert" className="max-w-prose text-sm text-destructive">
          The app&rsquo;s server gave no board just now, so GitHub&rsquo;s facts on this page are as they were. Check
          that the app is running, then press Refresh.
        </p>
      )}
      {lost && (
        <p role="alert" className="max-w-prose text-sm text-destructive">
          {board.project.name} is no longer tracked here, so this board will not change.{" "}
          <a
            href="/workflow"
            className="rounded-sm underline underline-offset-2 outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            Open Workflow again
          </a>{" "}
          for the projects that are.
        </p>
      )}
      <section aria-labelledby="board-heading" className="flex flex-col gap-3">
        <div>
          <h2 id="board-heading" className="text-base font-semibold">
            {board.project.name}
          </h2>
          <p className="text-sm text-muted-foreground">
            <code className="font-mono text-[0.9em] text-foreground">{board.project.repo}</code> on GitHub
            {board.project.defaultBranch && (
              <>
                , default branch{" "}
                <code className="font-mono text-[0.9em] text-foreground">{board.project.defaultBranch}</code>
              </>
            )}
          </p>
        </div>
        <BoardView
          features={board.features}
          openKey={opened?.key ?? null}
          onOpen={(key) => setOpenKey(key === openKey ? null : key)}
        />
        <GateLegend />
        {board.features.length === 0 && (
          <p className="text-sm text-muted-foreground">
            {board.project.name} has no feature yet. A feature ties a spec, its tests, a branch and a pull request to
            one card.
          </p>
        )}
      </section>
      {opened && <FeatureDetail feature={opened} onClose={() => closeCard(opened.key)} />}
    </WorkflowShell>
  );
}

/** The Workflow page (W1). With no tracked project there is no board to show. */
export function WorkflowView({ projects, initial }: { projects: ProjectSettings[]; initial: Board | null }) {
  if (!initial) {
    return (
      <WorkflowShell>
        <div data-testid="workflow-empty" className="max-w-prose rounded-lg border bg-card px-4 py-3 text-sm">
          <p className="mb-1 font-medium">No project is tracked yet</p>
          <p className="text-muted-foreground">
            A tracked project is a GitHub repository, with the features you want to follow through the eight stages.
          </p>
        </div>
      </WorkflowShell>
    );
  }
  // Keyed by the project, so choosing another one starts from its own board.
  return <Tracker key={initial.project.id} projects={projects} initial={initial} />;
}
