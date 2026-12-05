import { fileTypeFromBuffer } from "file-type";

export const MAX_AUDIO_BYTES = 2 * 1024 * 1024;

const SUPPORTED_TYPES: Record<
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
  oga: {
    extension: "ogg",
    mime: "audio/ogg",
  },
  opus: {
    extension: "ogg",
    mime: "audio/ogg",
  },
  webm: {
    extension: "webm",
    mime: "audio/webm",
  },
};

function isOggContainer(bytes: Uint8Array): boolean {
  return (
    bytes.length >= 4 &&
    bytes[0] === 0x4f && // 'O'
    bytes[1] === 0x67 && // 'g'
    bytes[2] === 0x67 && // 'g'
    bytes[3] === 0x53 // 'S'
  );
}

export async function inspectAudio(bytes: Uint8Array) {
  if (!bytes.length || bytes.length > MAX_AUDIO_BYTES) {
    throw new Error(
      "Choose a non-empty audio file up to 2 MiB.",
    );
  }

  const detected = await fileTypeFromBuffer(bytes);

  if (detected && SUPPORTED_TYPES[detected.ext]) {
    return SUPPORTED_TYPES[detected.ext];
  }

  if (isOggContainer(bytes)) {
    return SUPPORTED_TYPES.ogg;
  }

  throw new Error(
    "Supported containers: WAV, MP3, OGG, WebM.",
  );
}