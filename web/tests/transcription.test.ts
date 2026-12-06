import { describe, expect, it, vi } from "vitest";
import { MAX_AUDIO_BYTES } from "../src/lib/audio";
import {
  buildGroqTranscriptionFormData,
  GROQ_TRANSCRIPTION_URL,
  GROQ_WHISPER_MODEL,
  normalizeTranscriptionLanguage,
  parseGroqTranscriptionResponse,
  transcribeAudioBuffer,
  TranscriptionError,
} from "../src/lib/transcription";

function createValidWavBytes(): Uint8Array {
  const buffer = new Uint8Array(44);
  buffer.set(new TextEncoder().encode("RIFF"), 0);
  buffer.set(new TextEncoder().encode("WAVE"), 8);
  return buffer;
}

describe("Transcription helpers", () => {
  it("normalizes supported language codes and defaults unknown values to auto", () => {
    expect(normalizeTranscriptionLanguage("bn")).toBe("bn");
    expect(normalizeTranscriptionLanguage("en")).toBe("en");
    expect(normalizeTranscriptionLanguage("auto")).toBe("auto");
    expect(normalizeTranscriptionLanguage("fr")).toBe("auto");
    expect(normalizeTranscriptionLanguage(undefined)).toBe("auto");
  });

  it("builds Groq multipart FormData with whisper-large-v3-turbo, bilingual prompt, and omits language on auto", () => {
    const wav = createValidWavBytes();

    const autoForm = buildGroqTranscriptionFormData(
      wav,
      { extension: "wav", mime: "audio/wav" },
      { language: "auto" },
    );
    expect(autoForm.get("model")).toBe(GROQ_WHISPER_MODEL);
    expect(autoForm.get("response_format")).toBe("verbose_json");
    expect(autoForm.get("language")).toBeNull();
    expect(autoForm.get("file")).toBeInstanceOf(File);

    const defaultPrompt = String(autoForm.get("prompt") ?? "");
    expect(defaultPrompt).toContain("রহিম স্টোর");
    expect(defaultPrompt).toContain("Bangladesh");

    const bnForm = buildGroqTranscriptionFormData(
      wav,
      { extension: "wav", mime: "audio/wav" },
      { language: "bn", prompt: "Custom domain hint" },
    );
    expect(bnForm.get("language")).toBe("bn");
    expect(bnForm.get("prompt")).toBe("Custom domain hint");
  });

  it("parses Bangla, English, and Banglish transcripts cleanly", () => {
    const parsed = parseGroqTranscriptionResponse({
      text: "  রহিম স্টোরকে ৫ বস্তা মিনিকেট চাল দেওয়া হয়েছে, ৩৪৫০ টাকা করে, paid।  ",
      language: "bn",
      duration: 4.2,
    });

    expect(parsed).toEqual({
      text: "রহিম স্টোরকে ৫ বস্তা মিনিকেট চাল দেওয়া হয়েছে, ৩৪৫০ টাকা করে, paid।",
      model: GROQ_WHISPER_MODEL,
      language: "bn",
      duration: 4.2,
    });
  });

  it("throws 422 when transcript text is empty", () => {
    expect(() => parseGroqTranscriptionResponse({ text: "   " })).toThrowError(
      TranscriptionError,
    );
    try {
      parseGroqTranscriptionResponse({ text: "" });
    } catch (err) {
      expect(err).toBeInstanceOf(TranscriptionError);
      expect((err as TranscriptionError).status).toBe(422);
    }
  });
});

describe("transcribeAudioBuffer", () => {
  it("fails fast with 500 when GROQ_API_KEY is missing without calling fetch", async () => {
    const fetchMock = vi.fn();
    await expect(
      transcribeAudioBuffer(createValidWavBytes(), {
        apiKey: "",
        fetchFn: fetchMock as unknown as typeof fetch,
      }),
    ).rejects.toMatchObject({ status: 500 });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("rejects oversized or non-audio buffers with 400 before calling Groq", async () => {
    const fetchMock = vi.fn();
    await expect(
      transcribeAudioBuffer(new Uint8Array(MAX_AUDIO_BYTES + 1), {
        apiKey: "test-key",
        fetchFn: fetchMock as unknown as typeof fetch,
      }),
    ).rejects.toMatchObject({ status: 400 });

    await expect(
      transcribeAudioBuffer(new TextEncoder().encode("not audio"), {
        apiKey: "test-key",
        fetchFn: fetchMock as unknown as typeof fetch,
      }),
    ).rejects.toMatchObject({ status: 400 });

    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("sends authenticated request to Groq and returns structured transcript", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          text: "Customer Karim, 3 cartons oil, 1200 taka, due",
          language: "en",
          duration: 3.1,
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      ),
    );

    const result = await transcribeAudioBuffer(createValidWavBytes(), {
      apiKey: "gsk_test_key",
      language: "en",
      fetchFn: fetchMock as unknown as typeof fetch,
    });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe(GROQ_TRANSCRIPTION_URL);
    expect((init as RequestInit).method).toBe("POST");
    expect((init as RequestInit).headers).toEqual({
      Authorization: "Bearer gsk_test_key",
    });
    expect(result.text).toBe("Customer Karim, 3 cartons oil, 1200 taka, due");
    expect(result.model).toBe(GROQ_WHISPER_MODEL);
  });

  it("respects TRANSCRIPTION_DEFAULT_LANGUAGE when options.language is omitted", async () => {
    vi.stubEnv("TRANSCRIPTION_DEFAULT_LANGUAGE", "bn");
    try {
      const fetchMock = vi.fn().mockResolvedValue(
        new Response(
          JSON.stringify({
            text: "রহিম স্টোর ৩ বস্তা চাল ২৪০০ টাকা",
            language: "bn",
            duration: 2.5,
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        ),
      );

      await transcribeAudioBuffer(createValidWavBytes(), {
        apiKey: "gsk_test_key",
        fetchFn: fetchMock as unknown as typeof fetch,
      });

      const [, init] = fetchMock.mock.calls[0];
      const body = (init as RequestInit).body as FormData;
      expect(body.get("language")).toBe("bn");
    } finally {
      vi.unstubAllEnvs();
    }
  });

  it("maps Groq 429 rate-limit and 500 errors safely", async () => {
    const rateLimitedFetch = vi
      .fn()
      .mockResolvedValue(new Response("rate limited", { status: 429 }));
    await expect(
      transcribeAudioBuffer(createValidWavBytes(), {
        apiKey: "gsk_test_key",
        fetchFn: rateLimitedFetch as unknown as typeof fetch,
      }),
    ).rejects.toMatchObject({ status: 429 });

    const serverErrorFetch = vi
      .fn()
      .mockResolvedValue(new Response("internal error", { status: 500 }));
    await expect(
      transcribeAudioBuffer(createValidWavBytes(), {
        apiKey: "gsk_test_key",
        fetchFn: serverErrorFetch as unknown as typeof fetch,
      }),
    ).rejects.toMatchObject({ status: 502 });
  });
});