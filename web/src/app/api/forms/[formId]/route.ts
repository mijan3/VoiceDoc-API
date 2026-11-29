import {
  buildJsonSchemaFromFormDefinition,
  validateFormDefinition,
} from "@/lib/form-schema";
import { authenticated, json, mutationGuard } from "@/lib/http";
import { uuidSchema } from "@/lib/validation";

const ALLOWED_FORM_KEYS = new Set(["title", "fields"]);

type RouteContext = {
  params: Promise<{ formId: string }>;
};

export async function GET(_request: Request, context: RouteContext) {
  const { supabase, user } = await authenticated();
  if (!user) return json({ error: "Sign in required." }, 401);

  const { formId } = await context.params;
  const parsedId = uuidSchema.safeParse(formId);
  if (!parsedId.success) {
    return json({ error: "Invalid form id." }, 400);
  }

  const { data, error } = await supabase
    .from("forms")
    .select("id,title,created_at,form_versions(id,version,schema_json,created_at)")
    .eq("id", parsedId.data)
    .maybeSingle();

  if (error) return json({ error: "Could not load form." }, 500);
  if (!data) return json({ error: "Form not found." }, 404);

  return json({
    form: {
      ...data,
      form_versions: [...(data.form_versions ?? [])].sort(
        (a, b) => b.version - a.version,
      ),
    },
  });
}

export async function PATCH(request: Request, context: RouteContext) {
  const guard = mutationGuard(request);
  if (guard) return guard;

  const { supabase, user } = await authenticated();
  if (!user) return json({ error: "Sign in required." }, 401);

  const { formId } = await context.params;
  const parsedId = uuidSchema.safeParse(formId);
  if (!parsedId.success) {
    return json({ error: "Invalid form id." }, 400);
  }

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
    .rpc("create_form_version", {
      p_form_id: parsedId.data,
      p_title: validated.data.title,
      p_schema_json: schemaJson,
    })
    .single();

  if (error || !data) {
    if (error?.code === "P0002") {
      return json({ error: "Form not found." }, 404);
    }
    return json({ error: "Could not save new form version." }, 500);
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