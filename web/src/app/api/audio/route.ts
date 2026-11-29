import { randomUUID } from "node:crypto";
import { authenticated, json, mutationGuard } from "@/lib/http";
import { inspectAudio, MAX_AUDIO_BYTES } from "@/lib/audio";
import { objectPathSchema } from "@/lib/validation";
export async function GET() {
  const { supabase, user } = await authenticated();
  if (!user) return json({ error: "Sign in required." }, 401);
  const { data, error } = await supabase.storage.from("voice-notes").list(user.id, { limit: 100 });
  if (error) return json({ error: "Could not list audio." }, 500);
  return json({ files: (data ?? []).filter(x => x.id).map(x => ({ name: x.name, path: `${user.id}/${x.name}` })) });
}
export async function POST(request: Request) {
  const guard = mutationGuard(request); if (guard) return guard;
  const { supabase, user } = await authenticated();
  if (!user) return json({ error: "Sign in required." }, 401);
  const declared = Number(request.headers.get("content-length") ?? 0);
  if (declared > MAX_AUDIO_BYTES + 65536) return json({ error: "Upload too large." }, 413);
  const form = await request.formData().catch(() => null);
  const file = form?.get("audio");
  if (!(file instanceof File)) return json({ error: "Select an audio file." }, 400);
  if (file.size > MAX_AUDIO_BYTES) return json({ error: "Maximum size is 2 MiB." }, 413);
  const bytes = new Uint8Array(await file.arrayBuffer());
  let kind;
  try { kind = await inspectAudio(bytes); }
  catch { return json({ error: "Invalid or unsupported audio container." }, 400); }
  const path = `${user.id}/${randomUUID()}.${kind.extension}`;
  const { error } = await supabase.storage.from("voice-notes").upload(path, bytes, { contentType: kind.mime, upsert: false });
  if (error) return json({ error: "Upload failed. Try again." }, 500);
  return json({ path }, 201);
}
export async function DELETE(request: Request) {
  const guard = mutationGuard(request); if (guard) return guard;
  const { supabase, user } = await authenticated();
  if (!user) return json({ error: "Sign in required." }, 401);
  const body = await request.json().catch(() => null);
  const parsed = objectPathSchema.safeParse(body?.path);
  if (!parsed.success || !parsed.data.startsWith(`${user.id}/`)) return json({ error: "File not found." }, 404);
  const { error } = await supabase.storage.from("voice-notes").remove([parsed.data]);
  if (error) return json({ error: "Could not delete audio." }, 500);
  return json({ ok: true });
}
