import type { GitHubSource } from "./client";
import { mockSource } from "./mock";
import { restGitHub, type FetchLike } from "./rest";

/**
 * Where the tracker gets its GitHub from. With MOCK_LLM=1 it is the scripted fake, whatever
 * GITHUB_TOKEN holds, and nothing is fetched. Otherwise it is the REST client, and without
 * a token there is no client to call (PRD Addendum F, W9).
 */
export function sourceFor(settings: { mockLlm: boolean; githubToken: string }, fetchLike?: FetchLike): GitHubSource {
  if (settings.mockLlm) return mockSource;
  const token = settings.githubToken;
  return {
    hasToken: () => token !== "",
    client: (repo) => restGitHub({ token, repo, fetch: fetchLike }),
  };
}
