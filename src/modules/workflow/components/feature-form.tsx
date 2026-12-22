"use client";

import { useState, type FormEvent, type Ref } from "react";
import { Button } from "@/components/ui/button";
import { featureDefaults } from "../defaults";
import { Field, FormError, LinesInput, TextInput } from "./fields";
import { addFeature, type NewFeature } from "./writes";

/** The fields the owner has typed in. One that was never touched follows the key. */
type Own = Partial<Record<"title" | "specPath" | "specMarker" | "tests" | "code" | "branch", string>>;

const linesOf = (text: string) =>
  text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line !== "");

/**
 * The form that adds a feature (W20). The key names the spec, the tests, the
 * implementation and the branch until each is set, as on the server: an untouched field
 * shows what the key gives it, and only the fields the owner set are sent. After a
 * feature is added the form is empty again, for the next one.
 */
export function FeatureForm({
  projectId,
  onAdded,
  keyRef,
}: {
  projectId: string;
  /** Reads the board again, and ends when it is read. */
  onAdded: () => Promise<void>;
  /** The key's field, so the panel can put the cursor in it. */
  keyRef?: Ref<HTMLInputElement>;
}) {
  const [key, setKey] = useState("");
  const [own, setOwn] = useState<Own>({});
  const [error, setError] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [added, setAdded] = useState<string | null>(null);

  const given = key === "" ? null : featureDefaults(key);
  const fromKey: Required<Own> = {
    title: given?.title ?? "",
    specPath: given?.specPath ?? "",
    specMarker: "",
    tests: given?.testPaths.join("\n") ?? "",
    code: given?.codePaths.join("\n") ?? "",
    branch: given?.branch ?? "",
  };
  /** What a field shows, and what typing in it does. An emptied field goes back to the key's value when sent. */
  const field = (name: keyof Own) => ({
    value: own[name] ?? fromKey[name],
    placeholder: fromKey[name],
    onChange: (event: { target: { value: string } }) => setOwn((now) => ({ ...now, [name]: event.target.value })),
  });

  async function submit(event: FormEvent) {
    event.preventDefault();
    const set = (name: keyof Own) => {
      const value = own[name]?.trim();
      return value === undefined || value === "" ? undefined : value;
    };
    const tests = set("tests");
    const code = set("code");
    const feature: NewFeature = {
      key,
      title: set("title"),
      specPath: set("specPath"),
      specMarker: set("specMarker"),
      testPaths: tests === undefined ? undefined : linesOf(tests),
      codePaths: code === undefined ? undefined : linesOf(code),
      branch: set("branch"),
    };
    setSending(true);
    setAdded(null);
    const done = await addFeature(projectId, feature);
    if (done.ok) {
      setError(null);
      setKey("");
      setOwn({});
      // The form says the card is on the board once the board has been read again.
      await onAdded();
      setAdded(done.value.title);
    } else {
      setError(done.error);
    }
    setSending(false);
  }

  return (
    <form onSubmit={submit} noValidate aria-label="Add a feature" className="flex flex-col gap-3">
      <div className="grid gap-x-4 gap-y-3 md:grid-cols-2 xl:grid-cols-3">
        <Field
          label="Key"
          hint="Lower-case letters, digits, dots and hyphens. It names everything below until you set it."
        >
          <TextInput
            mono
            ref={keyRef}
            data-testid="feature-key"
            value={key}
            onChange={(event) => setKey(event.target.value)}
            placeholder="csv-export"
          />
        </Field>
        <Field label="Title">
          <TextInput data-testid="feature-title" {...field("title")} />
        </Field>
        <Field label="Branch">
          <TextInput mono data-testid="feature-branch" {...field("branch")} />
        </Field>
        <Field label="Spec file">
          <TextInput mono data-testid="feature-spec" {...field("specPath")} />
        </Field>
        <Field
          label="Marker in the spec file"
          hint="The start of a line, such as a heading, when one file holds several specs. Leave empty when the file is the spec."
          className="xl:col-span-2"
        >
          <TextInput mono data-testid="feature-marker" {...field("specMarker")} placeholder="## Addendum F" />
        </Field>
        <Field label="Tests" hint="Files or folders, one to a line.">
          <LinesInput data-testid="feature-tests" {...field("tests")} />
        </Field>
        <Field label="Implementation" hint="Files or folders, one to a line.">
          <LinesInput data-testid="feature-code" {...field("code")} />
        </Field>
      </div>
      {error && <FormError testId="feature-error">{error}</FormError>}
      <div className="flex items-center gap-3">
        <Button type="submit" size="sm" data-testid="feature-submit" disabled={sending}>
          Add the feature
        </Button>
        <span role="status" className="text-sm text-muted-foreground">
          {added && `${added} is on the board.`}
        </span>
      </div>
    </form>
  );
}
