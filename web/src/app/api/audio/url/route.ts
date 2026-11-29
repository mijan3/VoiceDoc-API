import { authenticated, json, mutationGuard } from "@/lib/http";
import { objectPathSchema } from "@/lib/validation";
export async function POST(request: Request) {
  const guard = mutationGuard(request); if (guard) return guard;
  const { supabase, user } = await authenticated();
  if (!user) return json({ error: "Sign in required." }, 401);
  const body = await request.json().catch(() => null);
  const parsed = objectPathSchema.safeParse(body?.path);
  if (!parsed.success || !parsed.data.startsWith(`${user.id}/`)) return json({ error: "File not found." }, 404);
  const { data, error } = await supabase.storage.from("voice-notes").createSignedUrl(parsed.data, 60);
  if (error) return json({ error: "File not found." }, 404);
  return json({ url: data.signedUrl, expiresIn: 60 });
}
