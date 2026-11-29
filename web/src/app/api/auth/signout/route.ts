import { authenticated, json, mutationGuard } from "@/lib/http";
export async function POST(request: Request) {
  const guard = mutationGuard(request); if (guard) return guard;
  const { supabase, user } = await authenticated();
  if (!user) return json({ error: "Sign in required." }, 401);
  const { error } = await supabase.auth.signOut({ scope: "local" });
  if (error) return json({ error: "Sign-out failed. Try again." }, 503);
  return json({ ok: true });
}
