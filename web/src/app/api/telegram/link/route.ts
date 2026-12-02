import { authenticated, json, mutationGuard } from "@/lib/http";
import { telegramFormVersionPayloadSchema } from "@/lib/validation";

export async function GET() {
  const { supabase, user } = await authenticated();
  if (!user) return json({ error: "Sign in required." }, 401);

  const [{ data: link, error: linkError }, { data: codes, error: codeError }] =
    await Promise.all([
      supabase
        .from("telegram_links")
        .select(
          "telegram_chat_id,telegram_username,default_form_version_id,linked_at,updated_at",
        )
        .maybeSingle(),
      supabase
        .from("telegram_link_codes")
        .select("code,form_version_id,expires_at,created_at")
        .is("consumed_at", null)
        .gt("expires_at", new Date().toISOString())
        .order("created_at", { ascending: false })
        .limit(1),
    ]);

  if (linkError || codeError) {
    return json({ error: "Could not load Telegram link status." }, 500);
  }

  return json({
    link: link ?? null,
    pending_code: Array.isArray(codes) && codes[0] ? codes[0] : null,
  });
}

export async function POST(request: Request) {
  const guard = mutationGuard(request);
  if (guard) return guard;

  const { supabase, user } = await authenticated();
  if (!user) return json({ error: "Sign in required." }, 401);

  const parsed = telegramFormVersionPayloadSchema.safeParse(
    await request.json().catch(() => null),
  );
  if (!parsed.success) {
    return json({ error: "Select a valid form version first." }, 400);
  }

  const { data, error } = await supabase.rpc("create_telegram_link_code", {
    p_form_version_id: parsed.data.form_version_id,
  });

  if (error) {
    if (error.code === "P0002") {
      return json({ error: "Form version not found." }, 404);
    }
    return json({ error: "Could not generate Telegram link code." }, 500);
  }

  const created = Array.isArray(data) ? data[0] : data;
  if (!created) {
    return json({ error: "Could not generate Telegram link code." }, 500);
  }

  return json({ pending_code: created }, 201);
}

export async function PATCH(request: Request) {
  const guard = mutationGuard(request);
  if (guard) return guard;

  const { supabase, user } = await authenticated();
  if (!user) return json({ error: "Sign in required." }, 401);

  const parsed = telegramFormVersionPayloadSchema.safeParse(
    await request.json().catch(() => null),
  );
  if (!parsed.success) {
    return json({ error: "Select a valid form version." }, 400);
  }

  const { data: version, error: versionError } = await supabase
    .from("form_versions")
    .select("id")
    .eq("id", parsed.data.form_version_id)
    .maybeSingle();

  if (versionError || !version) {
    return json({ error: "Form version not found." }, 404);
  }

  const { data: updated, error: updateError } = await supabase
    .from("telegram_links")
    .update({
      default_form_version_id: version.id,
      updated_at: new Date().toISOString(),
    })
    .eq("owner_id", user.id)
    .select(
      "telegram_chat_id,telegram_username,default_form_version_id,linked_at,updated_at",
    )
    .maybeSingle();

  if (updateError) {
    return json({ error: "Could not update Telegram default form." }, 500);
  }
  if (!updated) {
    return json({ error: "Telegram account is not linked yet." }, 404);
  }

  return json({ link: updated });
}

export async function DELETE(request: Request) {
  const guard = mutationGuard(request);
  if (guard) return guard;

  const { supabase, user } = await authenticated();
  if (!user) return json({ error: "Sign in required." }, 401);

  const { error } = await supabase
    .from("telegram_links")
    .delete()
    .eq("owner_id", user.id);

  if (error) {
    return json({ error: "Could not unlink Telegram account." }, 500);
  }

  return json({ unlinked: true });
}