import { authenticated, json, mutationGuard } from "@/lib/http";
import { draftSchema } from "@/lib/validation";
export async function GET() {
  const { supabase, user } = await authenticated();
  if (!user) return json({ error: "Sign in required." }, 401);
  const { data, error } = await supabase.from("entries")
    .select("id,form_version_id,status,data,created_at").order("created_at", { ascending: false });
  if (error) return json({ error: "Could not load drafts." }, 500);
  return json({ entries: data });
}
export async function POST(request: Request) {
  const guard = mutationGuard(request); if (guard) return guard;
  const { supabase, user } = await authenticated();
  if (!user) return json({ error: "Sign in required." }, 401);
  const parsed = draftSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return json({ error: "Invalid sales data or form version." }, 400);
  const { data: version, error: versionError } = await supabase.from("form_versions")
    .select("id").eq("id", parsed.data.form_version_id).maybeSingle();
  if (versionError) return json({ error: "Could not check form version." }, 500);
  if (!version) return json({ error: "Form version not found." }, 404);
  const { data, error } = await supabase.from("entries").insert({
    owner_id: user.id, form_version_id: version.id, data: parsed.data.data, status: "draft",
  }).select("id,status").single();
  if (error) return json({ error: "Could not save draft." }, 500);
  return json({ entry: data }, 201);
}
