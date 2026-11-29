import { describe, expect, it } from "vitest";
import { inspectAudio, MAX_AUDIO_BYTES } from "../src/lib/audio";
describe("Audio container checks", () => {
  it("rejects empty data", async () => { await expect(inspectAudio(new Uint8Array())).rejects.toThrow(); });
  it("rejects oversized data", async () => { await expect(inspectAudio(new Uint8Array(MAX_AUDIO_BYTES + 1))).rejects.toThrow(); });
  it("rejects text renamed to audio", async () => { await expect(inspectAudio(new TextEncoder().encode("This is not an audio container."))).rejects.toThrow(); });
  it("recognizes a WAV container header", async () => {
    const buffer = new Uint8Array(44);
    buffer.set(new TextEncoder().encode("RIFF"), 0);
    buffer.set(new TextEncoder().encode("WAVE"), 8);
    await expect(inspectAudio(buffer)).resolves.toEqual({ extension: "wav", mime: "audio/wav" });
  });
});
