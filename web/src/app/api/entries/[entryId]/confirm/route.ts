import {
  isFormJsonSchema,
  validateEntryAgainstSchema,
} from "@/lib/form-schema";
import { authenticated, json, mutationGuard } from "@/lib/http";
import { confirmEntryRequestSchema, uuidSchema } from "@/lib/validation";

export async function POST(
  request: Request,
  { params }: { params: Promise<{ entryId: string }> },
) {
  const guard = mutationGuard(request);
  if (guard) return guard;

  const { supabase, user } = await authenticated();
  if (!user) return json({ error: "Sign in required." }, 401);

  const { entryId } = await params;
  const parsedId = uuidSchema.safeParse(entryId);
  if (!parsedId.success) {
    return json({ error: "Entry not found." }, 404);
  }

  const rawBody = await request.json().catch(() => ({}));
  const parsedBody = confirmEntryRequestSchema.safeParse(rawBody);
  if (!parsedBody.success) {
    return json({ error: "Invalid confirmation payload." }, 400);
  }

  const { data: entry, error: entryError } = await supabase
    .from("entries")
    .select("id,form_version_id,status,data")
    .eq("id", parsedId.data)
    .maybeSingle();

  if (entryError) {
    return json({ error: "Could not load draft entry." }, 500);
  }
  if (!entry) {
    return json({ error: "Entry not found." }, 404);
  }
  if (entry.status !== "draft") {
    return json({ error: "Entry is already confirmed." }, 409);
  }

  const { data: version, error: versionError } = await supabase
    .from("form_versions")
    .select("id,schema_json")
    .eq("id", entry.form_version_id)
    .maybeSingle();

  if (versionError) {
    return json({ error: "Could not check form schema." }, 500);
  }
  if (!version || !isFormJsonSchema(version.schema_json)) {
    return json({ error: "Form schema is invalid or unavailable." }, 500);
  }

  const candidateData = parsedBody.data.data ?? entry.data;
  const validated = validateEntryAgainstSchema(
    version.schema_json,
    candidateData,
  );
  if (!validated.success) {
    return json(
      {
        error: validated.errors[0]?.message ?? "Invalid entry data.",
        errors: validated.errors,
      },
      400,
    );
  }

  const { data: confirmedRows, error: rpcError } = await supabase.rpc(
    "confirm_entry",
    {
      p_entry_id: entry.id,
      p_revised_data: validated.data,
    },
  );

  if (rpcError) {
    if (rpcError.code === "P0002") {
      return json({ error: "Entry not found." }, 404);
    }
    if (rpcError.code === "P0001") {
      return json({ error: "Entry is already confirmed." }, 409);
    }
    return json({ error: "Could not confirm entry." }, 500);
  }

  const confirmedEntry = Array.isArray(confirmedRows)
    ? confirmedRows[0]
    : confirmedRows;

  if (!confirmedEntry) {
    return json({ error: "Could not confirm entry." }, 500);
  }

  return json({ entry: confirmedEntry });
}