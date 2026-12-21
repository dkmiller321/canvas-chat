import { z } from "zod";
import { failure, type Check, type Commit, type GitHub, type Pull } from "./client";

/**
 * GitHub's REST API, read only (PRD Addendum F, W10). Every request is a GET with the
 * token as a bearer token; the token is never put in a URL, an error or a log line. The
 * endpoints and their fields are the documented ones, read on Dec 21, 2026; a field the
 * client does not know is ignored.
 */

/** The only call the client ever makes: a GET. */
export type FetchLike = (
  url: string,
  init: { method: "GET"; headers: Record<string, string>; signal: AbortSignal },
) => Promise<Response>;

export const API = "https://api.github.com";
/** The version GitHub's docs name in their examples, as read on Dec 21, 2026. */
export const API_VERSION = "2026-03-10";
/** A call with no answer in this long fails the read as `unreachable`. */
export const TIMEOUT_MS = 10_000;
const PAGE = 100;
/** The most pages one list is followed for: 1,000 check runs or reviews, or a file's 1,000 commits when GitHub names no last page. */
const MAX_PAGES = 10;
type Query = Record<string, string | number>;

const commit = z.object({
  sha: z.string().min(1),
  commit: z.object({
    message: z.string(),
    committer: z.object({ date: z.string().optional() }).nullish(),
    author: z.object({ date: z.string().optional() }).nullish(),
  }),
});
const repository = z.object({ default_branch: z.string().min(1) });
const comparison = z.object({
  status: z.enum(["ahead", "behind", "identical", "diverged"]),
  ahead_by: z.number(),
  commits: z.array(commit).default([]),
});
const pull = z.object({
  number: z.number(),
  state: z.string(),
  merged_at: z.string().nullish(),
  head: z.object({ sha: z.string().min(1) }),
});
/** A moment GitHub wrote. One that cannot be read as a date would make an age that is no number. */
const moment = z.string().refine((value) => !Number.isNaN(Date.parse(value)));
const checkRuns = z.object({
  check_runs: z.array(z.object({ name: z.string(), status: z.string(), conclusion: z.string().nullable() })),
});
const reviews = z.array(z.object({ user: z.object({ login: z.string() }).nullable(), state: z.string() }));
const workflowRuns = z.object({
  workflow_runs: z.array(
    z.object({
      id: z.number(),
      name: z.string().nullish(),
      status: z.string().nullable(),
      conclusion: z.string().nullable(),
      run_started_at: moment.nullish(),
      created_at: moment,
    }),
  ),
});

/** Each part of a path or a ref, made safe for a URL. Slashes stay. */
const encoded = (path: string) => path.split("/").map(encodeURIComponent).join("/");

/** The number of the last page, from a `Link` header that names one. */
export function lastPage(link: string | null): number | null {
  const match = link?.split(",").find((part) => /rel="last"/.test(part));
  const page = match?.match(/[?&]page=(\d+)/)?.[1];
  return page ? Number(page) : null;
}

/** True when a `Link` header names a page after this one. */
const hasNext = (link: string | null) => /rel="next"/.test(link ?? "");

/** True when GitHub refused a call because a rate limit is used up, the primary one or a secondary one. */
const limited = (res: Response) =>
  (res.status === 403 || res.status === 429) &&
  (res.headers.get("x-ratelimit-remaining") === "0" || res.headers.has("retry-after"));

export function restGitHub(options: { token: string; repo: string; fetch?: FetchLike; timeoutMs?: number }): GitHub {
  const { token, repo } = options;
  const call: FetchLike = options.fetch ?? ((url, init) => fetch(url, init));
  const timeoutMs = options.timeoutMs ?? TIMEOUT_MS;
  const owner = repo.slice(0, repo.indexOf("/"));
  const page = (name: string) => `https://github.com/${repo}/${name}`;

  /** One GET. A rejected token, a used-up rate limit and no answer stop the read here. */
  async function get(path: string, query: Query = {}, raw = false): Promise<Response> {
    const url = new URL(`${API}/repos/${repo}${path}`);
    for (const [name, value] of Object.entries(query)) url.searchParams.set(name, String(value));
    let res: Response;
    try {
      res = await call(url.toString(), {
        method: "GET",
        headers: {
          accept: raw ? "application/vnd.github.raw+json" : "application/vnd.github+json",
          authorization: `Bearer ${token}`,
          "x-github-api-version": API_VERSION,
          "user-agent": "canvas-chat-workflow",
        },
        signal: AbortSignal.timeout(timeoutMs),
      });
    } catch {
      // A network error, or no answer in time. What was thrown is dropped: it can describe the request.
      throw failure.unreachable();
    }
    if (res.status === 401) throw failure.tokenRejected();
    if (limited(res)) throw failure.rateLimited();
    return res;
  }

  const unexpected = (res: Response) => failure.unexpected(`status ${res.status}`);

  async function textOf(res: Response): Promise<string> {
    try {
      return await res.text();
    } catch {
      // The answer started and did not finish in time.
      throw failure.unreachable();
    }
  }

  /** A 200 answer's JSON body, read as `shape`. Anything else GitHub sent is not quoted. */
  async function read<S extends z.ZodType>(res: Response, shape: S): Promise<z.output<S>> {
    if (res.status !== 200) throw unexpected(res);
    const text = await textOf(res);
    let body: unknown;
    try {
      body = JSON.parse(text);
    } catch {
      throw failure.unexpected("a body that is not JSON");
    }
    const parsed = shape.safeParse(body);
    if (!parsed.success) throw failure.unexpected("a body without the documented fields");
    return parsed.data;
  }

  /**
   * Every entry of a list that GitHub sends a page at a time, in GitHub's order. `first` is
   * the answer to the first page. The address of each further page is built here, from its
   * number. A list longer than MAX_PAGES pages fails the read: nothing is decided on a part of it.
   */
  async function following<S extends z.ZodType, T>(
    first: Response,
    path: string,
    query: Query,
    shape: S,
    entries: (body: z.output<S>) => T[],
    known?: T[],
  ): Promise<T[]> {
    const all = known ?? entries(await read(first, shape));
    let res = first;
    for (let next = 2; hasNext(res.headers.get("link")); next++) {
      if (next > MAX_PAGES) throw failure.unexpected(`a list of more than ${MAX_PAGES} pages`);
      res = await get(path, { ...query, page: next });
      all.push(...entries(await read(res, shape)));
    }
    return all;
  }

  const commitOf = (c: z.output<typeof commit>): Commit => ({
    sha: c.sha,
    subject: c.commit.message.split("\n")[0] ?? "",
    date: c.commit.committer?.date ?? c.commit.author?.date ?? "",
  });

  const pullOf = (p: z.output<typeof pull>): Pull => ({
    number: p.number,
    state: p.merged_at ? "merged" : p.state === "open" ? "open" : "closed",
    headSha: p.head.sha,
    // The page's address is built here, so nothing GitHub sends is ever used as a link.
    url: page(`pull/${p.number}`),
  });

  return {
    async repo() {
      const res = await get("");
      if (res.status === 404) throw failure.notFound(repo);
      return { defaultBranch: (await read(res, repository)).default_branch };
    },

    async file(path, ref, withText) {
      const res = await get(`/contents/${encoded(path)}`, { ref }, withText);
      if (res.status === 404) return null;
      if (res.status !== 200) throw unexpected(res);
      const text = await textOf(res);
      if (withText) return { text };
      // Without the raw media type a folder answers with a list, and a folder is not a file.
      return text.trimStart().startsWith("[") ? null : { text: null };
    },

    async firstCommit(path, ref) {
      const query = { sha: ref, path, per_page: PAGE };
      const first = await get("/commits", query);
      // No such ref, or a repository with no commit yet.
      if (first.status === 404 || first.status === 409) return null;
      let commits = await read(first, z.array(commit));
      // Newest first: the first commit is the last entry of the last page.
      const link = first.headers.get("link");
      const last = lastPage(link);
      if (last !== null && last > 1) {
        commits = await read(await get("/commits", { ...query, page: last }), z.array(commit));
      } else if (hasNext(link)) {
        // GitHub named a next page and no last one: the pages are followed to the end.
        commits = (await following(first, "/commits", query, z.array(commit), (body) => body, commits)).slice(-1);
      }
      const oldest = commits.at(-1);
      return oldest ? commitOf(oldest) : null;
    },

    async compare(base, head) {
      const res = await get(`/compare/${encoded(base)}...${encoded(head)}`, { per_page: PAGE });
      if (res.status === 404) return null;
      const body = await read(res, comparison);
      // Oldest first, a page at a time. The newest commit is the last one of the last page.
      let commits = body.commits;
      if (commits.length < body.ahead_by) {
        const address = `/compare/${encoded(base)}...${encoded(head)}`;
        const last = await get(address, { per_page: PAGE, page: Math.ceil(body.ahead_by / PAGE) });
        commits = (await read(last, comparison)).commits;
      }
      const newest = commits.at(-1);
      return { status: body.status, aheadBy: body.ahead_by, latest: newest ? commitOf(newest) : null };
    },

    async pullOf(branch) {
      const res = await get("/pulls", { head: `${owner}:${branch}`, state: "all", per_page: 30 });
      const pulls = (await read(res, z.array(pull))).map(pullOf);
      return pulls.find((p) => p.state === "open") ?? pulls[0] ?? null;
    },

    async pull(number) {
      const res = await get(`/pulls/${number}`);
      if (res.status === 404) return null;
      return pullOf(await read(res, pull));
    },

    async checks(sha) {
      const address = `/commits/${encodeURIComponent(sha)}/check-runs`;
      const query = { per_page: PAGE };
      const res = await get(address, query);
      // GitHub answers a fine-grained personal access token here only for a public repository.
      if (res.status === 403) return "refused";
      // No such commit.
      if (res.status === 404 || res.status === 422) return [];
      // Every page: a check that failed on a later one must not be missed.
      return following(res, address, query, checkRuns, (body) => body.check_runs);
    },

    async reviews(number) {
      const address = `/pulls/${number}/reviews`;
      const query = { per_page: PAGE };
      const res = await get(address, query);
      if (res.status === 404) return [];
      // Oldest first, so the reviews that decide are on the last page: every page is read.
      const all = await following(res, address, query, reviews, (body) => body);
      return all.map((r) => ({ reviewer: r.user?.login ?? "ghost", state: r.state }));
    },

    async scheduledRuns(workflowFile) {
      const file = workflowFile.slice(workflowFile.lastIndexOf("/") + 1);
      const res = await get(`/actions/workflows/${encodeURIComponent(file)}/runs`, { event: "schedule", per_page: 5 });
      if (res.status === 404) return null;
      return (await read(res, workflowRuns)).workflow_runs.map((run) => ({
        status: run.status ?? "",
        conclusion: run.conclusion,
        startedAt: run.run_started_at ?? run.created_at,
        url: page(`actions/runs/${run.id}`),
      }));
    },

    async runsOf(sha) {
      const query = { head_sha: sha, per_page: PAGE };
      const res = await get("/actions/runs", query);
      if (res.status === 404) return [];
      const all = await following(res, "/actions/runs", query, workflowRuns, (body) => body.workflow_runs);
      return all.map((run): Check => ({
        name: run.name ?? "workflow run",
        status: run.status ?? "",
        conclusion: run.conclusion,
      }));
    },
  };
}
