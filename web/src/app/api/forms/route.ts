import { authenticated, json, mutationGuard } from "@/lib/http";
import { createFormSchema } from "@/lib/validation";
export async function GET() {
  const { supabase, user } = await authenticated();
  if (!user) return json({ error: "Sign in required." }, 401);
  const { data, error } = await supabase.from("forms")
    .select("id,title,created_at,form_versions(id,version)").order("created_at", { ascending: false });
  if (error) return json({ error: "Could not load forms." }, 500);
  return json({ forms: data });
}
export async function POST(request: Request) {
  const guard = mutationGuard(request); if (guard) return guard;
  const { supabase, user } = await authenticated();
  if (!user) return json({ error: "Sign in required." }, 401);
  const parsed = createFormSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return json({ error: "Provide a title of 1–80 characters only." }, 400);
  const { data, error } = await supabase.rpc("create_sales_form", { p_title: parsed.data.title });
  if (error) return json({ error: "Could not create form." }, 500);
  return json({ form_id: data }, 201);
}
