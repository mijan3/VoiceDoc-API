import { z } from "zod";

export const MAX_SEARCH_QUERY_LENGTH = 120;
export const DEFAULT_SEARCH_LIMIT = 50;
export const MAX_SEARCH_LIMIT = 100;

const isoDateParamSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Date must be YYYY-MM-DD.");

export const searchEntriesQuerySchema = z
  .object({
    q: z.string().trim().max(MAX_SEARCH_QUERY_LENGTH).optional(),
    form_id: z.string().uuid().optional(),
    form_version_id: z.string().uuid().optional(),
    from: isoDateParamSchema.optional(),
    to: isoDateParamSchema.optional(),
    limit: z.coerce
      .number()
      .int()
      .min(1)
      .max(MAX_SEARCH_LIMIT)
      .default(DEFAULT_SEARCH_LIMIT),
  })
  .strict()
  .refine(
    (val) => !val.from || !val.to || val.from <= val.to,
    {
      message: "'from' date must be on or before 'to' date.",
      path: ["from"],
    },
  );

export type SearchEntriesQuery = z.infer<typeof searchEntriesQuerySchema>;

export interface SearchableEntryRecord {
  id: string;
  form_version_id: string;
  status: string;
  data: Record<string, unknown>;
  confirmed_at: string | null;
  created_at: string;
}

export interface VersionMetadata {
  formId: string;
  formTitle: string;
  version: number;
}

export interface EnrichedConfirmedEntry extends SearchableEntryRecord {
  status: "confirmed";
  form_id: string | null;
  form_title: string;
  version: number | null;
}

export interface ConfirmedSearchSummary {
  total_matched: number;
  by_form: { form_title: string; count: number }[];
}

function collectSearchableTokens(value: unknown, bucket: string[]): void {
  if (value === null || value === undefined) return;

  if (typeof value === "string") {
    const trimmed = value.trim();
    if (trimmed.length > 0) bucket.push(trimmed);
    return;
  }

  if (typeof value === "number" || typeof value === "boolean") {
    bucket.push(String(value));
    return;
  }

  if (Array.isArray(value)) {
    for (const item of value) {
      collectSearchableTokens(item, bucket);
    }
    return;
  }

  if (typeof value === "object") {
    for (const [key, nested] of Object.entries(
      value as Record<string, unknown>,
    )) {
      bucket.push(key);
      collectSearchableTokens(nested, bucket);
    }
  }
}

function matchesKeyword(
  entry: SearchableEntryRecord,
  meta: VersionMetadata | undefined,
  normalizedQuery: string,
): boolean {
  if (!normalizedQuery) return true;

  const tokens: string[] = [];
  if (meta?.formTitle) {
    tokens.push(meta.formTitle);
  }
  collectSearchableTokens(entry.data, tokens);

  const haystack = tokens.join(" ").toLocaleLowerCase();
  const terms = normalizedQuery
    .toLocaleLowerCase()
    .split(/\s+/)
    .filter((t) => t.length > 0);

  return terms.every((term) => haystack.includes(term));
}

function matchesConfirmedDateRange(
  confirmedAt: string | null,
  from?: string,
  to?: string,
): boolean {
  if (!confirmedAt) return false;
  if (!from && !to) return true;

  const timestamp = Date.parse(confirmedAt);
  if (!Number.isFinite(timestamp)) return false;

  if (from) {
    const startMs = Date.parse(`${from}T00:00:00.000Z`);
    if (timestamp < startMs) return false;
  }

  if (to) {
    const endMs = Date.parse(`${to}T23:59:59.999Z`);
    if (timestamp > endMs) return false;
  }

  return true;
}

/**
 * Filters entries strictly to `status === "confirmed"`, applies form/version,
 * confirmed date range, and Bangla/English keyword filters, and enriches each
 * record with its form title and schema version.
 */
export function filterConfirmedEntries(
  entries: SearchableEntryRecord[],
  query: SearchEntriesQuery,
  versionMetaById: Map<string, VersionMetadata>,
): {
  entries: EnrichedConfirmedEntry[];
  total: number;
  summary: ConfirmedSearchSummary;
} {
  const normalizedQuery = (query.q ?? "").trim();
  const matched: EnrichedConfirmedEntry[] = [];
  const countByForm = new Map<string, number>();

  for (const entry of entries) {
    // Domain invariant: unconfirmed drafts must never appear in search results.
    if (entry.status !== "confirmed" || !entry.confirmed_at) {
      continue;
    }

    const meta = versionMetaById.get(entry.form_version_id);

    if (query.form_version_id && entry.form_version_id !== query.form_version_id) {
      continue;
    }

    if (query.form_id && meta?.formId !== query.form_id) {
      continue;
    }

    if (!matchesConfirmedDateRange(entry.confirmed_at, query.from, query.to)) {
      continue;
    }

    if (!matchesKeyword(entry, meta, normalizedQuery)) {
      continue;
    }

    const formTitle = meta?.formTitle ?? "Unknown Form";
    countByForm.set(formTitle, (countByForm.get(formTitle) ?? 0) + 1);

    matched.push({
      ...entry,
      status: "confirmed",
      form_id: meta?.formId ?? null,
      form_title: formTitle,
      version: meta?.version ?? null,
    });
  }

  const byForm = Array.from(countByForm.entries())
    .map(([form_title, count]) => ({ form_title, count }))
    .sort((a, b) => b.count - a.count || a.form_title.localeCompare(b.form_title));

  return {
    entries: matched.slice(0, query.limit),
    total: matched.length,
    summary: {
      total_matched: matched.length,
      by_form: byForm,
    },
  };
}

function escapeCsvCell(value: unknown): string {
  if (value === null || value === undefined) return "";
  const str =
    typeof value === "object" ? JSON.stringify(value) : String(value);
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

/**
 * Serializes confirmed entries to a UTF-8 BOM CSV string so Bangla and
 * English characters render properly in spreadsheet software.
 */
export function confirmedEntriesToCsv(
  entries: EnrichedConfirmedEntry[],
): string {
  const dynamicKeys = new Set<string>();
  for (const entry of entries) {
    for (const key of Object.keys(entry.data)) {
      dynamicKeys.add(key);
    }
  }

  const fieldColumns = Array.from(dynamicKeys);
  const headers = [
    "entry_id",
    "form_title",
    "version",
    "confirmed_at",
    ...fieldColumns,
  ];

  const rows = entries.map((entry) => [
    escapeCsvCell(entry.id),
    escapeCsvCell(entry.form_title),
    escapeCsvCell(entry.version ?? ""),
    escapeCsvCell(entry.confirmed_at ?? ""),
    ...fieldColumns.map((col) => escapeCsvCell(entry.data[col])),
  ]);

  const csvBody = [
    headers.map(escapeCsvCell).join(","),
    ...rows.map((r) => r.join(",")),
  ].join("\r\n");

  return `\uFEFF${csvBody}`;
}