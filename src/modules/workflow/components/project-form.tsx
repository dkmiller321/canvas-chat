"use client";

import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import type { ProjectSettings } from "../types";
import { Field, FormError, TextInput } from "./fields";
import { addProject } from "./writes";

/**
 * The form that tracks a project (W20): a name and a GitHub repository. Its key is made
 * from the repository's name unless one is given, which two repositories of one name
 * need. Its four files start at the convention's defaults and can be changed under Setup.
 */
export function ProjectForm({ onAdded }: { onAdded: (project: ProjectSettings) => void }) {
  const [name, setName] = useState("");
  const [repo, setRepo] = useState("");
  const [key, setKey] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [sending, setSending] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setSending(true);
    const done = await addProject({ name, repo, key: key.trim() === "" ? undefined : key.trim() });
    setSending(false);
    if (!done.ok) return setError(done.error);
    setError(null);
    onAdded(done.value);
  }

  return (
    <form onSubmit={submit} noValidate className="flex max-w-xl flex-col gap-3">
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Name">
          <TextInput
            data-testid="project-name"
            value={name}
            onChange={(event) => setName(event.target.value)}
            placeholder="Canvas Chat"
          />
        </Field>
        <Field label="GitHub repository" hint="As owner/name.">
          <TextInput
            mono
            data-testid="project-repo"
            value={repo}
            onChange={(event) => setRepo(event.target.value)}
            placeholder="owner/name"
          />
        </Field>
        <Field label="Key" hint="The name its hooks report under. Left empty, it is the repository's name.">
          <TextInput mono value={key} onChange={(event) => setKey(event.target.value)} />
        </Field>
      </div>
      {error && <FormError testId="project-error">{error}</FormError>}
      <div>
        <Button type="submit" size="sm" data-testid="project-submit" disabled={sending}>
          Track this project
        </Button>
      </div>
    </form>
  );
}
