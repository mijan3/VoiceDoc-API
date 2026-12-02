import { describe, expect, it, vi } from "vitest";
import type { FormJsonSchema } from "../src/lib/form-schema";
import {
  handleTelegramWebhookUpdate,
  parseTelegramUpdate,
  verifyTelegramWebhookSecret,
  type TelegramWebhookStore,
} from "../src/lib/telegram";

const SALES_SCHEMA: FormJsonSchema = {
  type: "object",
  title: "Daily Sales",
  required: ["customer_name", "product", "quantity", "unit_price"],
  properties: {
    customer_name: { type: "string", title: "Customer Name" },
    product: { type: "string", title: "Product" },
    quantity: { type: "integer", title: "Quantity", minimum: 1 },
    unit_price: { type: "number", title: "Unit Price", minimum: 0 },
  },
};

describe("Telegram webhook security & command parsing", () => {
  it("verifies X-Telegram-Bot-Api-Secret-Token in constant time", () => {
    expect(verifyTelegramWebhookSecret("secret-123", "secret-123")).toBe(true);
    expect(verifyTelegramWebhookSecret("secret-124", "secret-123")).toBe(false);
    expect(verifyTelegramWebhookSecret(null, "secret-123")).toBe(false);
    expect(verifyTelegramWebhookSecret("secret-123", "")).toBe(false);
  });

  it("parses /start CODE, /link CODE, /status, voice, and non-message updates", () => {
    expect(
      parseTelegramUpdate({
        update_id: 1,
        message: {
          message_id: 10,
          chat: { id: 987654321, type: "private", username: "rahim_bd" },
          text: "/start abcd2345",
        },
      }),
    ).toEqual({
      kind: "link",
      chatId: 987654321,
      username: "rahim_bd",
      code: "ABCD2345",
    });

    expect(
      parseTelegramUpdate({
        update_id: 2,
        message: {
          message_id: 11,
          chat: { id: 987654321, type: "private" },
          text: "/link@VoiceDocBot ZXCV6789",
        },
      }),
    ).toEqual({
      kind: "link",
      chatId: 987654321,
      username: null,
      code: "ZXCV6789",
    });

    expect(
      parseTelegramUpdate({
        update_id: 3,
        message: {
          message_id: 12,
          chat: { id: 987654321, type: "private" },
          voice: {
            file_id: "AwACAgUAAxkBAA",
            duration: 4,
            mime_type: "audio/ogg",
            file_size: 18420,
          },
        },
      }),
    ).toEqual({
      kind: "voice",
      chatId: 987654321,
      fileId: "AwACAgUAAxkBAA",
      fileSize: 18420,
      mimeType: "audio/ogg",
    });

    expect(parseTelegramUpdate({ update_id: 4 })).toEqual({ kind: "ignore" });
  });
});

describe("handleTelegramWebhookUpdate", () => {
  it("links a chat account via valid one-time code and replies with active form", async () => {
    const store: TelegramWebhookStore = {
      consumeLinkCode: vi.fn().mockResolvedValue({
        linked: true,
        formTitle: "দৈনিক বিক্রয়",
        version: 2,
      }),
      getChatContext: vi.fn(),
      createDraftEntry: vi.fn(),
    };
    const fetchMock = vi
      .fn()
      .mockResolvedValue(
        new Response(JSON.stringify({ ok: true }), { status: 200 }),
      );

    const result = await handleTelegramWebhookUpdate(
      {
        update_id: 100,
        message: {
          message_id: 20,
          chat: { id: 555123, type: "private", username: "shopkeeper" },
          text: "/link ABCD2345",
        },
      },
      store,
      {
        botToken: "123456:TEST_TOKEN",
        fetchFn: fetchMock as unknown as typeof fetch,
      },
    );

    expect(result).toEqual({ ok: true, action: "link" });
    expect(store.consumeLinkCode).toHaveBeenCalledWith(
      "ABCD2345",
      555123,
      "shopkeeper",
    );
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [, init] = fetchMock.mock.calls[0];
    expect(String((init as RequestInit).body)).toContain("দৈনিক বিক্রয় (v2)");
  });

  it("downloads voice note, transcribes, extracts fields, and creates an unconfirmed draft", async () => {
    const store: TelegramWebhookStore = {
      consumeLinkCode: vi.fn(),
      getChatContext: vi.fn().mockResolvedValue({
        formVersionId: "33333333-3333-4333-8333-333333333333",
        formTitle: "Daily Sales",
        version: 1,
        schemaJson: SALES_SCHEMA,
      }),
      createDraftEntry: vi.fn().mockResolvedValue({
        id: "aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee",
        status: "draft",
      }),
    };

    const fetchMock = vi.fn(
      async (input: RequestInfo | URL, init?: RequestInit) => {
        void init;
        const url = String(input);
        if (url.includes("/getFile?")) {
          return new Response(
            JSON.stringify({
              ok: true,
              result: { file_path: "voice/file_1.ogg", file_size: 1024 },
            }),
            { status: 200 },
          );
        }
        if (url.includes("/file/bot123456:TEST_TOKEN/voice/file_1.ogg")) {
          return new Response(new Uint8Array([0x4f, 0x67, 0x67, 0x53]), {
            status: 200,
          });
        }
        return new Response(JSON.stringify({ ok: true }), { status: 200 });
      },
    );

    const transcribeMock = vi.fn().mockResolvedValue({
      text: "রহিম স্টোরকে ৩ বস্তা চাল ২৪০০ টাকায় বিক্রি করেছি",
      model: "whisper-large-v3-turbo",
      language: "bn",
      duration: 3.2,
    });

    const extractMock = vi.fn().mockResolvedValue({
      extractedData: {
        customer_name: "রহিম স্টোর",
        product: "চাল",
        quantity: 3,
        unit_price: 2400,
      },
      missingRequired: [],
      warnings: [],
      model: "gemini-2.5-flash",
    });

    const result = await handleTelegramWebhookUpdate(
      {
        update_id: 101,
        message: {
          message_id: 21,
          chat: { id: 555123, type: "private" },
          voice: {
            file_id: "VOICE_FILE_ID",
            mime_type: "audio/ogg",
            file_size: 1024,
          },
        },
      },
      store,
      {
        botToken: "123456:TEST_TOKEN",
        fetchFn: fetchMock as unknown as typeof fetch,
        transcribeFn: transcribeMock,
        extractFn: extractMock,
      },
    );

    expect(result).toEqual({ ok: true, action: "voice" });
    expect(store.createDraftEntry).toHaveBeenCalledWith(
      555123,
      "33333333-3333-4333-8333-333333333333",
      {
        customer_name: "রহিম স্টোর",
        product: "চাল",
        quantity: 3,
        unit_price: 2400,
      },
    );
    const sendCall = fetchMock.mock.calls.find(([url]) =>
      String(url).includes("/sendMessage"),
    );
    expect(sendCall).toBeDefined();
    expect(String(sendCall?.[1]?.body)).toContain(
      "Status: DRAFT (unconfirmed)",
    );
  });
});