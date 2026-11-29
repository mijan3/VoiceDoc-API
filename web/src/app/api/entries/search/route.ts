import {
  filterConfirmedEntries,
  searchEntriesQuerySchema,
  type SearchableEntryRecord,
  type VersionMetadata,
} from "@/lib/entry-search";
import { authenticated, json } from "@/lib/http";

export async function GET(request: Request) {
  const { supabase, user } = await authenticated();
  if (!user) return json({ error: "Sign in required." }, 401);

  const { searchParams } = new URL(request.url);
  const rawParams: Record<string, string> = {};
  for (const [key, value] of searchParams.entries()) {
    if (value.trim() !== "") {
      rawParams[key] = value;
    }
  }

  const parsed = searchEntriesQuerySchema.safeParse(rawParams);
  if (!parsed.success) {
    return json(
      {
        error: parsed.error.issues[0]?.message ?? "Invalid search parameters.",
      },
      400,
    );
  }

  // Strictly query confirmed entries only; RLS also restricts to owner_id = auth.uid().
  let entriesQuery = supabase
    .from("entries")
    .select("id,form_version_id,status,data,confirmed_at,created_at")
    .eq("status", "confirmed")
    .not("confirmed_at", "is", null)
    .order("confirmed_at", { ascending: false });

  if (parsed.data.form_version_id) {
    entriesQuery = entriesQuery.eq(
      "form_version_id",
      parsed.data.form_version_id,
    );
  }
  if (parsed.data.from) {
    entriesQuery = entriesQuery.gte(
      "confirmed_at",
      `${parsed.data.from}T00:00:00.000Z`,
    );
  }
  if (parsed.data.to) {
    entriesQuery = entriesQuery.lte(
      "confirmed_at",
      `${parsed.data.to}T23:59:59.999Z`,
    );
  }

  const [{ data: entries, error: entriesError }, { data: forms, error: formsError }] =
    await Promise.all([
      entriesQuery,
      supabase
        .from("forms")
        .select("id,title,form_versions(id,version)"),
    ]);

  if (entriesError || formsError) {
    return json({ error: "Could not search confirmed entries." }, 500);
  }

  const versionMetaById = new Map<string, VersionMetadata>();
  for (const form of forms ?? []) {
    const versions = Array.isArray(form.form_versions)
      ? form.form_versions
      : [];
    for (const ver of versions) {
      versionMetaById.set(ver.id, {
        formId: form.id,
        formTitle: form.title,
        version: ver.version,
      });
    }
  }

  const result = filterConfirmedEntries(
    (entries ?? []) as SearchableEntryRecord[],
    parsed.data,
    versionMetaById,
  );

  return json(result);
}