import { describe, expect, it } from "vitest";
import {
  confirmEntryRequestSchema,
  createFormSchema,
  draftSchema,
  extractRequestSchema,
  isSameOrigin,
  objectPathSchema,
  salesSchema,
  transcribeRequestSchema,
} from "../src/lib/validation";

const sale = { customer_name: "Rahim", product: "Notebook", quantity: 2, unit_price: 50 };
const validPath = "11111111-1111-4111-8111-111111111111/22222222-2222-4222-8222-222222222222.webm";
const validVersionId = "33333333-3333-4333-8333-333333333333";

describe("Sales validation", () => {
  it("defaults absent payment information to Unknown", () => expect(salesSchema.parse(sale).payment_status).toBe("Unknown"));
  it("accepts zero price", () => expect(salesSchema.safeParse({ ...sale, unit_price: 0 }).success).toBe(true));
  it.each([-1, 0, 1.5])("rejects quantity %s", quantity => expect(salesSchema.safeParse({ ...sale, quantity }).success).toBe(false));
  it("rejects missing price", () => expect(salesSchema.safeParse({ customer_name: "A", product: "B", quantity: 2 }).success).toBe(false));
  it("rejects blank customer", () => expect(salesSchema.safeParse({ ...sale, customer_name: "  " }).success).toBe(false));
  it("rejects non-finite price", () => expect(salesSchema.safeParse({ ...sale, unit_price: Infinity }).success).toBe(false));
  it("rejects client-supplied ownership", () => expect(createFormSchema.safeParse({ title: "Sales", owner_id: "forged" }).success).toBe(false));
  it("rejects empty title", () => expect(createFormSchema.safeParse({ title: " " }).success).toBe(false));
  it("rejects invalid form version", () => expect(draftSchema.safeParse({ form_version_id: "wrong", data: sale }).success).toBe(false));
});

describe("Request boundaries", () => {
  it("accepts exact configured origin", () => expect(isSameOrigin("http://localhost:3000", "http://localhost:3000")).toBe(true));
  it("rejects foreign origin", () => expect(isSameOrigin("https://evil.example", "http://localhost:3000")).toBe(false));
  it("rejects missing origin", () => expect(isSameOrigin(null, "http://localhost:3000")).toBe(false));
  it("rejects traversal paths", () => expect(objectPathSchema.safeParse("../other.wav").success).toBe(false));
  it("defaults transcription language to auto for a valid private audio path", () => {
    expect(transcribeRequestSchema.parse({ path: validPath })).toEqual({
      path: validPath,
      language: "auto",
    });
  });
  it("rejects unsupported transcription languages and unknown fields", () => {
    expect(transcribeRequestSchema.safeParse({ path: validPath, language: "es" }).success).toBe(false);
    expect(transcribeRequestSchema.safeParse({ path: validPath, owner_id: "forged" }).success).toBe(false);
  });
  it("validates Gemini extraction request payloads", () => {
    expect(
      extractRequestSchema.parse({
        form_version_id: validVersionId,
        transcript: "  Rahim 2 items 500 taka  ",
        reference_date: "2026-11-30",
      }),
    ).toEqual({
      form_version_id: validVersionId,
      transcript: "Rahim 2 items 500 taka",
      reference_date: "2026-11-30",
    });
    expect(
      extractRequestSchema.safeParse({
        form_version_id: validVersionId,
        transcript: "   ",
      }).success,
    ).toBe(false);
  });
  it("validates confirmation request payloads and rejects unknown keys", () => {
    expect(confirmEntryRequestSchema.parse({})).toEqual({});
    expect(confirmEntryRequestSchema.parse({ data: sale })).toEqual({ data: sale });
    expect(
      confirmEntryRequestSchema.safeParse({ data: sale, status: "confirmed" }).success,
    ).toBe(false);
  });
});