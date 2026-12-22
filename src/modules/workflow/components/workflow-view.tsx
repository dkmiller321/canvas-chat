"use client";

import { Plus, Settings2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import type { Board, ProjectSettings } from "../types";
import { getBoard, getLive, refreshBoard, type BoardAnswer } from "./api";
import { BoardView, cardId } from "./board-view";
import { FeatureDetail } from "./feature-detail";
import { GateLegend } from "./gate-mark";
import { GitHubStatus } from "./github-status";
import { LiveStrip } from "./live-strip";
import { MetricsView } from "./metrics-view";
import { Misses } from "./misses";
import { ProjectForm } from "./project-form";
import { readsLedger } from "./reads";
import { SetupPanel, type SetupStart } from "./setup-panel";
import { WorkflowShell } from "./shell";

/** How often the strip asks while the page is visible (W15). */
const ASK_EVERY_MS = 3_000;

/** The address of a project's board, or of the page itself when no project is named. */
const pageOf = (key: string | null) => (key === null ? "/workflow" : `/workflow?project=${encodeURIComponent(key)}`);

/** A `<select>` of the tracked projects. Choosing one opens its board. */
function ProjectPicker({ projects, current }: { projects: ProjectSettings[]; current: string }) {
  const router = useRouter();
  return (
    <label className="flex items-center gap-2 text-sm">
      <span className="text-muted-foreground">Project</span>
      <select
        data-testid="project-picker"
        value={current}
        onChange={(event) => router.push(pageOf(event.target.value))}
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
 * One project's tracker: the strip, GitHub's state, the board with the opened card, the
 * loop metrics and the setup panel. It opens with the board the server read, and then
 * follows the strip's answers.
 */
function Tracker({ projects, initial }: { projects: ProjectSettings[]; initial: Board }) {
  const [board, setBoard] = useState(initial);
  // The reads the owner asked for that are under way: Refresh, and the read after a change made on the page.
  const [underWay, setUnderWay] = useState(0);
  const reading = underWay > 0;
  // Why the board on show could not be read again, when it could not.
  const [trouble, setTrouble] = useState<"refused" | "gone" | null>(null);
  const [openKey, setOpenKey] = useState<string | null>(null);
  // The setup panel, when it is open: where it starts, and the count of the clicks that asked for it.
  const [setup, setSetup] = useState<{ start: SetupStart; asked: number } | null>(null);
  const router = useRouter();
  const boardHeading = useRef<HTMLHeadingElement>(null);
  const setupButton = useRef<HTMLButtonElement>(null);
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
    setUnderWay((count) => count + 1);
    const answer = await ask(projectId);
    setUnderWay((count) => count - 1);
    if (!mine.end()) return;
    if (answer === "gone") return setTrouble("gone");
    if (answer) setBoard(answer);
    setTrouble(answer ? null : "refused");
  }

  const refresh = () => read(refreshBoard);

  /**
   * Reads the board again after the page changed a feature, a miss or the project's files.
   * The form that made the change waits for it, so what it changed is on the page before
   * it can be used again.
   */
  const reload = () => read(getBoard);

  /** Opens another project, or the page itself. The list of projects is read again on the way. */
  function openProject(key: string | null) {
    router.push(pageOf(key));
    router.refresh();
  }

  function closeCard(key: string) {
    setOpenKey(null);
    // Back to the card that opened the panel, so the keyboard is not left on a button that is gone.
    document.getElementById(cardId(key))?.focus();
  }

  const opened = board.features.find((feature) => feature.key === openKey) ?? null;
  return (
    <WorkflowShell
      action={
        <div className="flex flex-wrap items-center gap-3">
          <ProjectPicker projects={projects} current={board.project.key} />
          <Button
            variant="outline"
            size="sm"
            ref={setupButton}
            data-testid="setup-open"
            aria-expanded={setup !== null}
            onClick={() => setSetup((now) => (now ? null : { start: "top", asked: 0 }))}
          >
            <Settings2 aria-hidden />
            Setup
          </Button>
        </div>
      }
    >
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
        <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-2">
          <div>
            <h2 id="board-heading" ref={boardHeading} tabIndex={-1} className="text-base font-semibold outline-none">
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
          {/* The form is in Setup (PRD Addendum F, the page). This opens the panel at it. */}
          <Button
            variant="outline"
            size="sm"
            data-testid="feature-add"
            onClick={() => setSetup((now) => ({ start: "feature", asked: (now?.asked ?? 0) + 1 }))}
          >
            <Plus aria-hidden />
            Add a feature
          </Button>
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
      {opened && (
        <FeatureDetail feature={opened} onClose={() => closeCard(opened.key)}>
          <Misses
            key={opened.id}
            feature={opened}
            onChanged={reload}
            onRemoved={() => {
              setOpenKey(null);
              // The card and its panel are gone with the feature: the board's heading takes the keyboard.
              boardHeading.current?.focus();
              return reload();
            }}
          />
        </FeatureDetail>
      )}
      <MetricsView metrics={board.metrics} />
      {setup && (
        <SetupPanel
          project={board.project}
          start={setup.start}
          asked={setup.asked}
          onClose={() => {
            setSetup(null);
            // Back to the button that opens the panel, so the keyboard is not left on one that is gone.
            setupButton.current?.focus();
          }}
          onFeature={reload}
          onProject={openProject}
          onChanged={() => {
            // The picker shows the project's name, which the server lists.
            router.refresh();
            return reload();
          }}
        />
      )}
    </WorkflowShell>
  );
}

/** The Workflow page (W1). With no tracked project it shows the form that adds one (W20). */
export function WorkflowView({ projects, initial }: { projects: ProjectSettings[]; initial: Board | null }) {
  const router = useRouter();
  if (!initial) {
    return (
      <WorkflowShell>
        <div data-testid="workflow-empty" className="flex max-w-2xl flex-col gap-4 rounded-lg border bg-card px-4 py-4">
          <div className="text-sm">
            <p className="mb-1 font-medium">No project is tracked yet</p>
            <p className="max-w-prose text-muted-foreground">
              A tracked project is a GitHub repository, with the features you want to follow through the eight stages.
              Name one to start its board.
            </p>
          </div>
          <ProjectForm
            onAdded={(project) => {
              router.push(pageOf(project.key));
              router.refresh();
            }}
          />
        </div>
      </WorkflowShell>
    );
  }
  // Keyed by the project, so choosing another one starts from its own board.
  return <Tracker key={initial.project.id} projects={projects} initial={initial} />;
}
