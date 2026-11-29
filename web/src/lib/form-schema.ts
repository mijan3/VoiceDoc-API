import { z } from "zod";

export const FIELD_TYPES = [
  "text",
  "integer",
  "number",
  "boolean",
  "enum",
  "date",
  "location",
] as const;

export type FormFieldType = (typeof FIELD_TYPES)[number];

export interface FormFieldDefinition {
  name: string;
  label: string;
  type: FormFieldType;
  required: boolean;
  options?: string[];
  description?: string;
}

export interface FormDefinition {
  title: string;
  fields: FormFieldDefinition[];
}

export interface JsonSchemaProperty {
  type?: "string" | "integer" | "number" | "boolean";
  title?: string;
  description?: string;
  enum?: string[];
  format?: "date";
  minimum?: number;
  maximum?: number;
  "x-field-type"?: FormFieldType;
}

export interface FormJsonSchema {
  $schema?: string;
  type: "object";
  title?: string;
  properties: Record<string, JsonSchemaProperty>;
  required?: string[];
  additionalProperties?: boolean;
  "x-field-order"?: string[];
}

export interface ValidationIssue {
  field: string;
  message: string;
}

export type ValidationResult<T> =
  | { success: true; data: T }
  | { success: false; errors: ValidationIssue[] };

export const MAX_FORM_TITLE_LENGTH = 80;

const FIELD_NAME_REGEX = /^[a-z][a-z0-9_]{0,63}$/;
const ISO_DATE_REGEX = /^(\d{4})-(\d{2})-(\d{2})$/;

export const FIXED_SALES_FORM_DEFINITION: FormDefinition = {
  title: "Sales Entry",
  fields: [
    {
      name: "customer_name",
      label: "Customer Name",
      type: "text",
      required: true,
    },
    {
      name: "product",
      label: "Product",
      type: "text",
      required: true,
    },
    {
      name: "quantity",
      label: "Quantity",
      type: "integer",
      required: true,
    },
    {
      name: "unit_price",
      label: "Unit Price",
      type: "number",
      required: true,
    },
    {
      name: "payment_status",
      label: "Payment Status",
      type: "enum",
      required: false,
      options: ["Paid", "Unpaid", "Unknown"],
    },
  ],
};

/**
 * Generates a machine-safe field key from an English, Banglish, or Bangla label.
 * Falls back to `field_<index>` when the label contains only non-ASCII characters.
 */
export function slugifyFieldName(label: string, fallbackIndex = 1): string {
  const normalized = label
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");

  if (!normalized) {
    return `field_${fallbackIndex}`;
  }

  const prefixed = /^[a-z]/.test(normalized) ? normalized : `f_${normalized}`;
  return prefixed.slice(0, 64);
}

/**
 * Validates that a string is both `YYYY-MM-DD` and a real calendar date
 * (rejects values such as `2026-02-30` or `2026-13-01`).
 */
export function isValidIsoDate(value: string): boolean {
  const match = ISO_DATE_REGEX.exec(value);
  if (!match) {
    return false;
  }

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);

  if (month < 1 || month > 12 || day < 1 || day > 31) {
    return false;
  }

  const parsed = new Date(Date.UTC(year, month - 1, day));
  return (
    parsed.getUTCFullYear() === year &&
    parsed.getUTCMonth() === month - 1 &&
    parsed.getUTCDate() === day
  );
}

/**
 * Runtime type guard for `form_versions.schema_json` loaded from Supabase JSONB.
 */
export function isFormJsonSchema(value: unknown): value is FormJsonSchema {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return false;
  }

  const candidate = value as Record<string, unknown>;
  if (candidate.type !== "object") {
    return false;
  }

  if (
    typeof candidate.properties !== "object" ||
    candidate.properties === null ||
    Array.isArray(candidate.properties)
  ) {
    return false;
  }

  return true;
}

const formFieldSchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(1, "Field name is required.")
      .max(64, "Field name must be 64 characters or fewer.")
      .regex(
        FIELD_NAME_REGEX,
        "Field name must start with a lowercase letter and use only lowercase letters, numbers, and underscores.",
      ),
    label: z
      .string()
      .trim()
      .min(1, "Field label is required.")
      .max(100, "Field label must be 100 characters or fewer."),
    type: z.enum(FIELD_TYPES),
    required: z.boolean().default(false),
    options: z.array(z.string().trim()).optional(),
    description: z.string().trim().max(240).optional(),
  })
  .superRefine((field, ctx) => {
    if (field.type === "enum") {
      const cleaned = (field.options ?? []).filter((opt) => opt.length > 0);
      if (cleaned.length < 2) {
        ctx.addIssue({
          code: "custom" as const,
          path: ["options"],
          message: "Enumeration fields must have at least 2 non-empty choices.",
        });
        return;
      }

      const seen = new Set<string>();
      for (const option of cleaned) {
        const key = option.toLocaleLowerCase();
        if (seen.has(key)) {
          ctx.addIssue({
            code: "custom" as const,
            path: ["options"],
            message: `Duplicate choice "${option}" is not allowed.`,
          });
          break;
        }
        seen.add(key);
      }
    } else if (field.options && field.options.length > 0) {
      ctx.addIssue({
        code: "custom" as const,
        path: ["options"],
        message: "Choices are only allowed for enumeration fields.",
      });
    }
  });

export const formDefinitionSchema = z
  .object({
    title: z
      .string()
      .trim()
      .min(1, "Form title is required.")
      .max(
        MAX_FORM_TITLE_LENGTH,
        `Form title must be ${MAX_FORM_TITLE_LENGTH} characters or fewer.`,
      ),
    fields: z
      .array(formFieldSchema)
      .min(1, "At least one field is required.")
      .max(50, "A form cannot exceed 50 fields."),
  })
  .superRefine((form, ctx) => {
    const seenNames = new Set<string>();
    const seenLabels = new Set<string>();

    form.fields.forEach((field, index) => {
      const normalizedName = field.name.toLowerCase();
      if (seenNames.has(normalizedName)) {
        ctx.addIssue({
          code: "custom" as const,
          path: ["fields", index, "name"],
          message: `Duplicate field name "${field.name}".`,
        });
      } else {
        seenNames.add(normalizedName);
      }

      const normalizedLabel = field.label.toLocaleLowerCase();
      if (seenLabels.has(normalizedLabel)) {
        ctx.addIssue({
          code: "custom" as const,
          path: ["fields", index, "label"],
          message: `Duplicate field label "${field.label}".`,
        });
      } else {
        seenLabels.add(normalizedLabel);
      }
    });
  });

export function validateFormDefinition(
  input: unknown,
): ValidationResult<FormDefinition> {
  const result = formDefinitionSchema.safeParse(input);
  if (!result.success) {
    return {
      success: false,
      errors: result.error.issues.map((issue) => ({
        field: issue.path.map(String).join(".") || "form",
        message: issue.message,
      })),
    };
  }

  const normalizedFields: FormFieldDefinition[] = result.data.fields.map(
    (field) => {
      const base: FormFieldDefinition = {
        name: field.name,
        label: field.label,
        type: field.type,
        required: field.required,
      };

      if (field.type === "enum" && field.options) {
        base.options = field.options.filter((opt) => opt.length > 0);
      }

      if (field.description && field.description.length > 0) {
        base.description = field.description;
      }

      return base;
    },
  );

  return {
    success: true,
    data: {
      title: result.data.title,
      fields: normalizedFields,
    },
  };
}

/**
 * Converts a validated FormDefinition into a JSON Schema suitable for
 * storage in `form_versions.schema_json`.
 */
export function buildJsonSchemaFromFormDefinition(
  definition: FormDefinition,
): FormJsonSchema {
  const properties: Record<string, JsonSchemaProperty> = {};
  const required: string[] = [];
  const fieldOrder: string[] = [];

  for (const field of definition.fields) {
    fieldOrder.push(field.name);
    if (field.required) {
      required.push(field.name);
    }

    const baseProperty: JsonSchemaProperty = {
      type: mapFieldTypeToJsonType(field.type),
      title: field.label,
      "x-field-type": field.type,
    };

    if (field.description) {
      baseProperty.description = field.description;
    }

    if (field.type === "enum" && field.options) {
      baseProperty.enum = [...field.options];
    }

    if (field.type === "date") {
      baseProperty.format = "date";
    }

    properties[field.name] = baseProperty;
  }

  return {
    $schema: "https://json-schema.org/draft/2020-12/schema",
    type: "object",
    title: definition.title,
    properties,
    required,
    additionalProperties: false,
    "x-field-order": fieldOrder,
  };
}

/**
 * Converts a stored `form_versions.schema_json` (including Week 2 legacy sales
 * form schemas) into an editable FormDefinition for the UI builder and dynamic
 * entry form.
 */
export function parseFormDefinitionFromJsonSchema(
  schema: FormJsonSchema,
  fallbackTitle = "Untitled Form",
): FormDefinition {
  const requiredSet = new Set(schema.required ?? []);
  const orderedKeys =
    Array.isArray(schema["x-field-order"]) && schema["x-field-order"].length > 0
      ? schema["x-field-order"].filter((key) =>
          Object.prototype.hasOwnProperty.call(schema.properties, key),
        )
      : Object.keys(schema.properties);

  const fields: FormFieldDefinition[] = orderedKeys.map((name) => {
    const prop = schema.properties[name];
    const fieldType = inferFieldType(prop);

    const field: FormFieldDefinition = {
      name,
      label: prop.title || humanizeFieldName(name),
      type: fieldType,
      required: requiredSet.has(name),
    };

    if (fieldType === "enum" && Array.isArray(prop.enum)) {
      field.options = [...prop.enum];
    }

    if (prop.description) {
      field.description = prop.description;
    }

    return field;
  });

  return {
    title: schema.title?.trim() || fallbackTitle,
    fields,
  };
}

/**
 * Validates an entry payload server-side against a stored `FormJsonSchema`.
 * Rejects unknown fields, missing required values, wrong types, range
 * violations (`minimum`/`maximum`), invalid dates, and invalid enum choices.
 */
export function validateEntryAgainstSchema(
  schema: FormJsonSchema,
  payload: unknown,
): ValidationResult<Record<string, string | number | boolean>> {
  if (typeof payload !== "object" || payload === null || Array.isArray(payload)) {
    return {
      success: false,
      errors: [{ field: "data", message: "Entry data must be a JSON object." }],
    };
  }

  const record = payload as Record<string, unknown>;
  const errors: ValidationIssue[] = [];
  const sanitized: Record<string, string | number | boolean> = {};
  const requiredSet = new Set(schema.required ?? []);

  for (const key of Object.keys(record)) {
    if (!Object.prototype.hasOwnProperty.call(schema.properties, key)) {
      errors.push({
        field: key,
        message: `Unknown field "${key}" is not defined in this form version.`,
      });
    }
  }

  for (const [name, prop] of Object.entries(schema.properties)) {
    const rawValue = record[name];
    const isRequired = requiredSet.has(name);
    const fieldType = inferFieldType(prop);
    const label = prop.title || humanizeFieldName(name);

    const isEmpty =
      rawValue === undefined ||
      rawValue === null ||
      (typeof rawValue === "string" && rawValue.trim() === "");

    if (isEmpty) {
      if (isRequired) {
        errors.push({
          field: name,
          message: `${label} is required.`,
        });
      }
      continue;
    }

    switch (fieldType) {
      case "text":
      case "location": {
        if (typeof rawValue !== "string") {
          errors.push({
            field: name,
            message: `${label} must be text.`,
          });
          break;
        }
        sanitized[name] = rawValue.trim();
        break;
      }

      case "integer": {
        if (
          typeof rawValue !== "number" ||
          !Number.isInteger(rawValue) ||
          !Number.isSafeInteger(rawValue)
        ) {
          errors.push({
            field: name,
            message: `${label} must be a whole number.`,
          });
          break;
        }
        if (typeof prop.minimum === "number" && rawValue < prop.minimum) {
          errors.push({
            field: name,
            message: `${label} must be at least ${prop.minimum}.`,
          });
          break;
        }
        if (typeof prop.maximum === "number" && rawValue > prop.maximum) {
          errors.push({
            field: name,
            message: `${label} must be at most ${prop.maximum}.`,
          });
          break;
        }
        sanitized[name] = rawValue;
        break;
      }

      case "number": {
        if (typeof rawValue !== "number" || !Number.isFinite(rawValue)) {
          errors.push({
            field: name,
            message: `${label} must be a valid number.`,
          });
          break;
        }
        if (typeof prop.minimum === "number" && rawValue < prop.minimum) {
          errors.push({
            field: name,
            message: `${label} must be at least ${prop.minimum}.`,
          });
          break;
        }
        if (typeof prop.maximum === "number" && rawValue > prop.maximum) {
          errors.push({
            field: name,
            message: `${label} must be at most ${prop.maximum}.`,
          });
          break;
        }
        sanitized[name] = rawValue;
        break;
      }

      case "boolean": {
        if (typeof rawValue !== "boolean") {
          errors.push({
            field: name,
            message: `${label} must be true or false.`,
          });
          break;
        }
        sanitized[name] = rawValue;
        break;
      }

      case "enum": {
        const choices = prop.enum ?? [];
        if (typeof rawValue !== "string" || !choices.includes(rawValue.trim())) {
          errors.push({
            field: name,
            message: `${label} must be one of: ${choices.join(", ")}.`,
          });
          break;
        }
        sanitized[name] = rawValue.trim();
        break;
      }

      case "date": {
        if (typeof rawValue !== "string" || !isValidIsoDate(rawValue.trim())) {
          errors.push({
            field: name,
            message: `${label} must be a valid date in YYYY-MM-DD format.`,
          });
          break;
        }
        sanitized[name] = rawValue.trim();
        break;
      }
    }
  }

  if (errors.length > 0) {
    return { success: false, errors };
  }

  return { success: true, data: sanitized };
}

function mapFieldTypeToJsonType(
  type: FormFieldType,
): NonNullable<JsonSchemaProperty["type"]> {
  switch (type) {
    case "integer":
      return "integer";
    case "number":
      return "number";
    case "boolean":
      return "boolean";
    case "text":
    case "enum":
    case "date":
    case "location":
      return "string";
  }
}

function inferFieldType(prop: JsonSchemaProperty): FormFieldType {
  if (prop["x-field-type"] && FIELD_TYPES.includes(prop["x-field-type"])) {
    return prop["x-field-type"];
  }
  if (Array.isArray(prop.enum)) return "enum";
  if (prop.type === "integer") return "integer";
  if (prop.type === "number") return "number";
  if (prop.type === "boolean") return "boolean";
  if (prop.format === "date") return "date";
  return "text";
}

function humanizeFieldName(name: string): string {
  return name
    .split("_")
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");
}