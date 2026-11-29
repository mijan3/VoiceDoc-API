import { fileTypeFromBuffer } from "file-type";

export const MAX_AUDIO_BYTES = 2 * 1024 * 1024;

export async function inspectAudio(bytes: Uint8Array) {
  if (!bytes.length || bytes.length > MAX_AUDIO_BYTES) {
    throw new Error(
      "Choose a non-empty audio file up to 2 MiB.",
    );
  }

  const detected = await fileTypeFromBuffer(bytes);

  const types: Record<
    string,
    { extension: string; mime: string }
  > = {
    wav: {
      extension: "wav",
      mime: "audio/wav",
    },
    mp3: {
      extension: "mp3",
      mime: "audio/mpeg",
    },
    ogg: {
      extension: "ogg",
      mime: "audio/ogg",
    },
    webm: {
      extension: "webm",
      mime: "audio/webm",
    },
  };

  if (!detected || !types[detected.ext]) {
    throw new Error(
      "Supported containers: WAV, MP3, OGG, WebM.",
    );
  }

  return types[detected.ext];
}