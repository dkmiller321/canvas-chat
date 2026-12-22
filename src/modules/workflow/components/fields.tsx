import { cloneElement, useId, type ComponentProps, type ReactElement, type ReactNode } from "react";
import { cn } from "@/lib/utils";

/** The form pieces the Workflow page shares: a labelled field, its inputs, and a form's one inline error. */

const BOX =
  "w-full rounded-md border border-input bg-background px-2.5 text-sm outline-none placeholder:text-muted-foreground/70 focus-visible:ring-2 focus-visible:ring-ring";

/**
 * A label above its one field, with an optional line that says what the field is for.
 * The line describes the field and is not part of its name: a screen reader says "Key",
 * and then the hint.
 */
export function Field({
  label,
  hint,
  className,
  children,
}: {
  label: string;
  hint?: ReactNode;
  className?: string;
  children: ReactElement<{ "aria-describedby"?: string }>;
}) {
  const hintId = useId();
  return (
    <div className={cn("flex min-w-0 flex-col gap-1 text-sm", className)}>
      <label className="flex flex-col gap-1">
        <span className="font-medium">{label}</span>
        {hint ? cloneElement(children, { "aria-describedby": hintId }) : children}
      </label>
      {hint && (
        <span id={hintId} className="text-xs text-muted-foreground">
          {hint}
        </span>
      )}
    </div>
  );
}

/** Names of files and branches are typed as they are: no correction, no capitals. */
const asTyped = { autoComplete: "off", autoCapitalize: "off", autoCorrect: "off", spellCheck: false } as const;

export function TextInput({ className, mono, ...props }: ComponentProps<"input"> & { mono?: boolean }) {
  return (
    <input
      type="text"
      {...(mono ? asTyped : {})}
      {...props}
      className={cn(BOX, "h-8", mono && "font-mono text-[13px]", className)}
    />
  );
}

/** Paths, one to a line. */
export function LinesInput({ className, ...props }: ComponentProps<"textarea">) {
  return (
    <textarea
      rows={2}
      {...asTyped}
      {...props}
      className={cn(BOX, "resize-y py-1.5 font-mono text-[13px]", className)}
    />
  );
}

export const selectClass = cn(BOX, "h-8 pr-1");

/** A form's one error, in the server's own sentence. It is announced when it appears. */
export function FormError({ testId, children }: { testId: string; children: ReactNode }) {
  return (
    <p data-testid={testId} role="alert" className="text-sm text-destructive">
      {children}
    </p>
  );
}
