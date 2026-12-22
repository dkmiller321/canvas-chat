import { Fragment } from "react";

/**
 * A stage's sentence. The names it puts between backticks (a file, a branch, a commit)
 * are set as code. The backticks stay in the text, unseen, so the sentence reads the
 * same to a script as the API gives it.
 */
export function Sentence({ text }: { text: string }) {
  const parts = text.split("`");
  // An odd number of backticks pairs up with nothing: the sentence is shown as it is.
  if (parts.length % 2 === 0) return text;
  return parts.map((part, i) =>
    i % 2 === 0 ? (
      <Fragment key={i}>{part}</Fragment>
    ) : (
      <code key={i} className="rounded-sm bg-muted px-1 py-px font-mono text-[0.92em]">
        <span hidden>`</span>
        {part}
        <span hidden>`</span>
      </code>
    ),
  );
}
