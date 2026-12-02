import { timingSafeEqual } from "node:crypto";
import { MAX_AUDIO_BYTES } from "./audio";
import { extractFieldsWithGemini } from "./extraction";
import {
  isFormJsonSchema,
  type FormJsonSchema,
} from "./form-schema";
import { transcribeAudioBuffer } from "./transcription";

export const TELEGRAM_API_BASE_URL = "https://api.telegram.org";

export interface TelegramChat {
  id: number;
  type: string;
  username?: string;
  first_name?: string;
}

export interface TelegramVoiceAttachment {
  file_id: string;
  file_unique_id?: string;
  duration?: number;
  mime_type?: string;
  file_size?: number;
}

export interface TelegramMessage {
  message_id: number;
  chat: TelegramChat;
  text?: string;
  voice?: TelegramVoiceAttachment;
  audio?: TelegramVoiceAttachment;
}

export interface TelegramUpdate {
  update_id: number;
  message?: TelegramMessage;
}

export type ParsedTelegramAction =
  | { kind: "ignore" }
  | {
      kind: "link";
      chatId: number;
      username: string | null;
      code: string;
    }
  | { kind: "help"; chatId: number }
  | { kind: "status"; chatId: number }
  | {
      kind: "voice";
      chatId: number;
      fileId: string;
      fileSize?: number;
      mimeType?: string;
    }
  | { kind: "unsupported"; chatId: number };

export interface TelegramChatContext {
  formVersionId: string;
  formTitle: string;
  version: number;
  schemaJson: FormJsonSchema;
}

export interface TelegramWebhookStore {
  consumeLinkCode(
    code: string,
    chatId: number,
    username: string | null,
  ): Promise<{
    linked: boolean;
    formTitle: string | null;
    version: number | null;
  }>;
  getChatContext(chatId: number): Promise<TelegramChatContext | null>;
  createDraftEntry(
    chatId: number,
    formVersionId: string,
    data: Record<string, unknown>,
  ): Promise<{ id: string; status: string }>;
}

export interface TelegramWebhookOptions {
  botToken?: string;
  fetchFn?: typeof fetch;
  transcribeFn?: typeof transcribeAudioBuffer;
  extractFn?: typeof extractFieldsWithGemini;
}

/**
 * Verifies the `X-Telegram-Bot-Api-Secret-Token` header using constant-time
 * comparison so webhook requests cannot be spoofed.
 */
export function verifyTelegramWebhookSecret(
  headerValue: string | null,
  expectedSecret: string | undefined = process.env.TELEGRAM_WEBHOOK_SECRET,
): boolean {
  const secret = (expectedSecret ?? "").trim();
  if (!secret || !headerValue) return false;

  const actualBuf = Buffer.from(headerValue.trim(), "utf8");
  const expectedBuf = Buffer.from(secret, "utf8");
  if (actualBuf.length !== expectedBuf.length) {
    return false;
  }

  return timingSafeEqual(actualBuf, expectedBuf);
}

/**
 * Parses an incoming Telegram Bot API Update payload into a typed action.
 */
export function parseTelegramUpdate(payload: unknown): ParsedTelegramAction {
  if (
    typeof payload !== "object" ||
    payload === null ||
    Array.isArray(payload)
  ) {
    return { kind: "ignore" };
  }

  const update = payload as Record<string, unknown>;
  const message =
    typeof update.message === "object" && update.message !== null
      ? (update.message as Record<string, unknown>)
      : null;

  if (!message) {
    return { kind: "ignore" };
  }

  const chat =
    typeof message.chat === "object" && message.chat !== null
      ? (message.chat as Record<string, unknown>)
      : null;

  const chatId = chat && typeof chat.id === "number" ? chat.id : null;
  if (chatId === null || !Number.isSafeInteger(chatId)) {
    return { kind: "ignore" };
  }

  const username =
    chat && typeof chat.username === "string" && chat.username.trim() !== ""
      ? chat.username.trim()
      : null;

  const attachment =
    typeof message.voice === "object" && message.voice !== null
      ? (message.voice as Record<string, unknown>)
      : typeof message.audio === "object" && message.audio !== null
        ? (message.audio as Record<string, unknown>)
        : null;

  if (attachment && typeof attachment.file_id === "string" && attachment.file_id) {
    return {
      kind: "voice",
      chatId,
      fileId: attachment.file_id,
      fileSize:
        typeof attachment.file_size === "number"
          ? attachment.file_size
          : undefined,
      mimeType:
        typeof attachment.mime_type === "string"
          ? attachment.mime_type
          : undefined,
    };
  }

  if (typeof message.text === "string") {
    const trimmed = message.text.trim();
    const linkMatch = /^\/(?:start|link)(?:@[A-Za-z0-9_]+)?\s+([A-Za-z0-9]{8})\s*$/i.exec(
      trimmed,
    );
    if (linkMatch) {
      return {
        kind: "link",
        chatId,
        username,
        code: linkMatch[1].toUpperCase(),
      };
    }

    if (/^\/(?:start|help)(?:@[A-Za-z0-9_]+)?\s*$/i.test(trimmed)) {
      return { kind: "help", chatId };
    }

    if (/^\/status(?:@[A-Za-z0-9_]+)?\s*$/i.test(trimmed)) {
      return { kind: "status", chatId };
    }
  }

  return { kind: "unsupported", chatId };
}

export async function sendTelegramMessage(
  chatId: number,
  text: string,
  botToken: string,
  fetchFn: typeof fetch = fetch,
): Promise<void> {
  if (!botToken) return;

  const endpoint = `${TELEGRAM_API_BASE_URL}/bot${botToken}/sendMessage`;
  await fetchFn(endpoint, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      chat_id: chatId,
      text,
    }),
    signal: AbortSignal.timeout(10_000),
  }).catch(() => undefined);
}

async function downloadTelegramFileBytes(
  fileId: string,
  botToken: string,
  fetchFn: typeof fetch = fetch,
): Promise<Uint8Array> {
  const getFileUrl = `${TELEGRAM_API_BASE_URL}/bot${botToken}/getFile?file_id=${encodeURIComponent(fileId)}`;
  const metaResponse = await fetchFn(getFileUrl, {
    method: "GET",
    signal: AbortSignal.timeout(10_000),
  });

  if (!metaResponse.ok) {
    throw new Error("Could not fetch Telegram file metadata.");
  }

  const metaJson = (await metaResponse.json().catch(() => null)) as {
    ok?: boolean;
    result?: { file_path?: string; file_size?: number };
  } | null;

  const filePath = metaJson?.result?.file_path;
  if (!metaJson?.ok || !filePath) {
    throw new Error("Telegram file path was missing.");
  }

  if (
    typeof metaJson.result?.file_size === "number" &&
    metaJson.result.file_size > MAX_AUDIO_BYTES
  ) {
    throw new Error("Voice note exceeds the 2 MiB size limit.");
  }

  const downloadUrl = `${TELEGRAM_API_BASE_URL}/file/bot${botToken}/${filePath}`;
  const fileResponse = await fetchFn(downloadUrl, {
    method: "GET",
    signal: AbortSignal.timeout(15_000),
  });

  if (!fileResponse.ok) {
    throw new Error("Could not download Telegram voice file.");
  }

  const bytes = new Uint8Array(await fileResponse.arrayBuffer());
  if (bytes.length === 0 || bytes.length > MAX_AUDIO_BYTES) {
    throw new Error("Voice note must be non-empty and up to 2 MiB.");
  }

  return bytes;
}

function formatExtractedSummary(data: Record<string, unknown>): string {
  const entries = Object.entries(data);
  if (entries.length === 0) {
    return "(No fields detected automatically)";
  }
  return entries.map(([key, value]) => `• ${key}: ${String(value)}`).join("\n");
}

/**
 * Processes a verified Telegram webhook update:
 * - Links a user account via one-time `/link <CODE>` or `/start <CODE>`
 * - Transcribes voice notes (Groq Whisper), extracts structured fields
 *   (Gemini Flash), and saves an unconfirmed draft (`status = 'draft'`).
 */
export async function handleTelegramWebhookUpdate(
  payload: unknown,
  store: TelegramWebhookStore,
  options: TelegramWebhookOptions = {},
): Promise<{ ok: true; action: ParsedTelegramAction["kind"] }> {
  const action = parseTelegramUpdate(payload);
  const botToken = (
    options.botToken ??
    process.env.TELEGRAM_BOT_TOKEN ??
    ""
  ).trim();
  const fetchFn = options.fetchFn ?? fetch;
  const transcribeFn = options.transcribeFn ?? transcribeAudioBuffer;
  const extractFn = options.extractFn ?? extractFieldsWithGemini;

  if (action.kind === "ignore") {
    return { ok: true, action: "ignore" };
  }

  if (action.kind === "help") {
    await sendTelegramMessage(
      action.chatId,
      [
        "VoiceDoc Bot — Voice-to-Structured-Records",
        "",
        "1. Open your VoiceDoc dashboard and generate an 8-character Telegram link code.",
        "2. Send /link YOUR_CODE here.",
        "3. Send a voice message in Bangla, English, or Banglish.",
        "Every voice entry is saved as an unconfirmed draft for your review.",
      ].join("\n"),
      botToken,
      fetchFn,
    );
    return { ok: true, action: "help" };
  }

  if (action.kind === "link") {
    const linked = await store.consumeLinkCode(
      action.code,
      action.chatId,
      action.username,
    );

    if (!linked.linked) {
      await sendTelegramMessage(
        action.chatId,
        "Invalid or expired link code. Generate a fresh code in your VoiceDoc dashboard and send /link CODE.",
        botToken,
        fetchFn,
      );
      return { ok: true, action: "link" };
    }

    const targetLabel = linked.formTitle
      ? `${linked.formTitle} (v${linked.version ?? 1})`
      : "your active form";

    await sendTelegramMessage(
      action.chatId,
      `Linked to VoiceDoc! Active form: ${targetLabel}.\nSend a voice note now — it will be transcribed, structured, and saved as a draft for your confirmation.`,
      botToken,
      fetchFn,
    );
    return { ok: true, action: "link" };
  }

  if (action.kind === "status") {
    const context = await store.getChatContext(action.chatId);
    if (!context) {
      await sendTelegramMessage(
        action.chatId,
        "This Telegram chat is not linked yet. Generate a link code in your VoiceDoc dashboard and send /link CODE.",
        botToken,
        fetchFn,
      );
      return { ok: true, action: "status" };
    }

    await sendTelegramMessage(
      action.chatId,
      `Linked to VoiceDoc.\nActive form: ${context.formTitle} (v${context.version}).\nSend a voice note to create a new draft entry.`,
      botToken,
      fetchFn,
    );
    return { ok: true, action: "status" };
  }

  if (action.kind === "unsupported") {
    await sendTelegramMessage(
      action.chatId,
      "Send a voice note to create a draft entry, or send /link CODE to connect your VoiceDoc account.",
      botToken,
      fetchFn,
    );
    return { ok: true, action: "unsupported" };
  }

  // action.kind === "voice"
  const context = await store.getChatContext(action.chatId);
  if (!context || !isFormJsonSchema(context.schemaJson)) {
    await sendTelegramMessage(
      action.chatId,
      "Please link your VoiceDoc account first: generate a code in your dashboard and send /link CODE.",
      botToken,
      fetchFn,
    );
    return { ok: true, action: "voice" };
  }

  if (
    typeof action.fileSize === "number" &&
    action.fileSize > MAX_AUDIO_BYTES
  ) {
    await sendTelegramMessage(
      action.chatId,
      "Voice note is larger than 2 MiB. Please send a shorter voice message.",
      botToken,
      fetchFn,
    );
    return { ok: true, action: "voice" };
  }

  if (!botToken) {
    return { ok: true, action: "voice" };
  }

  try {
    const audioBytes = await downloadTelegramFileBytes(
      action.fileId,
      botToken,
      fetchFn,
    );
    const transcription = await transcribeFn(audioBytes, {
      language: "auto",
    });

    const extraction = await extractFn(
      transcription.text,
      context.schemaJson,
    );

    const draft = await store.createDraftEntry(
      action.chatId,
      context.formVersionId,
      extraction.extractedData,
    );

    const missingNote =
      extraction.missingRequired.length > 0
        ? `\nMissing required fields to fill in dashboard: ${extraction.missingRequired.join(", ")}`
        : "";

    await sendTelegramMessage(
      action.chatId,
      [
        `Draft saved for ${context.formTitle} (v${context.version}) [ID: ${draft.id.slice(0, 8)}]`,
        `Transcript: "${transcription.text}"`,
        "",
        "Extracted fields:",
        formatExtractedSummary(extraction.extractedData),
        missingNote,
        "",
        "Status: DRAFT (unconfirmed). Review and confirm in your VoiceDoc dashboard.",
      ]
        .filter((line, idx, arr) => !(line === "" && arr[idx - 1] === ""))
        .join("\n"),
      botToken,
      fetchFn,
    );
  } catch (error) {
    const reason =
      error instanceof Error
        ? error.message
        : "Could not process voice note.";
    await sendTelegramMessage(
      action.chatId,
      `Could not create draft from voice note: ${reason}`,
      botToken,
      fetchFn,
    );
  }

  return { ok: true, action: "voice" };
}