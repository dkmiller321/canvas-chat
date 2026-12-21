import { describe, expect, it } from "vitest";
import { attentionOf, columnOf } from "./column";
import { stages } from "./test-kit";

const open = { state: "open" as const };
const closed = { state: "closed" as const };

describe("the column of a card (W13)", () => {
  it("is Specify for a feature with no sign at all", () => {
    expect(columnOf({ stages: stages(), merged: false, misses: [] })).toBe(1);
  });

  it("is Maintain once the pull request is merged", () => {
    expect(columnOf({ stages: stages({ 1: "verified", 4: "verified" }), merged: true, misses: [] })).toBe(8);
    expect(columnOf({ stages: stages(), merged: true, misses: [closed, closed] })).toBe(8);
  });

  it("is Close loop while a merged feature has an open miss", () => {
    expect(columnOf({ stages: stages({ 7: "waiting" }), merged: true, misses: [closed, open] })).toBe(7);
  });

  it("is the furthest of stages 1 to 6 with a sign of the feature's own", () => {
    expect(columnOf({ stages: stages({ 1: "verified", 3: "failed" }), merged: false, misses: [] })).toBe(3);
    expect(columnOf({ stages: stages({ 4: "verified", 6: "waiting" }), merged: false, misses: [] })).toBe(6);
    expect(columnOf({ stages: stages({ 1: "reported" }, [1]), merged: false, misses: [] })).toBe(1);
    expect(columnOf({ stages: stages({ 1: "verified", 5: "reported" }, [5]), merged: false, misses: [] })).toBe(5);
  });

  it("counts an event of the feature even where GitHub's word hides it", () => {
    // Stage 6 waits on the owner and an event reports stage 6 as well: still a sign.
    expect(columnOf({ stages: stages({ 6: "waiting" }, [6]), merged: false, misses: [] })).toBe(6);
    // An event for a stage whose gate failed.
    expect(columnOf({ stages: stages({ 3: "failed" }, [4]), merged: false, misses: [] })).toBe(4);
  });

  it("is not moved by stage 2 verified for the project alone", () => {
    expect(columnOf({ stages: stages({ 2: "verified" }), merged: false, misses: [] })).toBe(1);
    expect(columnOf({ stages: stages({ 1: "verified", 2: "verified" }), merged: false, misses: [] })).toBe(1);
  });

  it("is moved to Prepare by an event of the feature for stage 2", () => {
    expect(columnOf({ stages: stages({ 2: "reported" }, [2]), merged: false, misses: [] })).toBe(2);
    expect(columnOf({ stages: stages({ 2: "verified" }, [2]), merged: false, misses: [] })).toBe(2);
  });

  it("is not moved by a miss, or by anything in stages 7 and 8, before the merge", () => {
    expect(columnOf({ stages: stages({ 7: "waiting" }), merged: false, misses: [open] })).toBe(1);
    expect(
      columnOf({
        stages: stages({ 4: "verified", 7: "failed", 8: "verified" }, [7, 8]),
        merged: false,
        misses: [open],
      }),
    ).toBe(4);
  });
});

describe("what needs the owner", () => {
  it("counts the gates that failed and the ones that wait", () => {
    expect(attentionOf(stages({ 3: "failed", 5: "failed", 6: "failed" }))).toEqual({ failed: 3, waiting: 0 });
    expect(attentionOf(stages({ 6: "waiting", 7: "waiting", 1: "verified", 2: "reported" }))).toEqual({
      failed: 0,
      waiting: 2,
    });
    expect(attentionOf(stages())).toEqual({ failed: 0, waiting: 0 });
  });
});
