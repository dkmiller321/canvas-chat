import { describe, expect, it } from "vitest";
import { readsLedger } from "./reads";

describe("which answer the page shows (W12, W15)", () => {
  it("shows the strip's whole answer while no other read is under way", () => {
    const reads = readsLedger();
    expect(reads.poll().answer()).toBe("board");
    expect(reads.poll().answer()).toBe("board");
  });

  it("moves only the strip while a read the owner asked for is under way", () => {
    const reads = readsLedger();
    const before = reads.poll();
    const refresh = reads.start();
    const during = reads.poll();
    // Both were answered while Refresh was still reading GitHub.
    expect(before.answer()).toBe("strip");
    expect(during.answer()).toBe("strip");
    expect(refresh.end()).toBe(true);
    expect(reads.poll().answer()).toBe("board");
  });

  it("drops a strip's answer that was asked for before a read ended and came after it", () => {
    const reads = readsLedger();
    const early = reads.poll();
    const refresh = reads.start();
    const during = reads.poll();
    expect(refresh.end()).toBe(true);
    // What Refresh brought is newer than either.
    expect(early.answer()).toBe("nothing");
    expect(during.answer()).toBe("nothing");
  });

  it("shows the read asked for last, whichever answers first", () => {
    const reads = readsLedger();
    const refresh = reads.start();
    const afterAChange = reads.start();
    // The earlier one answers late: it is older than the one already shown.
    expect(afterAChange.end()).toBe(true);
    expect(refresh.end()).toBe(false);

    const first = reads.start();
    const second = reads.start();
    expect(first.end()).toBe(false);
    // The strip stays on its own while the second is still under way.
    expect(reads.poll().answer()).toBe("strip");
    expect(second.end()).toBe(true);
    expect(reads.poll().answer()).toBe("board");
  });

  it("keeps the strip to itself until every read the owner asked for has ended", () => {
    const reads = readsLedger();
    const first = reads.start();
    const second = reads.start();
    first.end();
    const between = reads.poll();
    const alsoBetween = reads.poll();
    expect(between.answer()).toBe("strip");
    second.end();
    expect(alsoBetween.answer()).toBe("nothing");
  });
});
