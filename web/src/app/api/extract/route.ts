import {
  extractFieldsWithGemini,
  ExtractionError,
} from "@/lib/extraction";
import { isFormJsonSchema } from "@/lib/form-schema";
import { authenticated, json, mutationGuard } from "@/lib/http";
import { extractRequestSchema } from "@/lib/validation";

export async function POST(request: Request) {
  const guard = mutationGuard(request);
  if (guard) return guard;

  const { supabase, user } = await authenticated();
  if (!user) return json({ error: "Sign in required." }, 401);

  const rawBody = await request.json().catch(() => null);
  const parsed = extractRequestSchema.safeParse(rawBody);
  if (!parsed.success) {
    return json(
      { error: "Provide a valid form version and non-empty transcript." },
      400,
    );
  }

  const { data: version, error: versionError } = await supabase
    .from("form_versions")
    .select("id,schema_json")
    .eq("id", parsed.data.form_version_id)
    .maybeSingle();

  if (versionError) {
    return json({ error: "Could not load form schema." }, 500);
  }
  if (!version) {
    return json({ error: "Form version not found." }, 404);
  }
  if (!isFormJsonSchema(version.schema_json)) {
    return json({ error: "Stored form schema is invalid." }, 500);
  }

  try {
    const extraction = await extractFieldsWithGemini(
      parsed.data.transcript,
      version.schema_json,
      { referenceDate: parsed.data.reference_date },
    );

    return json({
      form_version_id: version.id,
      extracted_data: extraction.extractedData,
      missing_required: extraction.missingRequired,
      warnings: extraction.warnings,
      model: extraction.model,
    });
  } catch (error) {
    if (error instanceof ExtractionError) {
      return json({ error: error.message }, error.status);
    }
    return json({ error: "Could not extract fields from transcript." }, 502);
  }
}