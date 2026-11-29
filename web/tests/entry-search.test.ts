import { describe, expect, it } from "vitest";
import {
  confirmedEntriesToCsv,
  filterConfirmedEntries,
  searchEntriesQuerySchema,
  type SearchableEntryRecord,
  type VersionMetadata,
} from "../src/lib/entry-search";

const FORM_SALES_ID = "11111111-1111-4111-8111-111111111111";
const FORM_DELIVERY_ID = "22222222-2222-4222-8222-222222222222";
const VER_SALES_V1 = "33333333-3333-4333-8333-333333333333";
const VER_DELIVERY_V1 = "44444444-4444-4444-8444-444444444444";

const VERSION_MAP = new Map<string, VersionMetadata>([
  [VER_SALES_V1, { formId: FORM_SALES_ID, formTitle: "দৈনিক বিক্রয়", version: 1 }],
  [VER_DELIVERY_V1, { formId: FORM_DELIVERY_ID, formTitle: "Delivery Log", version: 1 }],
]);

const SAMPLE_ENTRIES: SearchableEntryRecord[] = [
  {
    id: "e-draft-1",
    form_version_id: VER_SALES_V1,
    status: "draft",
    data: { customer_name: "রহিম স্টোর", product: "মিনিকেট চাল", quantity: 5 },
    confirmed_at: null,
    created_at: "2026-11-29T10:00:00.000Z",
  },
  {
    id: "e-conf-1",
    form_version_id: VER_SALES_V1,
    status: "confirmed",
    data: {
      customer_name: "রহিম স্টোর",
      product: "মিনিকেট চাল",
      quantity: 5,
      unit_price: 3450,
      payment_status: "Paid",
    },
    confirmed_at: "2026-11-29T12:30:00.000Z",
    created_at: "2026-11-29T12:00:00.000Z",
  },
  {
    id: "e-conf-2",
    form_version_id: VER_DELIVERY_V1,
    status: "confirmed",
    data: {
      area: "Mirpur 10, Dhaka",
      driver: "Karim",
      delivered: true,
    },
    confirmed_at: "2026-11-30T09:15:00.000Z",
    created_at: "2026-11-30T09:00:00.000Z",
  },
];

describe("searchEntriesQuerySchema", () => {
  it("applies default limit and accepts valid Bangla/English query parameters", () => {
    const parsed = searchEntriesQuerySchema.parse({
      q: "  রহিম চাল  ",
      form_id: FORM_SALES_ID,
      from: "2026-11-01",
      to: "2026-11-30",
    });

    expect(parsed).toEqual({
      q: "রহিম চাল",
      form_id: FORM_SALES_ID,
      from: "2026-11-01",
      to: "2026-11-30",
      limit: 50,
    });
  });

  it("rejects inverted date ranges and invalid UUIDs", () => {
    expect(
      searchEntriesQuerySchema.safeParse({
        from: "2026-11-30",
        to: "2026-11-01",
      }).success,
    ).toBe(false);

    expect(
      searchEntriesQuerySchema.safeParse({ form_id: "not-a-uuid" }).success,
    ).toBe(false);
  });
});

describe("filterConfirmedEntries", () => {
  it("never returns draft entries even when their fields match the query", () => {
    const query = searchEntriesQuerySchema.parse({ q: "রহিম" });
    const result = filterConfirmedEntries(SAMPLE_ENTRIES, query, VERSION_MAP);

    expect(result.total).toBe(1);
    expect(result.entries.map((e) => e.id)).toEqual(["e-conf-1"]);
    expect(result.entries[0].status).toBe("confirmed");
    expect(result.summary.by_form).toEqual([
      { form_title: "দৈনিক বিক্রয়", count: 1 },
    ]);
  });

  it("supports multi-term Bangla, English, and form-title search plus date and form filters", () => {
    const banglaMultiTerm = filterConfirmedEntries(
      SAMPLE_ENTRIES,
      searchEntriesQuerySchema.parse({ q: "রহিম 3450" }),
      VERSION_MAP,
    );
    expect(banglaMultiTerm.entries.map((e) => e.id)).toEqual(["e-conf-1"]);

    const byDateAndForm = filterConfirmedEntries(
      SAMPLE_ENTRIES,
      searchEntriesQuerySchema.parse({
        form_id: FORM_DELIVERY_ID,
        from: "2026-11-30",
        to: "2026-11-30",
      }),
      VERSION_MAP,
    );
    expect(byDateAndForm.entries.map((e) => e.id)).toEqual(["e-conf-2"]);
  });

  it("exports confirmed entries to UTF-8 BOM CSV with proper escaping", () => {
    const { entries } = filterConfirmedEntries(
      SAMPLE_ENTRIES,
      searchEntriesQuerySchema.parse({}),
      VERSION_MAP,
    );

    const csv = confirmedEntriesToCsv(entries);
    expect(csv.startsWith("\uFEFFentry_id,form_title,version,confirmed_at")).toBe(true);
    expect(csv).toContain("রহিম স্টোর");
    expect(csv).toContain('"Mirpur 10, Dhaka"');
  });
});