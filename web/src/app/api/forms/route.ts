import {
  buildJsonSchemaFromFormDefinition,
  validateFormDefinition,
} from "@/lib/form-schema";
import { authenticated, json, mutationGuard } from "@/lib/http";
import { createFormSchema } from "@/lib/validation";

const ALLOWED_FORM_KEYS = new Set(["title", "fields"]);

export async function GET() {
  const { supabase, user } = await authenticated();
  if (!user) return json({ error: "Sign in required." }, 401);

  const { data, error } = await supabase
    .from("forms")
    .select("id,title,created_at,form_versions(id,version,schema_json,created_at)")
    .order("created_at", { ascending: false });

  if (error) return json({ error: "Could not load forms." }, 500);

  const forms = (data ?? []).map((form) => ({
    ...form,
    form_versions: [...(form.form_versions ?? [])].sort(
      (a, b) => b.version - a.version,
    ),
  }));

  return json({ forms });
}

export async function POST(request: Request) {
  const guard = mutationGuard(request);
  if (guard) return guard;

  const { supabase, user } = await authenticated();
  if (!user) return json({ error: "Sign in required." }, 401);

  const rawBody = await request.json().catch(() => null);
  if (typeof rawBody !== "object" || rawBody === null || Array.isArray(rawBody)) {
    return json({ error: "Invalid request body." }, 400);
  }

  const record = rawBody as Record<string, unknown>;
  for (const key of Object.keys(record)) {
    if (!ALLOWED_FORM_KEYS.has(key)) {
      return json({ error: `Unexpected field "${key}".` }, 400);
    }
  }

  // Preserve Week 2 fixed sales form creation when `fields` is omitted.
  if (!("fields" in record)) {
    const parsed = createFormSchema.safeParse(record);
    if (!parsed.success) {
      return json({ error: "Provide a title of 1–80 characters only." }, 400);
    }

    const { data, error } = await supabase.rpc("create_sales_form", {
      p_title: parsed.data.title,
    });
    if (error) return json({ error: "Could not create form." }, 500);
    return json({ form_id: data }, 201);
  }

  const validated = validateFormDefinition(record);
  if (!validated.success) {
    return json(
      {
        error: validated.errors[0]?.message ?? "Invalid form definition.",
        errors: validated.errors,
      },
      400,
    );
  }

  const schemaJson = buildJsonSchemaFromFormDefinition(validated.data);
  const { data, error } = await supabase
    .rpc("create_custom_form", {
      p_title: validated.data.title,
      p_schema_json: schemaJson,
    })
    .single();

  if (error || !data) {
    return json({ error: "Could not create custom form." }, 500);
  }

  const created = data as {
    form_id: string;
    form_version_id: string;
    version: number;
  };

  return json(
    {
      form_id: created.form_id,
      form_version_id: created.form_version_id,
      version: created.version,
      schema_json: schemaJson,
    },
    201,
  );
}