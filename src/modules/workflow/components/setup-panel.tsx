"use client";

import { ArrowUpRight, Check, Copy, X } from "lucide-react";
import { useEffect, useRef, useState, useSyncExternalStore, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { HOOKS_DOCS_DATE, REPORTER_PATH, REPORTER_SCRIPT, SETTINGS_PATH, hooksSnippet } from "../reporter";
import type { ProjectSettings } from "../types";
import { FeatureForm } from "./feature-form";
import { Field, FormError, TextInput } from "./fields";
import { ProjectForm } from "./project-form";
import { changeProject, removeProject } from "./writes";

const HOOKS_DOCS = "https://code.claude.com/docs/en/hooks";

const never = () => () => {};
/** The address this page was opened at, which the hooks of a tracked repository post to. Empty on the server. */
const useOrigin = () =>
  useSyncExternalStore(
    never,
    () => window.location.origin,
    () => "",
  );

/** A block of text to paste somewhere else, with the button that copies it. */
function Paste({
  text,
  textId,
  copyId,
  what,
  tall,
}: {
  text: string;
  textId: string;
  copyId: string;
  what: string;
  tall?: boolean;
}) {
  const [said, setSaid] = useState<"copied" | "selected" | null>(null);
  const block = useRef<HTMLPreElement>(null);

  async function copy() {
    // A browser has a clipboard only at a secure address: localhost is one, and the app's
    // address on a local network is not. There, and when the browser refuses, the text is
    // selected instead, ready for the keyboard.
    const copied = navigator.clipboard
      ? await navigator.clipboard.writeText(text).then(
          () => true,
          () => false,
        )
      : false;
    if (!copied && block.current) window.getSelection()?.selectAllChildren(block.current);
    setSaid(copied ? "copied" : "selected");
    setTimeout(() => setSaid(null), copied ? 2_000 : 8_000);
  }

  return (
    <div className="relative">
      <pre
        ref={block}
        data-testid={textId}
        tabIndex={0}
        role="region"
        aria-label={what}
        className={`overflow-auto rounded-md border bg-muted/40 px-3 py-2 pr-24 font-mono text-xs leading-relaxed outline-none focus-visible:ring-2 focus-visible:ring-ring ${tall ? "max-h-72" : ""}`}
      >
        {text}
      </pre>
      <Button
        variant="outline"
        size="sm"
        data-testid={copyId}
        onClick={copy}
        className="absolute top-2 right-2 h-7 gap-1.5 px-2 text-xs"
      >
        {said === "copied" ? <Check aria-hidden /> : <Copy aria-hidden />}
        <span aria-live="polite">
          {said === "copied" ? "Copied" : said === "selected" ? "Selected: copy it with the keyboard" : "Copy"}
        </span>
        <span className="sr-only"> {what}</span>
      </Button>
    </div>
  );
}

const emptyAsNull = (text: string) => (text.trim() === "" ? null : text.trim());

/** The project's name, its repository and the four files every feature of it shares (W21). Its key does not change: the hooks send it. */
function ProjectFiles({ project, onChanged }: { project: ProjectSettings; onChanged: () => Promise<void> }) {
  const [name, setName] = useState(project.name);
  const [repo, setRepo] = useState(project.repo);
  const [instructionFile, setInstructionFile] = useState(project.instructionFile);
  const [ciWorkflow, setCiWorkflow] = useState(project.ciWorkflow);
  const [upkeepWorkflow, setUpkeepWorkflow] = useState(project.upkeepWorkflow ?? "");
  const [lessonsFile, setLessonsFile] = useState(project.lessonsFile ?? "");
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setSaved(false);
    // A space typed around a path would be stored as part of it, and the file never found.
    const done = await changeProject(project.id, {
      name: name.trim(),
      repo: repo.trim(),
      instructionFile: instructionFile.trim(),
      ciWorkflow: ciWorkflow.trim(),
      upkeepWorkflow: emptyAsNull(upkeepWorkflow),
      lessonsFile: emptyAsNull(lessonsFile),
    });
    if (!done.ok) return setError(done.error);
    setError(null);
    await onChanged();
    setSaved(true);
  }

  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-3">
      <div className="grid gap-x-4 gap-y-3 md:grid-cols-2 xl:grid-cols-3">
        <Field label="Name">
          <TextInput value={name} onChange={(event) => setName(event.target.value)} />
        </Field>
        <Field label="GitHub repository" hint="As owner/name. Changing it reads GitHub's facts again.">
          <TextInput mono value={repo} onChange={(event) => setRepo(event.target.value)} />
        </Field>
        <Field label="Instruction file" hint="Stage 2, Prepare, looks for it on the default branch.">
          <TextInput mono value={instructionFile} onChange={(event) => setInstructionFile(event.target.value)} />
        </Field>
        <Field label="CI workflow" hint="Stage 2 looks for this one too.">
          <TextInput mono value={ciWorkflow} onChange={(event) => setCiWorkflow(event.target.value)} />
        </Field>
        <Field label="Upkeep workflow" hint="The scheduled job of stage 8, Maintain. Leave empty when there is none.">
          <TextInput
            mono
            value={upkeepWorkflow}
            onChange={(event) => setUpkeepWorkflow(event.target.value)}
            placeholder=".github/workflows/upkeep.yml"
          />
        </Field>
        <Field label="Lessons log" hint="An edit of it reports stage 7, Close loop. Leave empty when there is none.">
          <TextInput
            mono
            value={lessonsFile}
            onChange={(event) => setLessonsFile(event.target.value)}
            placeholder="docs/LESSONS.md"
          />
        </Field>
      </div>
      {error && <FormError testId="project-settings-error">{error}</FormError>}
      <div className="flex items-center gap-3">
        <Button type="submit" size="sm" variant="outline">
          Save the project
        </Button>
        <span role="status" className="text-sm text-muted-foreground">
          {saved && "Saved."}
        </span>
      </div>
    </form>
  );
}

const STEP = "flex flex-col gap-2";
const code = "rounded bg-muted px-1 py-0.5 font-mono text-[0.85em]";

/** Where the panel starts when it opens: at its heading, or with the cursor in the form that adds a feature. */
export type SetupStart = "top" | "feature";

/**
 * Setup (PRD Addendum F, the page): the form that adds a feature (W20), the two things to
 * paste into a tracked repository, filled in with the project's key and the address this
 * page was opened at (W18), the project's own settings (W21), and the form that tracks
 * another project.
 */
export function SetupPanel({
  project,
  start,
  asked,
  onClose,
  onFeature,
  onChanged,
  onProject,
}: {
  project: ProjectSettings;
  start: SetupStart;
  /** Counts the clicks that asked for the panel, so one made while it is open is answered too. */
  asked: number;
  onClose: () => void;
  /** After a feature was added: reads the board again, and ends when it is read. */
  onFeature: () => Promise<void>;
  /** After the project's settings changed. */
  onChanged: () => Promise<void>;
  /** Opens a project by its key, or the first one when the key is null. */
  onProject: (key: string | null) => void;
}) {
  const origin = useOrigin();
  const heading = useRef<HTMLHeadingElement>(null);
  const featureKey = useRef<HTMLInputElement>(null);
  const [stopError, setStopError] = useState<string | null>(null);

  // The panel opens below the metrics, a long way from the button that opened it. The form
  // that adds a feature is the first thing in it, so one scroll serves both ways in.
  useEffect(() => {
    heading.current?.scrollIntoView({ block: "start" });
    (start === "feature" ? featureKey : heading).current?.focus({ preventScroll: true });
  }, [start, asked]);

  async function stopTracking() {
    const sure = window.confirm(
      `Stop tracking ${project.name}? Its features, its logged misses and its events are removed from this app. Nothing on GitHub changes.`,
    );
    if (!sure) return;
    const done = await removeProject(project.id);
    if (done.ok) return onProject(null);
    setStopError(done.error);
  }

  return (
    <section data-testid="setup-panel" aria-labelledby="setup-heading" className="rounded-lg border bg-card">
      <header className="flex items-start justify-between gap-6 border-b px-4 py-3">
        <div>
          <h2
            id="setup-heading"
            ref={heading}
            tabIndex={-1}
            className="scroll-mt-4 text-base font-semibold outline-none"
          >
            Set up {project.name}
          </h2>
          <p className="max-w-prose text-sm text-muted-foreground">
            Its features, the two files that make its Claude Code report here, and the project&rsquo;s own files.
          </p>
        </div>
        <Button variant="ghost" size="icon-sm" aria-label="Close setup" onClick={onClose}>
          <X aria-hidden />
        </Button>
      </header>

      <div className="flex flex-col gap-3 px-4 py-4">
        <div>
          <h3 className="text-sm font-semibold">Add a feature</h3>
          <p className="max-w-prose text-sm text-muted-foreground">
            A feature ties a spec, its tests, a branch and a pull request to one card on the board.
          </p>
        </div>
        <FeatureForm key={project.id} projectId={project.id} keyRef={featureKey} onAdded={onFeature} />
      </div>

      <div className="border-t px-4 pt-4">
        <h3 className="text-sm font-semibold">Report from the repository</h3>
        <p className="max-w-prose text-sm text-muted-foreground">
          Two files in the tracked repository make its Claude Code report here after each edit and each command.
        </p>
      </div>
      <ol className="flex flex-col gap-5 px-4 py-4 text-sm">
        <li className={STEP}>
          <p>
            <span className="font-medium">1. Save the reporter</span> in the repository as{" "}
            <code className={code}>{REPORTER_PATH}</code>. It needs Node 18 or later, and Git to name the branch.
          </p>
          <Paste
            text={REPORTER_SCRIPT}
            textId="reporter-script"
            copyId="reporter-copy"
            what="the reporter script"
            tall
          />
        </li>
        <li className={STEP}>
          <p>
            <span className="font-medium">2. Add the hook</span> to the repository&rsquo;s{" "}
            <code className={code}>{SETTINGS_PATH}</code>. If the file already has hooks, add this entry to its{" "}
            <code className={code}>PostToolUse</code> list.
          </p>
          <Paste
            text={hooksSnippet(origin, project.key)}
            textId="hooks-snippet"
            copyId="hooks-copy"
            what="the hooks snippet"
          />
          <p className="max-w-prose text-muted-foreground">
            The snippet posts to <code className={code}>{origin}</code>, the address this page is open at, as the
            project <code className={code}>{project.key}</code>. Claude Code has to reach that address from where it
            runs.
          </p>
        </li>
      </ol>

      <div className="flex flex-col gap-1 border-t px-4 py-3 text-sm text-muted-foreground">
        <p className="max-w-prose">
          The reporter sends the tool&rsquo;s name, the file&rsquo;s path inside the repository, the branch and the
          time, and stage 5 when a command runs tests. It sends no file contents, no command and no prompt. It never
          fails a tool call, and gives up after 2 seconds.
        </p>
        <p data-testid="hooks-docs-date">
          The hook format was read from{" "}
          <a
            href={HOOKS_DOCS}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-0.5 rounded-sm underline underline-offset-2 outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
          >
            Claude Code&rsquo;s hooks reference
            <ArrowUpRight aria-hidden className="size-3.5" />
          </a>{" "}
          on {HOOKS_DOCS_DATE}.
        </p>
      </div>

      <div className="flex flex-col gap-3 border-t px-4 py-4">
        <div>
          <h3 className="text-sm font-semibold">The project&rsquo;s files</h3>
          <p className="text-sm text-muted-foreground">
            Tracked with the key <code className={code}>{project.key}</code>, which does not change, because the hooks
            send it.
          </p>
        </div>
        <ProjectFiles key={project.id} project={project} onChanged={onChanged} />
      </div>

      <div className="flex flex-col gap-3 border-t px-4 py-4">
        <h3 className="text-sm font-semibold">Track another project</h3>
        <ProjectForm onAdded={(added) => onProject(added.key)} />
      </div>

      <div className="flex items-center justify-end gap-3 border-t px-4 py-2">
        {stopError && (
          <span role="alert" className="text-sm text-destructive">
            {stopError}
          </span>
        )}
        <Button variant="ghost" size="sm" className="text-destructive" onClick={stopTracking}>
          Stop tracking {project.name}
        </Button>
      </div>
    </section>
  );
}
