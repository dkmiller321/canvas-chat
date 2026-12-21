import { describe, expect, it, vi } from "vitest";
import { GitHubError } from "./client";
import { API_VERSION, TIMEOUT_MS, lastPage, restGitHub, type FetchLike } from "./rest";

const TOKEN = "github_pat_SECRET0123456789";
const REPO = "octo/tracker";

type Sent = { url: URL; init: Parameters<FetchLike>[1] };

/** A client whose fetch is answered by `answer`, with every request it sent. */
function client(answer: (url: URL) => Response | Promise<Response>, timeoutMs?: number) {
  const sent: Sent[] = [];
  const fetch: FetchLike = async (url, init) => {
    sent.push({ url: new URL(url), init });
    return answer(new URL(url));
  };
  return { github: restGitHub({ token: TOKEN, repo: REPO, fetch, timeoutMs }), sent };
}

const json = (body: unknown, status = 200, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", ...headers } });

const commit = (sha: string, message = `commit ${sha}`, date = "2026-11-01T10:00:00Z") => ({
  sha,
  node_id: "ignored",
  commit: { message, committer: { name: "A", date }, author: { name: "A", date }, tree: { sha: "t" } },
  parents: [],
});

const pull = (number: number, over: Record<string, unknown> = {}) => ({
  number,
  state: "open",
  merged_at: null,
  html_url: "javascript:alert(1)",
  head: { sha: `head${number}`, ref: "b" },
  title: "ignored",
  ...over,
});

async function failureOf(run: Promise<unknown>): Promise<GitHubError> {
  const error = await run.then(
    () => null,
    (thrown: unknown) => thrown,
  );
  expect(error).toBeInstanceOf(GitHubError);
  return error as GitHubError;
}

describe("the requests it sends (W10)", () => {
  it("sends GET requests and nothing else, each with the token as a bearer token", async () => {
    const { github, sent } = client((url) => {
      if (url.pathname.endsWith("/check-runs")) return json({ total_count: 0, check_runs: [] });
      if (url.pathname.includes("/actions/")) return json({ total_count: 0, workflow_runs: [] });
      if (url.pathname.includes("/compare/")) return json({ status: "identical", ahead_by: 0, commits: [] });
      if (url.pathname.endsWith("/pulls/7")) return json(pull(7));
      if (url.pathname === `/repos/${REPO}`) return json({ default_branch: "main" });
      if (url.pathname.includes("/contents/")) return json({ type: "file", content: "" });
      return json([]);
    });
    await github.repo();
    await github.file("CLAUDE.md", "main", false);
    await github.firstCommit("src", "main");
    await github.compare("main", "feature");
    await github.pullOf("feature");
    await github.pull(7);
    await github.checks("abc123");
    await github.reviews(7);
    await github.scheduledRuns(".github/workflows/upkeep.yml");
    await github.runsOf("abc123");

    expect(sent).toHaveLength(10);
    for (const { url, init } of sent) {
      expect(init.method).toBe("GET");
      expect(Object.keys(init)).toEqual(["method", "headers", "signal"]);
      expect(init.headers.authorization).toBe(`Bearer ${TOKEN}`);
      expect(init.headers["x-github-api-version"]).toBe(API_VERSION);
      expect(url.origin).toBe("https://api.github.com");
      expect(url.pathname.startsWith(`/repos/${REPO}`)).toBe(true);
      // The token travels in a header only.
      expect(url.toString()).not.toContain(TOKEN);
    }
  });
});

describe("what it reads", () => {
  it("reads the default branch, and ignores a field it does not know", async () => {
    const { github, sent } = client(() => json({ default_branch: "trunk", private: false, something_new: { a: 1 } }));
    expect(await github.repo()).toEqual({ defaultBranch: "trunk" });
    expect(sent[0]?.url.pathname).toBe(`/repos/${REPO}`);
  });

  it("tells a file from a folder and from nothing, and asks for the text only when told to", async () => {
    const { github, sent } = client((url) => {
      if (url.pathname.endsWith("/contents/missing.md")) return json({ message: "Not Found" }, 404);
      if (url.pathname.endsWith("/contents/src")) return json([{ type: "file", name: "a.ts" }]);
      if (url.pathname.endsWith("/contents/docs/PRD.md")) return new Response("# PRD\n\n## Addendum F\n");
      return json({ type: "file", name: "CLAUDE.md", content: "IyBIaQ==" });
    });
    expect(await github.file("CLAUDE.md", "main", false)).toEqual({ text: null });
    expect(await github.file("missing.md", "main", false)).toBeNull();
    expect(await github.file("src", "main", false)).toBeNull();
    expect(await github.file("docs/PRD.md", "main", true)).toEqual({ text: "# PRD\n\n## Addendum F\n" });
    expect(sent[0]?.init.headers.accept).toBe("application/vnd.github+json");
    expect(sent[3]?.init.headers.accept).toBe("application/vnd.github.raw+json");
    expect(sent[0]?.url.searchParams.get("ref")).toBe("main");
  });

  it("keeps a path's slashes and escapes the rest", async () => {
    const { github, sent } = client(() => json({ type: "file" }));
    await github.file("src/app/(app)/a b#c.ts", "main", false);
    expect(sent[0]?.url.pathname).toBe(`/repos/${REPO}/contents/src/app/(app)/a%20b%23c.ts`);
  });

  it("finds the first commit of a path on one page", async () => {
    const { github, sent } = client(() =>
      json([commit("c3"), commit("c2"), commit("c1", "first\n\nbody", "2026-10-01T00:00:00Z")]),
    );
    expect(await github.firstCommit("tests/alpha", "abc")).toEqual({
      sha: "c1",
      subject: "first",
      date: "2026-10-01T00:00:00Z",
    });
    expect(sent).toHaveLength(1);
    expect(Object.fromEntries(sent[0]?.url.searchParams ?? [])).toEqual({
      sha: "abc",
      path: "tests/alpha",
      per_page: "100",
    });
  });

  it("follows the last page when a path has more commits than one page holds", async () => {
    const { github, sent } = client((url) => {
      if (url.searchParams.get("page") === "4") return json([commit("c2"), commit("c1")]);
      const link = `<https://api.github.com/repositories/1/commits?per_page=100&page=2>; rel="next", <https://api.github.com/repositories/1/commits?per_page=100&page=4>; rel="last"`;
      return json([commit("c400"), commit("c399")], 200, { link });
    });
    expect((await github.firstCommit("src", "main"))?.sha).toBe("c1");
    expect(sent).toHaveLength(2);
    // The page number is taken from the header; the address is the client's own.
    expect(sent[1]?.url.pathname).toBe(`/repos/${REPO}/commits`);
    expect(sent[1]?.url.searchParams.get("page")).toBe("4");
    expect(sent[1]?.url.searchParams.get("path")).toBe("src");
  });

  it("has no first commit for a path nothing touched, a ref that is gone, or an empty repository", async () => {
    expect(await client(() => json([])).github.firstCommit("x", "main")).toBeNull();
    expect(await client(() => json({ message: "Not Found" }, 404)).github.firstCommit("x", "gone")).toBeNull();
    expect(
      await client(() => json({ message: "Git Repository is empty." }, 409)).github.firstCommit("x", "main"),
    ).toBeNull();
  });

  it("reads the last page number from a Link header", () => {
    expect(lastPage(null)).toBeNull();
    expect(lastPage(`<https://x/y?page=2>; rel="next"`)).toBeNull();
    expect(lastPage(`<https://x/y?path=a&page=2>; rel="next", <https://x/y?path=a&page=17>; rel="last"`)).toBe(17);
  });

  it("compares two refs, with the newest commit when the answer holds them all", async () => {
    const { github, sent } = client(() =>
      json({
        status: "ahead",
        ahead_by: 2,
        behind_by: 0,
        total_commits: 2,
        commits: [commit("c1"), commit("c2", "stage 27: facts")],
        files: [],
      }),
    );
    expect(await github.compare("main", "feature/csv")).toEqual({
      status: "ahead",
      aheadBy: 2,
      latest: { sha: "c2", subject: "stage 27: facts", date: "2026-11-01T10:00:00Z" },
    });
    expect(sent[0]?.url.pathname).toBe(`/repos/${REPO}/compare/main...feature/csv`);
  });

  it("asks for the last page of a branch further ahead than one page holds, for its newest commit", async () => {
    const { github, sent } = client((url) =>
      url.searchParams.get("page") === "3"
        ? json({ status: "ahead", ahead_by: 250, commits: [commit("c249"), commit("c250", "the newest")] })
        : json({ status: "ahead", ahead_by: 250, commits: [commit("c1"), commit("c2")] }),
    );
    expect(await github.compare("main", "big")).toMatchObject({
      status: "ahead",
      aheadBy: 250,
      latest: { sha: "c250", subject: "the newest" },
    });
    expect(sent.map((s) => s.url.searchParams.get("page"))).toEqual([null, "3"]);
    expect(sent[1]?.url.pathname).toBe(`/repos/${REPO}/compare/main...big`);
  });

  it("has no comparison for a branch that is not on GitHub", async () => {
    expect(await client(() => json({ message: "Not Found" }, 404)).github.compare("main", "gone")).toBeNull();
  });

  it("finds the pull request of a branch: the open one, or else the newest", async () => {
    const { github, sent } = client(() =>
      json([pull(9, { state: "closed" }), pull(8), pull(7, { state: "closed", merged_at: "2026-11-02T00:00:00Z" })]),
    );
    expect(await github.pullOf("feature")).toEqual({
      number: 8,
      state: "open",
      headSha: "head8",
      url: `https://github.com/${REPO}/pull/8`,
    });
    expect(Object.fromEntries(sent[0]?.url.searchParams ?? [])).toEqual({
      head: "octo:feature",
      state: "all",
      per_page: "30",
    });

    const merged = client(() =>
      json([pull(7, { state: "closed", merged_at: "2026-11-02T00:00:00Z" }), pull(6, { state: "closed" })]),
    );
    expect(await merged.github.pullOf("feature")).toMatchObject({ number: 7, state: "merged" });
    expect(await client(() => json([])).github.pullOf("feature")).toBeNull();
  });

  it("never uses an address GitHub sends as a link", async () => {
    const found = await client(() => json(pull(7))).github.pull(7);
    expect(found?.url).toBe(`https://github.com/${REPO}/pull/7`);
    const runs = await client(() =>
      json({
        workflow_runs: [
          {
            id: 800,
            name: "Upkeep",
            status: "completed",
            conclusion: "success",
            created_at: "2026-12-19T00:00:00Z",
            html_url: "javascript:alert(1)",
          },
        ],
      }),
    ).github.scheduledRuns("upkeep.yml");
    expect(runs?.[0]?.url).toBe(`https://github.com/${REPO}/actions/runs/800`);
  });

  it("reads a pull request by number, and says when it is closed or not there", async () => {
    expect(await client(() => json(pull(6, { state: "closed" }))).github.pull(6)).toMatchObject({
      number: 6,
      state: "closed",
    });
    expect(await client(() => json({ message: "Not Found" }, 404)).github.pull(99)).toBeNull();
  });

  it("reads a commit's check runs", async () => {
    const { github, sent } = client(() =>
      json({
        total_count: 2,
        check_runs: [
          { id: 1, name: "test", status: "completed", conclusion: "failure", html_url: "x" },
          { id: 2, name: "lint", status: "in_progress", conclusion: null },
        ],
      }),
    );
    expect(await github.checks("abc123")).toEqual([
      { name: "test", status: "completed", conclusion: "failure" },
      { name: "lint", status: "in_progress", conclusion: null },
    ]);
    expect(sent[0]?.url.pathname).toBe(`/repos/${REPO}/commits/abc123/check-runs`);
    expect(await client(() => json({ message: "No commit found" }, 422)).github.checks("nope")).toEqual([]);
    expect(await client(() => json({ message: "Not Found" }, 404)).github.checks("nope")).toEqual([]);
  });

  it("reads every page of a commit's check runs, so a failure on a later page is not missed", async () => {
    const next = {
      link: `<https://api.github.com/repositories/1/commits/abc/check-runs?per_page=100&page=2>; rel="next"`,
    };
    const passed = Array.from({ length: 100 }, (_, i) => ({
      name: `job ${i}`,
      status: "completed",
      conclusion: "success",
    }));
    const { github, sent } = client((url) =>
      url.searchParams.get("page") === "2"
        ? json({ total_count: 101, check_runs: [{ name: "late", status: "completed", conclusion: "failure" }] })
        : json({ total_count: 101, check_runs: passed }, 200, next),
    );
    const runs = await github.checks("abc");
    expect(runs).toHaveLength(101);
    expect(runs.at(-1)).toEqual({ name: "late", status: "completed", conclusion: "failure" });
    // The second page is asked for at the client's own address, not at the one GitHub sent.
    expect(sent.map((s) => s.url.pathname)).toEqual(Array(2).fill(`/repos/${REPO}/commits/abc/check-runs`));
    expect(sent[1]?.url.searchParams.get("page")).toBe("2");
  });

  it("fails the read on a list with no end in sight, and decides nothing on a part of it", async () => {
    const endless = { link: `<https://api.github.com/x?page=2>; rel="next"` };
    const { github, sent } = client(() => json({ check_runs: [] }, 200, endless));
    expect((await failureOf(github.checks("abc"))).code).toBe("provider_error");
    expect(sent).toHaveLength(10);
  });

  it("says so when GitHub refuses the check runs, so the workflow runs can be read in their place", async () => {
    const refused = client(() => json({ message: "Resource not accessible by personal access token" }, 403));
    expect(await refused.github.checks("abc123")).toBe("refused");

    const { github, sent } = client(() =>
      json({
        workflow_runs: [
          { id: 5, name: "CI", status: "completed", conclusion: "success", created_at: "2026-12-01T00:00:00Z" },
        ],
      }),
    );
    expect(await github.runsOf("abc123")).toEqual([{ name: "CI", status: "completed", conclusion: "success" }]);
    expect(sent[0]?.url.pathname).toBe(`/repos/${REPO}/actions/runs`);
    expect(sent[0]?.url.searchParams.get("head_sha")).toBe("abc123");
  });

  it("reads a pull request's reviews in order", async () => {
    const { github } = client(() =>
      json([
        { id: 1, user: { login: "ann" }, state: "CHANGES_REQUESTED", submitted_at: "2026-12-01T00:00:00Z" },
        { id: 2, user: null, state: "COMMENTED" },
        { id: 3, user: { login: "ann" }, state: "APPROVED" },
      ]),
    );
    expect(await github.reviews(7)).toEqual([
      { reviewer: "ann", state: "CHANGES_REQUESTED" },
      { reviewer: "ghost", state: "COMMENTED" },
      { reviewer: "ann", state: "APPROVED" },
    ]);
  });

  it("reads the later pages of a pull request's reviews, where the newest ones are", async () => {
    const next = {
      link: `<https://api.github.com/x?page=2>; rel="next", <https://api.github.com/x?page=2>; rel="last"`,
    };
    const approvals = Array.from({ length: 100 }, () => ({ user: { login: "ann" }, state: "APPROVED" }));
    const { github, sent } = client((url) =>
      url.searchParams.get("page") === "2"
        ? json([{ user: { login: "ann" }, state: "CHANGES_REQUESTED" }])
        : json(approvals, 200, next),
    );
    const all = await github.reviews(7);
    expect(all).toHaveLength(101);
    expect(all.at(-1)).toEqual({ reviewer: "ann", state: "CHANGES_REQUESTED" });
    expect(sent).toHaveLength(2);
  });

  it("follows the pages of a path's commits one by one when GitHub names no last page", async () => {
    const next = { link: `<https://api.github.com/x?page=2>; rel="next"` };
    const { github, sent } = client((url) => {
      const page = url.searchParams.get("page");
      if (page === null) return json([commit("c9"), commit("c8")], 200, next);
      if (page === "2") return json([commit("c7"), commit("c6")], 200, next);
      return json([commit("c5"), commit("c1", "the first")]);
    });
    expect(await github.firstCommit("src", "main")).toMatchObject({ sha: "c1", subject: "the first" });
    expect(sent.map((s) => s.url.searchParams.get("page"))).toEqual([null, "2", "3"]);
  });

  it("reads a workflow's scheduled runs by the file's name", async () => {
    const { github, sent } = client(() =>
      json({
        total_count: 2,
        workflow_runs: [
          {
            id: 801,
            status: "in_progress",
            conclusion: null,
            run_started_at: "2026-12-21T00:00:00Z",
            created_at: "2026-12-21T00:00:00Z",
          },
          { id: 800, status: "completed", conclusion: "success", created_at: "2026-12-19T00:00:00Z" },
        ],
      }),
    );
    expect(await github.scheduledRuns(".github/workflows/upkeep.yml")).toEqual([
      {
        status: "in_progress",
        conclusion: null,
        startedAt: "2026-12-21T00:00:00Z",
        url: `https://github.com/${REPO}/actions/runs/801`,
      },
      {
        status: "completed",
        conclusion: "success",
        startedAt: "2026-12-19T00:00:00Z",
        url: `https://github.com/${REPO}/actions/runs/800`,
      },
    ]);
    expect(sent[0]?.url.pathname).toBe(`/repos/${REPO}/actions/workflows/upkeep.yml/runs`);
    expect(sent[0]?.url.searchParams.get("event")).toBe("schedule");
    expect(await client(() => json({ message: "Not Found" }, 404)).github.scheduledRuns("none.yml")).toBeNull();
  });
});

describe("what fails the read (W10, W11)", () => {
  it("turns a rejected token into token_rejected", async () => {
    const error = await failureOf(client(() => json({ message: "Bad credentials" }, 401)).github.repo());
    expect(error.code).toBe("token_rejected");
    expect(error.message).toContain("GITHUB_TOKEN");
  });

  it("turns a repository the token cannot read into not_found", async () => {
    const error = await failureOf(client(() => json({ message: "Not Found" }, 404)).github.repo());
    expect(error.code).toBe("not_found");
    expect(error.message).toContain(REPO);
  });

  it("turns a used-up rate limit into rate_limited, on 403 and on 429", async () => {
    const primary = client(() => json({ message: "API rate limit exceeded" }, 403, { "x-ratelimit-remaining": "0" }));
    expect((await failureOf(primary.github.pullOf("b"))).code).toBe("rate_limited");
    const secondary = client(() => json({ message: "secondary rate limit" }, 429, { "retry-after": "60" }));
    expect((await failureOf(secondary.github.checks("abc"))).code).toBe("rate_limited");
    // A rate limit on the check runs is a rate limit, not a refusal to fall back from.
    const onChecks = client(() => json({ message: "API rate limit exceeded" }, 403, { "x-ratelimit-remaining": "0" }));
    expect((await failureOf(onChecks.github.checks("abc"))).code).toBe("rate_limited");
  });

  it("turns any other status into provider_error", async () => {
    expect((await failureOf(client(() => json({ message: "boom" }, 500)).github.repo())).code).toBe("provider_error");
    expect((await failureOf(client(() => json({ message: "no" }, 403)).github.pull(1))).code).toBe("provider_error");
    expect((await failureOf(client(() => json({ message: "moved" }, 301)).github.reviews(1))).code).toBe(
      "provider_error",
    );
  });

  it("turns a body it cannot read into provider_error", async () => {
    expect((await failureOf(client(() => new Response("<html>oops</html>")).github.repo())).code).toBe(
      "provider_error",
    );
    expect((await failureOf(client(() => json({ default_branch: 7 })).github.repo())).code).toBe("provider_error");
    expect((await failureOf(client(() => json({ nothing: true })).github.checks("abc"))).code).toBe("provider_error");
  });

  it("turns a network error into unreachable", async () => {
    const down = client(() => {
      throw new TypeError(`fetch failed for a request with Bearer ${TOKEN}`);
    });
    const error = await failureOf(down.github.repo());
    expect(error.code).toBe("unreachable");
    expect(error.message).not.toContain(TOKEN);
  });

  it("turns a run whose date cannot be read into provider_error, and makes no age of it", async () => {
    const { github } = client(() =>
      json({ workflow_runs: [{ id: 1, status: "completed", conclusion: "success", created_at: "soon" }] }),
    );
    expect((await failureOf(github.scheduledRuns("upkeep.yml"))).code).toBe("provider_error");
  });

  it("waits 10 seconds for an answer unless told otherwise", async () => {
    expect(TIMEOUT_MS).toBe(10_000);
    const timeout = vi.spyOn(AbortSignal, "timeout");
    try {
      await client(() => json({ default_branch: "main" })).github.repo();
      expect(timeout).toHaveBeenLastCalledWith(10_000);
      await client(() => json({ default_branch: "main" }), 20).github.repo();
      expect(timeout).toHaveBeenLastCalledWith(20);
    } finally {
      timeout.mockRestore();
    }
  });

  it("turns no answer in time into unreachable", async () => {
    const sent: AbortSignal[] = [];
    const silent: FetchLike = (_url, init) => {
      sent.push(init.signal);
      return new Promise((_resolve, reject) => init.signal.addEventListener("abort", () => reject(init.signal.reason)));
    };
    const github = restGitHub({ token: TOKEN, repo: REPO, fetch: silent, timeoutMs: 20 });
    expect((await failureOf(github.repo())).code).toBe("unreachable");
    expect(sent[0]?.aborted).toBe(true);
  });

  it("never puts the token in a message, whatever GitHub's body says", async () => {
    const echo = (status: number, headers: Record<string, string> = {}) =>
      client(() => json({ message: `Bad token ${TOKEN}`, token: TOKEN }, status, headers));
    const errors = await Promise.all([
      failureOf(echo(401).github.repo()),
      failureOf(echo(404).github.repo()),
      failureOf(echo(403, { "x-ratelimit-remaining": "0" }).github.repo()),
      failureOf(echo(500).github.repo()),
      failureOf(echo(200).github.repo()),
    ]);
    expect(errors.map((e) => e.code)).toEqual([
      "token_rejected",
      "not_found",
      "rate_limited",
      "provider_error",
      "provider_error",
    ]);
    for (const error of errors) {
      expect(error.message).not.toContain(TOKEN);
      expect(error.message).not.toContain("github_pat_");
      expect(error.message).not.toContain("Bad token");
      expect(String(error.stack)).not.toContain(TOKEN);
    }
  });
});
