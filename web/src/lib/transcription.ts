import { inspectAudio } from "./audio";

export const GROQ_WHISPER_MODEL = "whisper-large-v3-turbo";
export const GROQ_TRANSCRIPTION_URL =
  "https://api.groq.com/openai/v1/audio/transcriptions";

export const TRANSCRIPTION_LANGUAGES = ["auto", "bn", "en"] as const;
export type TranscriptionLanguage = (typeof TRANSCRIPTION_LANGUAGES)[number];

export interface TranscriptionOptions {
  language?: TranscriptionLanguage;
  prompt?: string;
  apiKey?: string;
  fetchFn?: typeof fetch;
  timeoutMs?: number;
}

export interface TranscriptionResult {
  text: string;
  model: string;
  language?: string;
  duration?: number;
}

export class TranscriptionError extends Error {
  readonly status: number;

  constructor(message: string, status = 502) {
    super(message);
    this.name = "TranscriptionError";
    this.status = status;
  }
}

const DEFAULT_DOMAIN_PROMPT =
  "রহিম স্টোর, মিজানুর রহমান, চাল, বস্তা, টাকা, বিক্রি করেছি, বাকি, নগদ, অর্ডার, ডেলিভারি, খরচ। Bangla and English business voice note: daily sales, stock, paid, due, cash, customer visit in Bangladesh.";

export function normalizeTranscriptionLanguage(
  value: unknown,
): TranscriptionLanguage {
  if (value === "bn" || value === "en" || value === "auto") {
    return value;
  }
  return "auto";
}

export function buildGroqTranscriptionFormData(
  bytes: Uint8Array,
  audioMeta: { extension: string; mime: string },
  options: {
    language?: TranscriptionLanguage;
    prompt?: string;
  } = {},
): FormData {
  const safeBytes = new Uint8Array(bytes);
  const blob = new Blob([safeBytes], { type: audioMeta.mime });
  const formData = new FormData();

  formData.append("file", blob, `voice-note.${audioMeta.extension}`);
  formData.append("model", GROQ_WHISPER_MODEL);
  formData.append("response_format", "verbose_json");
  formData.append("temperature", "0");

  const language = normalizeTranscriptionLanguage(options.language);
  if (language !== "auto") {
    formData.append("language", language);
  }

  const prompt = (options.prompt ?? DEFAULT_DOMAIN_PROMPT).trim();
  if (prompt.length > 0) {
    formData.append("prompt", prompt.slice(0, 400));
  }

  return formData;
}

export function parseGroqTranscriptionResponse(
  payload: unknown,
): TranscriptionResult {
  if (typeof payload !== "object" || payload === null || Array.isArray(payload)) {
    throw new TranscriptionError(
      "Unexpected response from transcription service.",
      502,
    );
  }

  const record = payload as Record<string, unknown>;
  const rawText = typeof record.text === "string" ? record.text.trim() : "";

  if (!rawText) {
    throw new TranscriptionError(
      "No speech could be transcribed from this audio.",
      422,
    );
  }

  const result: TranscriptionResult = {
    text: rawText,
    model: GROQ_WHISPER_MODEL,
  };

  if (typeof record.language === "string" && record.language.trim().length > 0) {
    result.language = record.language.trim();
  }

  if (typeof record.duration === "number" && Number.isFinite(record.duration)) {
    result.duration = record.duration;
  }

  return result;
}

/**
 * Validates raw audio bytes (<= 2 MiB and supported container) and sends
 * them to Groq Whisper `whisper-large-v3-turbo` for transcription.
 */
export async function transcribeAudioBuffer(
  bytes: Uint8Array,
  options: TranscriptionOptions = {},
): Promise<TranscriptionResult> {
  const apiKey = (options.apiKey ?? process.env.GROQ_API_KEY ?? "").trim();
  if (!apiKey) {
    throw new TranscriptionError(
      "Transcription service is not configured on the server.",
      500,
    );
  }

  let audioMeta: { extension: string; mime: string };
  try {
    audioMeta = await inspectAudio(bytes);
  } catch (error) {
    throw new TranscriptionError(
      error instanceof Error
        ? error.message
        : "Invalid or unsupported audio container.",
      400,
    );
  }

  const resolvedLanguage =
    options.language ??
    normalizeTranscriptionLanguage(process.env.TRANSCRIPTION_DEFAULT_LANGUAGE);

  const formData = buildGroqTranscriptionFormData(bytes, audioMeta, {
    language: resolvedLanguage,
    prompt: options.prompt,
  });

  const fetchImpl = options.fetchFn ?? fetch;
  const timeoutMs = options.timeoutMs ?? 25_000;

  let response: Response;
  try {
    response = await fetchImpl(GROQ_TRANSCRIPTION_URL, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
      },
      body: formData,
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch (error) {
    if (error instanceof Error && error.name === "TimeoutError") {
      throw new TranscriptionError(
        "Transcription timed out. Please try a shorter recording.",
        504,
      );
    }
    throw new TranscriptionError(
      "Could not reach transcription service.",
      502,
    );
  }

  if (!response.ok) {
    if (response.status === 429) {
      throw new TranscriptionError(
        "Transcription rate limit reached. Please wait a moment and retry.",
        429,
      );
    }
    if (response.status === 401 || response.status === 403) {
      throw new TranscriptionError(
        "Transcription service authentication failed.",
        502,
      );
    }
    throw new TranscriptionError(
      "Transcription service failed to process the audio.",
      502,
    );
  }

  const payload = await response.json().catch(() => null);
  return parseGroqTranscriptionResponse(payload);
}