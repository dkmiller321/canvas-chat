import { describe, expect, it } from "vitest";
import { PICTURE_MAX_BYTES } from "./picture";
import { readClipRequest } from "./request";
import { png } from "./test-kit";

const URL = "http://localhost/api/video/clips";
const JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0, 0, 0, 0, 0, 0, 0]);

const json = (body: unknown) =>
  new Request(URL, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });

function form(fields: Record<string, string>, picture?: { bytes: Uint8Array; name: string; type: string }) {
  const data = new FormData();
  for (const [name, value] of Object.entries(fields)) data.set(name, value);
  if (picture) data.set("picture", new File([new Uint8Array(picture.bytes)], picture.name, { type: picture.type }));
  return new Request(URL, { method: "POST", body: data });
}

async function refusal(req: Request) {
  const read = await readClipRequest(req);
  if (read.ok) throw new Error("The request was accepted");
  return read.error;
}

async function accepted(req: Request) {
  const read = await readClipRequest(req);
  if (!read.ok) throw new Error(read.error);
  return read.input;
}

describe("a clip request as JSON", () => {
  it("trims the idea and fills in the default shape and camera move", async () => {
    expect(await accepted(json({ idea: "  a red fox in snow  " }))).toEqual({
      idea: "a red fox in snow",
      aspectRatio: "9:16",
      preset: "push-in",
    });
  });

  it("refuses a body that is not JSON with a sentence", async () => {
    const req = new Request(URL, { method: "POST", body: "not json" });
    expect(await refusal(req)).toBe("Send the idea as a JSON object.");
  });
});

describe("a clip request as a form", () => {
  it("reads the same fields, with the same defaults", async () => {
    expect(await accepted(form({ idea: "a toy robot on a beach" }))).toEqual({
      idea: "a toy robot on a beach",
      aspectRatio: "9:16",
      preset: "push-in",
    });
    expect(await accepted(form({ idea: "a toy robot", aspectRatio: "16:9", preset: "orbit" }))).toMatchObject({
      aspectRatio: "16:9",
      preset: "orbit",
    });
  });

  it("applies the idea's rules", async () => {
    expect(await refusal(form({ idea: "ab" }))).toMatch(/3 to 300 characters/);
    expect(await refusal(form({}))).toMatch(/3 to 300 characters/);
    expect(await refusal(form({ idea: "a toy robot", aspectRatio: "4:3" }))).toMatch(/shape/);
  });

  it("takes a picture and decides its type from its bytes", async () => {
    const bytes = png("robot");
    const input = await accepted(form({ idea: "a toy robot" }, { bytes, name: "robot.png", type: "image/png" }));
    expect(input.picture?.mimeType).toBe("image/png");
    expect(input.picture?.bytes.equals(bytes)).toBe(true);
  });

  it("does not believe the file's name or its declared type (V17)", async () => {
    const lying = { bytes: JPEG, name: "robot.png", type: "image/png" };
    expect((await accepted(form({ idea: "a toy robot" }, lying))).picture?.mimeType).toBe("image/jpeg");

    const text = { bytes: Buffer.from("not a picture"), name: "notes.png", type: "image/png" };
    expect(await refusal(form({ idea: "a toy robot" }, text))).toBe("The picture must be a PNG, JPEG or WebP file.");
  });

  it("refuses a picture over 5 MB, and takes one of exactly 5 MB", async () => {
    const big = Buffer.alloc(PICTURE_MAX_BYTES + 1);
    png("x").copy(big);
    const over = { bytes: big, name: "big.png", type: "image/png" };
    expect(await refusal(form({ idea: "a toy robot" }, over))).toBe("The picture must be 5 MB or smaller.");

    const atLimit = { bytes: big.subarray(0, PICTURE_MAX_BYTES), name: "big.png", type: "image/png" };
    expect((await accepted(form({ idea: "a toy robot" }, atLimit))).picture?.bytes.length).toBe(PICTURE_MAX_BYTES);
  });

  it("treats an empty file as no picture, as a browser sends for an empty file input", async () => {
    const empty = { bytes: new Uint8Array(), name: "", type: "application/octet-stream" };
    expect(await accepted(form({ idea: "a toy robot" }, empty))).not.toHaveProperty("picture");
  });

  it("refuses a picture that was sent as text", async () => {
    expect(await refusal(form({ idea: "a toy robot", picture: "robot.png" }))).toBe(
      "The picture must be sent as a file.",
    );
  });
});
