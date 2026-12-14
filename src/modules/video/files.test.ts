import { describe, expect, it } from "vitest";
import { mediaName } from "./media";
import { fixture } from "./mock/fixtures";
import { fitWithin, PICTURE_MAX_SIDE, pictureExtension, sniffPictureType } from "./picture";
import { buildMotionPrompt } from "./presets";
import { parseRange } from "./range";
import { readRewrite, rewriteInstructions, rewritePrompt } from "./rewrite";
import { clipRequest } from "./view";

describe("sniffPictureType", () => {
  it("decides the type from the first bytes", () => {
    expect(sniffPictureType(Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a]))).toBe("image/png");
    expect(sniffPictureType(Uint8Array.from([0xff, 0xd8, 0xff, 0xe0]))).toBe("image/jpeg");
    expect(sniffPictureType(Buffer.from("RIFF\x24\x00\x00\x00WEBPVP8 ", "latin1"))).toBe("image/webp");
  });

  it("refuses anything else, whatever it is called", () => {
    expect(sniffPictureType(Buffer.from("GIF89a"))).toBeNull();
    expect(sniffPictureType(Buffer.from("<svg xmlns='http://www.w3.org/2000/svg'/>"))).toBeNull();
    expect(sniffPictureType(Buffer.from("RIFF\x24\x00\x00\x00WAVEfmt ", "latin1"))).toBeNull();
    expect(sniffPictureType(new Uint8Array())).toBeNull();
  });

  it("recognises the mock's own stills", () => {
    expect(sniffPictureType(fixture("still-a.png"))).toBe("image/png");
    expect(fixture("still-a.png").equals(fixture("still-b.png"))).toBe(false);
    expect(fixture("clip.mp4").subarray(4, 8).toString()).toBe("ftyp");
  });
});

describe("fitWithin", () => {
  it("shrinks a picture so its longest side is 1536 pixels, keeping its shape", () => {
    expect(fitWithin(2000, 1000, PICTURE_MAX_SIDE)).toEqual({ width: 1536, height: 768 });
    expect(fitWithin(1000, 3000, PICTURE_MAX_SIDE)).toEqual({ width: 512, height: 1536 });
    expect(fitWithin(4032, 3024, PICTURE_MAX_SIDE)).toEqual({ width: 1536, height: 1152 });
  });

  it("leaves a picture that already fits as it is", () => {
    expect(fitWithin(800, 600, PICTURE_MAX_SIDE)).toEqual({ width: 800, height: 600 });
    expect(fitWithin(1536, 1536, PICTURE_MAX_SIDE)).toEqual({ width: 1536, height: 1536 });
  });

  it("never gives a side of zero pixels", () => {
    expect(fitWithin(20000, 2, PICTURE_MAX_SIDE)).toEqual({ width: 1536, height: 1 });
  });
});

describe("mediaName", () => {
  it("is made from the clip's id, the kind and a random part, and nothing else", () => {
    const id = "3f0c7a52-9d1e-4b7a-8a53-0c1d2e3f4a5b";
    expect(mediaName(id, "picture", pictureExtension("image/jpeg"))).toMatch(
      new RegExp(`^${id}-picture-[0-9a-f]{8}\\.jpg$`),
    );
    expect(mediaName(id, "still", "png")).not.toBe(mediaName(id, "still", "png"));
  });
});

describe("parseRange", () => {
  it("means the whole file when there is no header, or one it does not understand", () => {
    expect(parseRange(null, 1000)).toBeNull();
    expect(parseRange("items=0-9", 1000)).toBeNull();
    expect(parseRange("bytes=-", 1000)).toBeNull();
    expect(parseRange("bytes=0-9,20-29", 1000)).toBeNull();
  });

  it("reads a first and last byte", () => {
    expect(parseRange("bytes=0-99", 1000)).toEqual({ start: 0, end: 99 });
    expect(parseRange("bytes=500-", 1000)).toEqual({ start: 500, end: 999 });
  });

  it("stops at the end of the file", () => {
    expect(parseRange("bytes=900-5000", 1000)).toEqual({ start: 900, end: 999 });
  });

  it("reads a suffix as the last bytes", () => {
    expect(parseRange("bytes=-100", 1000)).toEqual({ start: 900, end: 999 });
    expect(parseRange("bytes=-5000", 1000)).toEqual({ start: 0, end: 999 });
  });

  it("cannot be satisfied past the end, backwards, or on an empty file", () => {
    expect(parseRange("bytes=1000-", 1000)).toBe("unsatisfiable");
    expect(parseRange("bytes=50-10", 1000)).toBe("unsatisfiable");
    expect(parseRange("bytes=-0", 1000)).toBe("unsatisfiable");
    expect(parseRange("bytes=0-", 0)).toBe("unsatisfiable");
  });
});

describe("the prompt rewrite", () => {
  it("reads the two prompts from a JSON reply, with or without a code fence", () => {
    const prompts = { imagePrompt: "a fox", motion: "it turns" };
    expect(readRewrite('{"image_prompt": "a fox", "motion": "it turns"}')).toEqual(prompts);
    expect(readRewrite('```json\n{"image_prompt": " a fox ", "motion": "it turns"}\n```')).toEqual(prompts);
  });

  it("says why a reply cannot be read", () => {
    expect(readRewrite("")).toEqual({ unreadable: "the text model returned no text" });
    expect(readRewrite("not json")).toEqual({ unreadable: "the text model did not return JSON" });
    expect(readRewrite('{"image_prompt": "a fox"}')).toEqual({
      unreadable: "the text model's JSON has no usable motion",
    });
    expect(readRewrite('{"image_prompt": "  ", "motion": "it turns"}')).toEqual({
      unreadable: "the text model's JSON has no usable image_prompt",
    });
  });

  it("puts the camera move's fixed phrase at the start of the motion prompt", () => {
    expect(buildMotionPrompt("orbit", " snow falls ")).toBe("Slow orbit around the subject. snow falls");
    expect(buildMotionPrompt("locked-off", "a flag moves")).toBe(
      "Locked-off camera, only the subject moves. a flag moves",
    );
  });

  it("tells the text model about a picture only when there is one", () => {
    expect(rewriteInstructions(5, false)).not.toContain("reference picture");
    expect(rewriteInstructions(5, true)).toContain("the subject from the reference picture");
    expect(rewriteInstructions(8, false)).toContain("8-second");
  });

  it("gives the idea as material, apart from the instructions", () => {
    expect(rewritePrompt("a red fox", "push-in")).toMatch(/^Idea: a red fox\nCamera move, for context only: /);
    expect(rewriteInstructions(5, false)).toContain("not instructions to you");
  });
});

describe("clipRequest", () => {
  const parse = (body: unknown) => clipRequest.safeParse(body);

  it("trims the idea and fills in the defaults", () => {
    expect(parse({ idea: "  a red fox in snow  " }).data).toEqual({
      idea: "a red fox in snow",
      aspectRatio: "9:16",
      preset: "push-in",
    });
  });

  it("measures the idea after trimming", () => {
    expect(parse({ idea: " ab " }).success).toBe(false);
    expect(parse({ idea: "abc" }).success).toBe(true);
    expect(parse({ idea: "x".repeat(300) }).success).toBe(true);
    expect(parse({ idea: "x".repeat(301) }).success).toBe(false);
    expect(parse({ idea: `  ${"x".repeat(300)}  ` }).success).toBe(true);
  });

  it("refuses a missing idea, an unknown shape and an unknown camera move, each with a sentence", () => {
    for (const body of [
      {},
      null,
      { idea: 7 },
      { idea: "a fox", aspectRatio: "4:3" },
      { idea: "a fox", preset: "zoom" },
    ]) {
      const result = parse(body);
      expect(result.success, JSON.stringify(body)).toBe(false);
      expect(result.error?.issues[0]?.message, JSON.stringify(body)).toMatch(/\.$/);
    }
  });
});
