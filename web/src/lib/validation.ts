import { z } from "zod";

export const titleSchema = z.string().trim().min(1).max(80);

export const uuidSchema = z.string().uuid();

export const salesSchema = z
  .object({
    customer_name: z.string().trim().min(1).max(120),
    product: z.string().trim().min(1).max(120),
    quantity: z.number().int().positive(),
    unit_price: z.number().finite().nonnegative(),
    payment_status: z
      .enum(["Paid", "Unpaid", "Unknown"])
      .default("Unknown"),
  })
  .strict();

export const createFormSchema = z
  .object({
    title: titleSchema,
  })
  .strict();

export const draftSchema = z
  .object({
    form_version_id: uuidSchema,
    data: salesSchema,
  })
  .strict();

export const entryDraftEnvelopeSchema = z
  .object({
    form_version_id: uuidSchema,
    data: z.record(z.string(), z.unknown()),
  })
  .strict();

export const confirmEntryRequestSchema = z
  .object({
    data: z.record(z.string(), z.unknown()).optional(),
  })
  .strict();

export const objectPathSchema = z
  .string()
  .max(200)
  .regex(
    /^[0-9a-f-]{36}\/[0-9a-f-]{36}\.(wav|mp3|ogg|webm)$/i,
  );

export const transcribeRequestSchema = z
  .object({
    path: objectPathSchema,
    language: z.enum(["auto", "bn", "en"]).default("auto"),
  })
  .strict();

export const extractRequestSchema = z
  .object({
    form_version_id: uuidSchema,
    transcript: z.string().trim().min(1).max(4000),
    reference_date: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/)
      .optional(),
  })
  .strict();

export const telegramFormVersionPayloadSchema = z
  .object({
    form_version_id: uuidSchema,
  })
  .strict();

export function isSameOrigin(
  origin: string | null,
  allowed: string,
) {
  return origin === new URL(allowed).origin;
}