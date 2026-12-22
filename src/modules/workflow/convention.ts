import { z } from "zod";
import { DEFAULT_CI_WORKFLOW, DEFAULT_INSTRUCTION_FILE, KEY_PATTERN, KEY_RULE } from "./defaults";

/** What the API takes for a project, a feature and a miss (docs/E2E_TESTS.md §9.2). */

export const PATH_MAX = 300;
export const PATHS_MAX = 5;

/**
 * Why a string is not a path inside a repository, or null when it is one: relative,
 * forward slashes, no `..` or empty part, no drive letter, at most 300 characters.
 */
export function pathProblem(path: string): string | null {
  if (path.length === 0 || path.length > PATH_MAX) return `A path is 1 to ${PATH_MAX} characters.`;
  if (path.includes("\\")) return "A path uses forward slashes.";
  if (/^[A-Za-z]:/.test(path)) return "A path is inside the repository, with no drive letter.";
  if (path.startsWith("/")) return "A path is relative to the repository, with no slash in front.";
  if (path.split("/").some((part) => part === "" || part === "..")) return "A path has no empty part and no `..`.";
  // Postgres cannot store this character in text.
  if (path.includes("\0")) return "A path holds no null character.";
  return null;
}

const text = (rule: string, max: number) =>
  z
    .string({ error: rule })
    .trim()
    .min(1, rule)
    .max(max, rule)
    .refine((value) => !value.includes("\0"), rule);

const repoPath = z.string({ error: "A path is text." }).superRefine((value, ctx) => {
  const problem = pathProblem(value);
  if (problem) ctx.addIssue({ code: "custom", message: problem });
});

const key = z.string({ error: KEY_RULE }).regex(KEY_PATTERN, KEY_RULE);

const REPO_RULE = "The repository is written owner/name, as on GitHub.";
const repo = z
  .string({ error: REPO_RULE })
  .trim()
  // A name of dots alone is no repository, and in an address it would point somewhere else.
  .regex(/^[A-Za-z0-9][A-Za-z0-9-]{0,38}\/(?!\.{1,2}$)[A-Za-z0-9._-]{1,100}$/, REPO_RULE);

const name = text("The name is 1 to 100 characters.", 100);

/** The body of POST /api/workflow/projects. Left out, the key is made from the repository's name. */
export const projectRequest = z.object(
  {
    name,
    repo,
    key: key.optional(),
    instructionFile: repoPath.default(DEFAULT_INSTRUCTION_FILE),
    ciWorkflow: repoPath.default(DEFAULT_CI_WORKFLOW),
    upkeepWorkflow: repoPath.nullable().default(null),
    lessonsFile: repoPath.nullable().default(null),
  },
  { error: "Send the project as a JSON object." },
);

/** The body of PATCH /api/workflow/projects/:id. A project's key does not change: its hooks send it. */
export const projectChange = z.strictObject(
  {
    name: name.optional(),
    repo: repo.optional(),
    instructionFile: repoPath.optional(),
    ciWorkflow: repoPath.optional(),
    upkeepWorkflow: repoPath.nullable().optional(),
    lessonsFile: repoPath.nullable().optional(),
  },
  { error: "Send the name, the repository or the project's files as a JSON object. The key cannot be changed." },
);

const PATHS_RULE = `Give one to ${PATHS_MAX} paths.`;
const paths = z.array(repoPath, { error: PATHS_RULE }).min(1, PATHS_RULE).max(PATHS_MAX, PATHS_RULE);
const title = text("The title is 1 to 200 characters.", 200);
const marker = text("The marker is 1 to 200 characters.", 200).nullable();
const BRANCH_RULE = "The branch is a Git branch name of 1 to 255 characters.";
const branch = z
  .string({ error: BRANCH_RULE })
  .max(255, BRANCH_RULE)
  .regex(/^[^\s~^:?*[\\\0]+$/, BRANCH_RULE)
  // Git allows none of these in a name either, and in an address they would point somewhere else:
  // two dots in a row, an empty part, a part that starts with a dot, and a name that ends with one.
  .refine(
    (name) => !name.endsWith(".") && name.split("/").every((part) => part !== "" && !/^\.|\.\./.test(part)),
    BRANCH_RULE,
  );

const featureParts = {
  title: title.optional(),
  specPath: repoPath.optional(),
  specMarker: marker.optional(),
  testPaths: paths.optional(),
  codePaths: paths.optional(),
  branch: branch.optional(),
};

/** The body of POST /api/workflow/projects/:id/features. Only the key is needed. */
export const featureRequest = z.object({ key, ...featureParts }, { error: "Send the feature as a JSON object." });

/** The body of PATCH /api/workflow/features/:id: any field but the key. */
export const featureChange = z.strictObject(featureParts, {
  error: "Send the feature's fields as a JSON object. The key cannot be changed.",
});

const STAGE_RULE = "The stage is a number from 1 to 8.";
export const stageNumber = z.literal([1, 2, 3, 4, 5, 6, 7, 8], { error: STAGE_RULE });

const PR_RULE = "The pull request is its number on GitHub, a whole number above 0, or null.";
const prNumber = z.number({ error: PR_RULE }).int(PR_RULE).positive(PR_RULE).max(2_147_483_647, PR_RULE).nullable();

/** The body of POST /api/workflow/features/:id/misses. The pull request may come later. */
export const missRequest = z.object(
  {
    what: text("Say what was missed, in 1 to 500 characters.", 500),
    stage: stageNumber,
    fix: z.enum(["test", "rule"], { error: "The fix is a test or a rule." }),
    pr: prNumber.default(null),
  },
  { error: "Send the miss as a JSON object." },
);

/** The body of PATCH /api/workflow/misses/:id. */
export const missChange = z.object({ pr: prNumber }, { error: "Send the pull request's number, or null." });

export const rowId = z.string().uuid();

/** The first thing wrong with a body, as one sentence. */
export const problemOf = (error: z.ZodError) => error.issues[0]?.message ?? "The request was not understood.";
