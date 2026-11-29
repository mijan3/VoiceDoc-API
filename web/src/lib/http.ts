import "server-only";
import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { isSameOrigin } from "@/lib/validation";
export function json(body: unknown, status = 200) {
  return NextResponse.json(body, { status, headers: { "Cache-Control": "private, no-store" } });
}
export async function authenticated() {
  const supabase = await createClient();
  const { data: { user }, error } = await supabase.auth.getUser();
  return { supabase, user: error ? null : user };
}
export function mutationGuard(request: Request) {
  const origin = process.env.APP_ORIGIN;
  if (!origin) return json({ error: "Server origin is not configured." }, 500);
  if (!isSameOrigin(request.headers.get("origin"), origin))
    return json({ error: "Origin not allowed." }, 403);
  return null;
}
