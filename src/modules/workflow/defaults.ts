/**
 * The convention's "one key" (PRD Addendum F): a feature's key names its spec, its
 * tests, its implementation and its branch until each is set. The feature form fills
 * itself in with the same function, so this file imports nothing.
 */
export function featureDefaults(key: string) {
  return {
    title: key,
    specPath: `specs/${key}.md`,
    specMarker: null as string | null,
    testPaths: [`tests/${key}`],
    codePaths: [`src/${key}`],
    branch: key,
  };
}

export const DEFAULT_INSTRUCTION_FILE = "CLAUDE.md";
export const DEFAULT_CI_WORKFLOW = ".github/workflows/ci.yml";

/** A key: lower-case letters, digits, dots and hyphens, starting with a letter or a digit, at most 64 characters. */
export const KEY_PATTERN = /^[a-z0-9][a-z0-9.-]{0,63}$/;
export const KEY_RULE =
  "A key is lower-case letters, digits, dots and hyphens, starts with a letter or a digit, and is at most 64 characters.";

/** A project's key when none is given: made from the repository's name. */
export function keyFromRepo(repo: string): string {
  const name = repo.slice(repo.indexOf("/") + 1).toLowerCase();
  const key = name
    .replace(/[^a-z0-9.-]+/g, "-")
    .replace(/^[^a-z0-9]+/, "")
    .slice(0, 64);
  return key === "" ? "project" : key;
}
