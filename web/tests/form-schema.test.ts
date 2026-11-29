import { describe, expect, it } from "vitest";
import {
  buildJsonSchemaFromFormDefinition,
  isFormJsonSchema,
  isValidIsoDate,
  parseFormDefinitionFromJsonSchema,
  slugifyFieldName,
  validateEntryAgainstSchema,
  validateFormDefinition,
  type FormDefinition,
  type FormJsonSchema,
} from "../src/lib/form-schema";

const ALL_TYPES_DEFINITION: FormDefinition = {
  title: "দৈনিক ডেলিভারি ও হিসাব (Daily Delivery)",
  fields: [
    { name: "customer_name", label: "ক্রেতার নাম", type: "text", required: true },
    { name: "box_count", label: "Box Count", type: "integer", required: true },
    { name: "total_bdt", label: "Total BDT", type: "number", required: true },
    { name: "delivered", label: "Delivered", type: "boolean", required: true },
    {
      name: "payment_method",
      label: "Payment Method",
      type: "enum",
      required: true,
      options: ["Cash", "bKash", "Nagad"],
    },
    { name: "delivery_date", label: "Delivery Date", type: "date", required: true },
    { name: "area", label: "Location / এলাকা", type: "location", required: false },
  ],
};

// Exact schema inserted by public.create_sales_form in 202610190001_week2_foundation.sql
const LEGACY_WEEK2_SALES_SCHEMA: FormJsonSchema = {
  type: "object",
  required: ["customer_name", "product", "quantity", "unit_price"],
  properties: {
    customer_name: { type: "string" },
    product: { type: "string" },
    quantity: { type: "integer", minimum: 1 },
    unit_price: { type: "number", minimum: 0 },
    payment_status: { enum: ["Paid", "Unpaid", "Unknown"] },
  },
};

describe("validateFormDefinition", () => {
  it("accepts a valid form with all 7 field types and Bangla/English Unicode text", () => {
    const result = validateFormDefinition(ALL_TYPES_DEFINITION);
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.title).toBe(ALL_TYPES_DEFINITION.title);
      expect(result.data.fields).toHaveLength(7);
    }
  });

  it("rejects blank titles and titles exceeding 80 characters", () => {
    const blank = validateFormDefinition({
      title: "   ",
      fields: [{ name: "note", label: "Note", type: "text", required: false }],
    });
    expect(blank.success).toBe(false);

    const tooLong = validateFormDefinition({
      title: "a".repeat(81),
      fields: [{ name: "note", label: "Note", type: "text", required: false }],
    });
    expect(tooLong.success).toBe(false);
  });

  it("rejects duplicate field names and duplicate labels", () => {
    const duplicateNames = validateFormDefinition({
      title: "Stock Check",
      fields: [
        { name: "item", label: "Item A", type: "text", required: true },
        { name: "item", label: "Item B", type: "text", required: false },
      ],
    });
    expect(duplicateNames.success).toBe(false);
    if (!duplicateNames.success) {
      expect(duplicateNames.errors.some((e) => e.message.includes("Duplicate field name"))).toBe(true);
    }

    const duplicateLabels = validateFormDefinition({
      title: "Stock Check",
      fields: [
        { name: "item_a", label: "Item", type: "text", required: true },
        { name: "item_b", label: "item", type: "text", required: false },
      ],
    });
    expect(duplicateLabels.success).toBe(false);
  });

  it("validates enumeration choices strictly", () => {
    const tooFew = validateFormDefinition({
      title: "Delivery",
      fields: [
        { name: "status", label: "Status", type: "enum", required: true, options: ["OnlyOne"] },
      ],
    });
    expect(tooFew.success).toBe(false);

    const duplicateChoice = validateFormDefinition({
      title: "Delivery",
      fields: [
        { name: "status", label: "Status", type: "enum", required: true, options: ["Paid", "paid"] },
      ],
    });
    expect(duplicateChoice.success).toBe(false);

    const choicesOnText = validateFormDefinition({
      title: "Delivery",
      fields: [
        { name: "note", label: "Note", type: "text", required: false, options: ["A", "B"] },
      ],
    });
    expect(choicesOnText.success).toBe(false);
  });
});

describe("JSON Schema round-trip & helpers", () => {
  it("builds a versioned JSON Schema and parses it back in exact field order", () => {
    const schema = buildJsonSchemaFromFormDefinition(ALL_TYPES_DEFINITION);
    expect(isFormJsonSchema(schema)).toBe(true);
    expect(schema.additionalProperties).toBe(false);
    expect(schema["x-field-order"]).toEqual(ALL_TYPES_DEFINITION.fields.map((f) => f.name));
    expect(schema.properties.area["x-field-type"]).toBe("location");
    expect(schema.properties.delivery_date.format).toBe("date");

    const parsed = parseFormDefinitionFromJsonSchema(schema);
    expect(parsed).toEqual(ALL_TYPES_DEFINITION);
  });

  it("slugifies English, Banglish, and Bangla labels safely", () => {
    expect(slugifyFieldName("Customer Name")).toBe("customer_name");
    expect(slugifyFieldName("1st Payment (BDT)")).toBe("f_1st_payment_bdt");
    expect(slugifyFieldName("ক্রেতার নাম", 3)).toBe("field_3");
  });

  it("validates real calendar dates", () => {
    expect(isValidIsoDate("2026-11-29")).toBe(true);
    expect(isValidIsoDate("2024-02-29")).toBe(true);
    expect(isValidIsoDate("2026-02-29")).toBe(false);
    expect(isValidIsoDate("2026-02-30")).toBe(false);
    expect(isValidIsoDate("29-11-2026")).toBe(false);
  });
});

describe("validateEntryAgainstSchema", () => {
  const customSchema = buildJsonSchemaFromFormDefinition(ALL_TYPES_DEFINITION);

  it("accepts a valid entry covering all 7 field types with Bangla and Banglish values", () => {
    const result = validateEntryAgainstSchema(customSchema, {
      customer_name: "রহিম স্টোর (Rahim Store)",
      box_count: 5,
      total_bdt: 1250.5,
      delivered: true,
      payment_method: "bKash",
      delivery_date: "2026-11-29",
      area: "মিরপুর ১০, ঢাকা",
    });

    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data).toEqual({
        customer_name: "রহিম স্টোর (Rahim Store)",
        box_count: 5,
        total_bdt: 1250.5,
        delivered: true,
        payment_method: "bKash",
        delivery_date: "2026-11-29",
        area: "মিরপুর ১০, ঢাকা",
      });
    }
  });

  it("allows optional fields to be omitted while rejecting missing required fields", () => {
    const omittedOptional = validateEntryAgainstSchema(customSchema, {
      customer_name: "Karim",
      box_count: 2,
      total_bdt: 400,
      delivered: false,
      payment_method: "Cash",
      delivery_date: "2026-11-29",
    });
    expect(omittedOptional.success).toBe(true);

    const missingRequired = validateEntryAgainstSchema(customSchema, {
      customer_name: "   ",
      box_count: 2,
      total_bdt: 400,
      delivered: false,
      payment_method: "Cash",
      delivery_date: "2026-11-29",
    });
    expect(missingRequired.success).toBe(false);
    if (!missingRequired.success) {
      expect(missingRequired.errors[0].field).toBe("customer_name");
    }
  });

  it("rejects wrong field types, invalid dates, invalid choices, and unknown keys", () => {
    const result = validateEntryAgainstSchema(customSchema, {
      customer_name: "Karim",
      box_count: 2.5,
      total_bdt: "400",
      delivered: "yes",
      payment_method: "Rocket",
      delivery_date: "2026-02-30",
      extra_field: "not allowed",
    });

    expect(result.success).toBe(false);
    if (!result.success) {
      const errorFields = result.errors.map((e) => e.field);
      expect(errorFields).toContain("box_count");
      expect(errorFields).toContain("total_bdt");
      expect(errorFields).toContain("delivered");
      expect(errorFields).toContain("payment_method");
      expect(errorFields).toContain("delivery_date");
      expect(errorFields).toContain("extra_field");
    }
  });

  it("preserves full compatibility with the Week 2 fixed sales form schema", () => {
    const parsedLegacy = parseFormDefinitionFromJsonSchema(
      LEGACY_WEEK2_SALES_SCHEMA,
      "Daily Sales",
    );
    expect(parsedLegacy.title).toBe("Daily Sales");
    expect(parsedLegacy.fields.find((f) => f.name === "payment_status")).toEqual({
      name: "payment_status",
      label: "Payment Status",
      type: "enum",
      required: false,
      options: ["Paid", "Unpaid", "Unknown"],
    });

    const validSales = validateEntryAgainstSchema(LEGACY_WEEK2_SALES_SCHEMA, {
      customer_name: "Hasan Traders",
      product: "Miniket Rice 50kg",
      quantity: 3,
      unit_price: 3450,
      payment_status: "Paid",
    });
    expect(validSales.success).toBe(true);

    const invalidBounds = validateEntryAgainstSchema(LEGACY_WEEK2_SALES_SCHEMA, {
      customer_name: "Hasan Traders",
      product: "Miniket Rice 50kg",
      quantity: 0,
      unit_price: -10,
      payment_status: "InvalidChoice",
    });
    expect(invalidBounds.success).toBe(false);
    if (!invalidBounds.success) {
      const fields = invalidBounds.errors.map((e) => e.field);
      expect(fields).toContain("quantity");
      expect(fields).toContain("unit_price");
      expect(fields).toContain("payment_status");
    }
  });
});