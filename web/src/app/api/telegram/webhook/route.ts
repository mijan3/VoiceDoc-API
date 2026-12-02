import { isFormJsonSchema } from "@/lib/form-schema";
import { json } from "@/lib/http";
import { createClient } from "@/lib/supabase/server";
import {
  handleTelegramWebhookUpdate,
  verifyTelegramWebhookSecret,
  type TelegramWebhookStore,
} from "@/lib/telegram";

export async function POST(request: Request) {
  const secretHeader = request.headers.get("x-telegram-bot-api-secret-token");
  if (!verifyTelegramWebhookSecret(secretHeader)) {
    return json({ error: "Unauthorized webhook request." }, 401);
  }

  const payload = await request.json().catch(() => null);
  if (!payload) {
    return json({ error: "Invalid webhook payload." }, 400);
  }

  const supabase = await createClient();

  const store: TelegramWebhookStore = {
    async consumeLinkCode(code, chatId, username) {
      const { data, error } = await supabase.rpc(
        "consume_telegram_link_code",
        {
          p_code: code,
          p_chat_id: chatId,
          p_username: username,
        },
      );
      if (error) {
        throw new Error("Could not verify link code.");
      }
      const row = Array.isArray(data) ? data[0] : data;
      return {
        linked: Boolean(row?.linked),
        formTitle: typeof row?.form_title === "string" ? row.form_title : null,
        version: typeof row?.version === "number" ? row.version : null,
      };
    },

    async getChatContext(chatId) {
      const { data, error } = await supabase.rpc(
        "get_telegram_chat_context",
        {
          p_chat_id: chatId,
        },
      );
      if (error) {
        throw new Error("Could not load linked form context.");
      }
      const row = Array.isArray(data) ? data[0] : data;
      if (!row || !isFormJsonSchema(row.schema_json)) {
        return null;
      }
      return {
        formVersionId: String(row.form_version_id),
        formTitle: String(row.form_title),
        version: Number(row.version),
        schemaJson: row.schema_json,
      };
    },

    async createDraftEntry(chatId, formVersionId, data) {
      const { data: createdRows, error } = await supabase.rpc(
        "create_telegram_draft_entry",
        {
          p_chat_id: chatId,
          p_form_version_id: formVersionId,
          p_data: data,
        },
      );
      if (error) {
        throw new Error("Could not save draft entry.");
      }
      const created = Array.isArray(createdRows)
        ? createdRows[0]
        : createdRows;
      if (!created) {
        throw new Error("Could not save draft entry.");
      }
      return {
        id: String(created.id),
        status: String(created.status),
      };
    },
  };

  const result = await handleTelegramWebhookUpdate(payload, store);
  return json(result);
}