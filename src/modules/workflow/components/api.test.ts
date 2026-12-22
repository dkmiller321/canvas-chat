import { afterEach, describe, expect, it, vi } from "vitest";
import { getBoard, getLive, LIVE_WAIT_MS, READ_WAIT_MS, refreshBoard } from "./api";

const board = { project: { id: "p1" }, features: [] };

function answerWith(answer: () => Promise<Response> | Response) {
  const fetched = vi.fn<typeof fetch>(async () => answer());
  vi.stubGlobal("fetch", fetched);
  return fetched;
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("the page's reads of its own API", () => {
  it("answers the board the server sent", async () => {
    const fetched = answerWith(() => Response.json(board));
    expect(await getLive("p1")).toEqual(board);
    expect(await getBoard("p1")).toEqual(board);
    expect(await refreshBoard("p1")).toEqual(board);
    expect(fetched.mock.calls.map(([path, init]) => [path, init?.method ?? "GET"])).toEqual([
      ["/api/workflow/projects/p1/live", "GET"],
      ["/api/workflow/projects/p1/board", "GET"],
      ["/api/workflow/projects/p1/refresh", "POST"],
    ]);
  });

  it('answers "gone" for a project the server no longer tracks', async () => {
    answerWith(() => Response.json({ error: "Not found." }, { status: 404 }));
    expect(await getLive("p1")).toBe("gone");
    expect(await refreshBoard("p1")).toBe("gone");
  });

  it("answers null when the server answers with an error", async () => {
    answerWith(() => new Response("oops", { status: 500 }));
    expect(await getBoard("p1")).toBeNull();
  });

  it("answers null, and does not throw, when a 200 is not the board", async () => {
    answerWith(() => new Response("<html>a proxy's page</html>", { status: 200 }));
    expect(await getLive("p1")).toBeNull();
    expect(await refreshBoard("p1")).toBeNull();
  });

  it("answers null when the body breaks off after the headers", async () => {
    const broken = new ReadableStream({
      start(controller) {
        controller.error(new TypeError("terminated"));
      },
    });
    answerWith(() => new Response(broken, { status: 200, headers: { "content-type": "application/json" } }));
    expect(await getLive("p1")).toBeNull();
  });

  it("answers null when the server does not answer", async () => {
    answerWith(() => {
      throw new TypeError("fetch failed");
    });
    expect(await getLive("p1")).toBeNull();
    expect(await getBoard("p1")).toBeNull();
  });

  it("gives up a question that hangs: the strip's after 8 seconds, a read after 2 minutes", async () => {
    const limit = vi.spyOn(AbortSignal, "timeout");
    const fetched = answerWith(() => Response.json(board));
    await getLive("p1");
    await getBoard("p1");
    await refreshBoard("p1");
    expect(limit.mock.calls.map(([ms]) => ms)).toEqual([LIVE_WAIT_MS, READ_WAIT_MS, READ_WAIT_MS]);
    expect([LIVE_WAIT_MS, READ_WAIT_MS]).toEqual([8_000, 120_000]);
    for (const [, init] of fetched.mock.calls) expect(init?.signal).toBeInstanceOf(AbortSignal);

    // A question that was given up answers null like any other that got no answer.
    answerWith(() => {
      throw new DOMException("The operation timed out.", "TimeoutError");
    });
    expect(await getLive("p1")).toBeNull();
  });
});
