import { readFacts, type ProjectFacts } from "./facts";
import { GitHubError, type GitHubSource } from "./github/client";
import type { FeatureSettings, GitHubErrorCode, ProjectSettings } from "./types";

/**
 * What is kept of GitHub's facts, in the server's memory (PRD Addendum F, W12). One
 * entry for each project, a failed read included, reused for 60 seconds. One read is in
 * flight for a project at a time.
 */

/** How long a read is reused before the board reads again. */
export const KEEP_MS = 60_000;

/** One read of a project, as it is kept. */
export type Read =
  | { status: "ok"; readAt: Date; facts: ProjectFacts }
  | { status: "error"; readAt: Date; code: GitHubErrorCode; message: string };

/** What the board is built from: a read, or why there is none. */
export type Facts = Read | { status: "setup" } | { status: "unread" };

/** What a read is made for. */
export type Subject = { project: ProjectSettings; features: FeatureSettings[]; missPulls: number[] };

export type FactsKeeper = {
  /** The kept read when it is under 60 seconds old; a new read otherwise. */
  current(subject: Subject): Promise<Facts>;
  /** A new read, whatever is kept. */
  refresh(subject: Subject): Promise<Facts>;
  /** What is kept for the project as it is now, however old. It never calls GitHub. */
  kept(subject: Subject): Facts;
  /** Empties what is kept for a project, or for all of them. */
  forget(projectId?: string): void;
};

/**
 * A subject as text. A request reads its rows and then asks for the facts; a change that
 * lands between the two would otherwise have its old rows read, and that read kept as if
 * it were of the project as it is now.
 */
const subjectText = ({ project, features, missPulls }: Subject) =>
  JSON.stringify([project, features, [...new Set(missPulls)].sort((a, b) => a - b)]);

export function factsKeeper(options: { source: () => GitHubSource; now?: () => Date; keepMs?: number }): FactsKeeper {
  const now = options.now ?? (() => new Date());
  const keepMs = options.keepMs ?? KEEP_MS;
  // Each with the subject it was made for, as text.
  const kept = new Map<string, { read: Read; subject: string }>();
  // Counts the times a project's keep was emptied. A read that was under way then is neither kept nor joined afterwards.
  const emptied = new Map<string, number>();
  const inFlight = new Map<string, { reading: Promise<Read>; subject: string; emptied: number }>();

  async function read(source: GitHubSource, { project, features, missPulls }: Subject): Promise<Read> {
    try {
      const facts = await readFacts(source.client(project.repo), project, features, missPulls);
      return { status: "ok", readAt: now(), facts };
    } catch (error) {
      // A GitHubError is GitHub failing, said in the app's own sentence. Anything else is a fault of this code.
      if (!(error instanceof GitHubError)) throw error;
      return { status: "error", readAt: now(), code: error.code, message: error.message };
    }
  }

  function start(source: GitHubSource, subject: Subject): Promise<Read> {
    const id = subject.project.id;
    const asked = subjectText(subject);
    const generation = emptied.get(id) ?? 0;
    const running = inFlight.get(id);
    if (running) {
      if (running.subject === asked && running.emptied === generation) return running.reading;
      // A read for the project as it was before a change, or from before the keep was emptied.
      // One read is in flight for a project at a time, so this one waits its turn.
      const next = () => start(source, subject);
      return running.reading.then(next, next);
    }
    const reading = read(source, subject).then((result) => {
      if ((emptied.get(id) ?? 0) === generation) kept.set(id, { read: result, subject: asked });
      return result;
    });
    const settled = reading.finally(() => {
      if (inFlight.get(id)?.reading === settled) inFlight.delete(id);
    });
    inFlight.set(id, { reading: settled, subject: asked, emptied: generation });
    return settled;
  }

  return {
    async current(subject) {
      const source = options.source();
      // Without a token GitHub is never called (W9).
      if (!source.hasToken()) return { status: "setup" };
      const last = kept.get(subject.project.id);
      // A read answers for the features and pull requests it was asked about, and for no others.
      const answers = last?.subject === subjectText(subject);
      if (last && answers && now().getTime() - last.read.readAt.getTime() < keepMs) return last.read;
      return start(source, subject);
    },
    async refresh(subject) {
      const source = options.source();
      if (!source.hasToken()) return { status: "setup" };
      return start(source, subject);
    },
    kept(subject) {
      if (!options.source().hasToken()) return { status: "setup" };
      const last = kept.get(subject.project.id);
      return last?.subject === subjectText(subject) ? last.read : { status: "unread" };
    },
    forget(projectId) {
      const ids = projectId === undefined ? new Set([...kept.keys(), ...inFlight.keys()]) : [projectId];
      // A read under way stays in flight until it ends, so that the next one waits for it.
      for (const id of ids) {
        kept.delete(id);
        emptied.set(id, (emptied.get(id) ?? 0) + 1);
      }
    },
  };
}
