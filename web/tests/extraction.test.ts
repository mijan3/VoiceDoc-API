import { describe, expect, it, vi } from "vitest";
import {
  buildJsonSchemaFromFormDefinition,
  type FormJsonSchema,
} from "../src/lib/form-schema";
import {
  buildGeminiExtractionPrompt,
  DEFAULT_GEMINI_FLASH_MODEL,
  extractFieldsWithGemini,
  ExtractionError,
  parseGeminiResponseJson,
  sanitizeExtractedValues,
} from "../src/lib/extraction";

const SALES_SCHEMA: FormJsonSchema = {
  type: "object",
  title: "Daily Sales",
  required: ["customer_name", "product", "quantity", "unit_price"],
  properties: {
    customer_name: { type: "string", title: "Customer Name" },
    product: { type: "string", title: "Product" },
    quantity: { type: "integer", title: "Quantity", minimum: 1 },
    unit_price: { type: "number", title: "Unit Price", minimum: 0 },
    payment_status: {
      type: "string",
      title: "Payment Status",
      enum: ["Paid", "Unpaid", "Unknown"],
    },
  },
};

const CUSTOM_DELIVERY_SCHEMA = buildJsonSchemaFromFormDefinition({
  title: "Delivery Log",
  fields: [
    { name: "area", label: "Location", type: "location", required: true },
    { name: "delivered", label: "Delivered", type: "boolean", required: true },
    { name: "delivery_date", label: "Delivery Date", type: "date", required: true },
  ],
});

describe("Gemini extraction prompt & response parsing", () => {
  it("builds a prompt listing all schema fields, constraints, and reference date", () => {
    const prompt = buildGeminiExtractionPrompt(
      "রহিম স্টোরকে ৫ বস্তা চাল ৩৪৫০ টাকায় বিক্রি করেছি, paid",
      SALES_SCHEMA,
      "2026-11-30",
    );

    expect(prompt).toContain("2026-11-30");
    expect(prompt).toContain('"customer_name"');
    expect(prompt).toContain('allowed_values=["Paid","Unpaid","Unknown"]');
    expect(prompt).toContain("min=1");
  });

  it("parses plain JSON and markdown-fenced JSON from Gemini candidates", () => {
    const plain = parseGeminiResponseJson({
      candidates: [
        {
          content: {
            parts: [
              {
                text: '{"customer_name":"Rahim Store","product":"Miniket Rice","quantity":5,"unit_price":3450,"payment_status":"Paid"}',
              },
            ],
          },
        },
      ],
    });
    expect(plain.customer_name).toBe("Rahim Store");

    const fenced = parseGeminiResponseJson({
      candidates: [
        {
          content: {
            parts: [
              {
                text: '```json\n{"customer_name":"রহিম স্টোর","quantity":5}\n```',
              },
            ],
          },
        },
      ],
    });
    expect(fenced.customer_name).toBe("রহিম স্টোর");
    expect(fenced.quantity).toBe(5);
  });

  it("throws 502 on empty or invalid JSON candidate output", () => {
    expect(() => parseGeminiResponseJson({ candidates: [] })).toThrowError(
      ExtractionError,
    );
    expect(() =>
      parseGeminiResponseJson({
        candidates: [{ content: { parts: [{ text: "not valid json" }] } }],
      }),
    ).toThrowError(ExtractionError);
  });
});

describe("sanitizeExtractedValues", () => {
  it("normalizes case-insensitive enums, numeric strings, dates, booleans, and locations", () => {
    const salesResult = sanitizeExtractedValues(SALES_SCHEMA, {
      customer_name: "  Karim Traders  ",
      product: "Soybean Oil 5L",
      quantity: "4",
      unit_price: "920.5",
      payment_status: "paid",
      hallucinated_key: "ignore me",
    });

    expect(salesResult.extractedData).toEqual({
      customer_name: "Karim Traders",
      product: "Soybean Oil 5L",
      quantity: 4,
      unit_price: 920.5,
      payment_status: "Paid",
    });
    expect(salesResult.missingRequired).toEqual([]);
    expect(salesResult.warnings).toEqual([]);

    const deliveryResult = sanitizeExtractedValues(CUSTOM_DELIVERY_SCHEMA, {
      area: "মিরপুর ১০, ঢাকা",
      delivered: true,
      delivery_date: "2026-11-30",
    });
    expect(deliveryResult.extractedData).toEqual({
      area: "মিরপুর ১০, ঢাকা",
      delivered: true,
      delivery_date: "2026-11-30",
    });
  });

  it("reports missing required fields and emits warnings for out-of-range or invalid values", () => {
    const result = sanitizeExtractedValues(SALES_SCHEMA, {
      customer_name: "Hasan",
      product: null,
      quantity: 0,
      unit_price: -50,
      payment_status: "bKash",
    });

    expect(result.extractedData).toEqual({ customer_name: "Hasan" });
    expect(result.missingRequired).toEqual([
      "product",
      "quantity",
      "unit_price",
    ]);
    expect(result.warnings).toHaveLength(3);
  });
});

describe("extractFieldsWithGemini", () => {
  it("rejects empty transcripts with 400 and missing API key with 500 without calling fetch", async () => {
    const fetchMock = vi.fn();

    await expect(
      extractFieldsWithGemini("   ", SALES_SCHEMA, {
        apiKey: "test-key",
        fetchFn: fetchMock as unknown as typeof fetch,
      }),
    ).rejects.toMatchObject({ status: 400 });

    await expect(
      extractFieldsWithGemini("Rahim 2 rice 100 taka", SALES_SCHEMA, {
        apiKey: "",
        fetchFn: fetchMock as unknown as typeof fetch,
      }),
    ).rejects.toMatchObject({ status: 500 });

    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("sends request to Gemini Flash and returns sanitized structured fields", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          candidates: [
            {
              content: {
                parts: [
                  {
                    text: JSON.stringify({
                      customer_name: "রহিম স্টোর",
                      product: "মিনিকেট চাল",
                      quantity: 5,
                      unit_price: 3450,
                      payment_status: "Paid",
                    }),
                  },
                ],
              },
            },
          ],
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      ),
    );

    const result = await extractFieldsWithGemini(
      "রহিম স্টোরকে ৫ বস্তা মিনিকেট চাল ৩৪৫০ টাকায় বিক্রি করেছি, paid",
      SALES_SCHEMA,
      {
        apiKey: "gemini_test_key",
        referenceDate: "2026-11-30",
        fetchFn: fetchMock as unknown as typeof fetch,
      },
    );

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toContain(`/${DEFAULT_GEMINI_FLASH_MODEL}:generateContent`);
    expect((init as RequestInit).headers).toMatchObject({
      "x-goog-api-key": "gemini_test_key",
    });
    expect(result.extractedData).toEqual({
      customer_name: "রহিম স্টোর",
      product: "মিনিকেট চাল",
      quantity: 5,
      unit_price: 3450,
      payment_status: "Paid",
    });
    expect(result.missingRequired).toEqual([]);
  });

  it("maps Gemini 429 rate-limit responses safely", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValue(new Response("quota exceeded", { status: 429 }));

    await expect(
      extractFieldsWithGemini("Customer Rahim 2 items 500 taka", SALES_SCHEMA, {
        apiKey: "gemini_test_key",
        fetchFn: fetchMock as unknown as typeof fetch,
      }),
    ).rejects.toMatchObject({ status: 429 });
  });
});