import { MAX_AUDIO_BYTES } from "@/lib/audio";
import { authenticated, json, mutationGuard } from "@/lib/http";
import {
  transcribeAudioBuffer,
  TranscriptionError,
} from "@/lib/transcription";
import { transcribeRequestSchema } from "@/lib/validation";

export async function POST(request: Request) {
  const guard = mutationGuard(request);
  if (guard) return guard;

  const { supabase, user } = await authenticated();
  if (!user) return json({ error: "Sign in required." }, 401);

  const rawBody = await request.json().catch(() => null);
  const parsed = transcribeRequestSchema.safeParse(rawBody);
  if (!parsed.success || !parsed.data.path.startsWith(`${user.id}/`)) {
    return json({ error: "Audio file not found." }, 404);
  }

  const { data: blob, error: downloadError } = await supabase.storage
    .from("voice-notes")
    .download(parsed.data.path);

  if (downloadError || !blob) {
    return json({ error: "Audio file not found." }, 404);
  }

  if (blob.size === 0 || blob.size > MAX_AUDIO_BYTES) {
    return json(
      { error: "Audio file must be non-empty and up to 2 MiB." },
      413,
    );
  }

  const bytes = new Uint8Array(await blob.arrayBuffer());

  try {
    const result = await transcribeAudioBuffer(bytes, {
      language: parsed.data.language,
    });

    return json({
      path: parsed.data.path,
      transcript: result.text,
      model: result.model,
      language: result.language ?? null,
      duration: result.duration ?? null,
    });
  } catch (error) {
    if (error instanceof TranscriptionError) {
      return json({ error: error.message }, error.status);
    }
    return json({ error: "Could not transcribe audio." }, 502);
  }
}