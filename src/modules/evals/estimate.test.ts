import { tool } from "ai";
import { describe, expect, it } from "vitest";
import { z } from "zod";
import { MOCK_EVAL_PRICE } from "@/modules/evals/mock-model";
import { OUTPUT_ALLOWANCE, caseSize, estimateCost, promptTokens } from "./estimate";
import { SUITE } from "./suite";

describe("promptTokens", () => {
  it("counts the instructions and the message at four characters a token", async () => {
    expect(await promptTokens({ instructions: "a".repeat(400), prompt: "b".repeat(402) })).toBe(201);
  });

  it("counts each tool's name, description and schema", async () => {
    const bare = await promptTokens({ instructions: "", prompt: "" });
    const withTool = await promptTokens({
      instructions: "",
      prompt: "",
      tools: {
        note: tool({ description: "d".repeat(100), inputSchema: z.object({ text: z.string() }) }),
      },
    });
    expect(bare).toBe(0);
    // "note" + 100 characters + a JSON schema of well over 40 characters.
    expect(withTool).toBeGreaterThan((4 + 100 + 40) / 4);
  });
});

describe("caseSize", () => {
  const sizeOf = (id: string) => {
    const group = SUITE.find((g) => g.cases.some((c) => c.id === id))!;
    return caseSize(
      group,
      group.cases.find((c) => c.id === id)!,
    );
  };

  it("allows the fixed output, or the call's own cap when that is lower", async () => {
    expect((await sizeOf("create-document/plan")).output).toBe(OUTPUT_ALLOWANCE);
    expect((await sizeOf("title/trip")).output).toBe(30);
  });

  it("grows with the document the case starts from", async () => {
    const empty = await sizeOf("chat-answer/explain");
    const withDocument = await sizeOf("chat-answer/about-document");
    expect(withDocument.input).toBeGreaterThan(empty.input + 100);
  });
});

describe("estimateCost", () => {
  const cases = [
    { input: 1000, output: 1000 },
    { input: 3000, output: 30 },
  ];

  it("is attempts x (prompt x input price + output allowance x output price)", () => {
    // One pass: 4,000 input tokens at $1 a million and 1,030 output tokens at $5 a million.
    expect(estimateCost(cases, 1, { input: 1, output: 5 })).toBeCloseTo(0.004 + 0.00515, 10);
    expect(estimateCost(cases, 3, { input: 1, output: 5 })).toBeCloseTo(3 * 0.00915, 10);
  });

  it("is unknown when the model has no published price", () => {
    expect(estimateCost(cases, 3, null)).toBeNull();
  });

  it("is zero for a free model", () => {
    expect(estimateCost(cases, 3, { input: 0, output: 0 })).toBe(0);
  });

  // docs/E2E_TESTS.md §6.1: several scenarios need the full suite's estimate between a cap of $0.01 and the default $2.
  it("puts the whole suite, three attempts, at the mock price between $0.01 and $2", async () => {
    const sizes = await Promise.all(SUITE.flatMap((g) => g.cases.map((c) => caseSize(g, c))));
    const cost = estimateCost(sizes, 3, MOCK_EVAL_PRICE)!;
    expect(cost).toBeGreaterThan(0.01);
    expect(cost).toBeLessThan(2);
  });
});
