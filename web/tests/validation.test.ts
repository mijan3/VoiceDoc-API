import { describe, expect, it } from "vitest";
import { createFormSchema, draftSchema, isSameOrigin, salesSchema, objectPathSchema } from "../src/lib/validation";
const sale = { customer_name: "Rahim", product: "Notebook", quantity: 2, unit_price: 50 };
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
});
