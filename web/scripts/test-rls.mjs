// Dedicated development project and two dedicated email/password TEST users only.
// User login tokens are obtained at runtime. No privileged key is used or printed.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
const names = ["NEXT_PUBLIC_SUPABASE_URL", "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "TEST_USER_A_EMAIL", "TEST_USER_A_PASSWORD", "TEST_USER_B_EMAIL", "TEST_USER_B_PASSWORD"];
for (const name of names) if (!process.env[name]) throw new Error(`Missing ${name}`);
const client = () => createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
const a = client(), b = client(), anonymous = client();
const ownedForms = [];
let path;
let passed = 0;
const check = (name, condition) => { assert.ok(condition, name); console.log(`PASS: ${name}`); passed++; };
try {
  const ra = await a.auth.signInWithPassword({ email: process.env.TEST_USER_A_EMAIL, password: process.env.TEST_USER_A_PASSWORD });
  const rb = await b.auth.signInWithPassword({ email: process.env.TEST_USER_B_EMAIL, password: process.env.TEST_USER_B_PASSWORD });
  assert.ifError(ra.error); assert.ifError(rb.error);
  const aid = ra.data.user.id, bid = rb.data.user.id;
  check("Two distinct test identities", aid !== bid);
  for (const [owner, label] of [[a,"A"], [b,"B"]]) {
    const r = await owner.rpc("create_sales_form", { p_title: `RLS test ${label} ${Date.now()}` });
    assert.ifError(r.error); ownedForms.push([owner, r.data]);
  }
  const formId = ownedForms[0][1];
  const own = await a.from("forms").select("id,title").eq("id", formId).single();
  check("A reads A form", !own.error && own.data.id === formId);
  const hidden = await b.from("forms").select("id").eq("id", formId);
  check("B cannot read A form", !hidden.error && hidden.data.length === 0);
  const anon = await anonymous.from("forms").select("id").eq("id", formId);
  check("Anonymous cannot read form", Boolean(anon.error) || anon.data.length === 0);
  const update = await b.from("forms").update({ title: "ATTACK" }).eq("id", formId).select("id");
  check("B cannot update A form", Boolean(update.error) || update.data.length === 0);
  const afterUpdate = await a.from("forms").select("title").eq("id", formId).single();
  check("A title remains unchanged", afterUpdate.data?.title === own.data.title);
  const deletion = await b.from("forms").delete().eq("id", formId).select("id");
  check("B cannot delete A form", Boolean(deletion.error) || deletion.data.length === 0);
  const afterDelete = await a.from("forms").select("id").eq("id", formId).single();
  check("A form remains after B delete attempt", afterDelete.data?.id === formId);
  const transfer = await a.from("forms").update({ owner_id: bid }).eq("id", formId);
  check("Ownership transfer is blocked", Boolean(transfer.error));
  const versions = await a.from("form_versions").select("id").eq("form_id", formId).single();
  assert.ifError(versions.error);
  const vid = versions.data.id;
  const crossChild = await b.from("entries").insert({ owner_id: bid, form_version_id: vid, data: {}, status: "draft" });
  check("B cannot attach a draft to A version", Boolean(crossChild.error));
  const forged = await b.from("entries").insert({ owner_id: aid, form_version_id: vid, data: {} });
  check("B cannot forge A ownership", Boolean(forged.error));
  const draft = await a.from("entries").insert({ owner_id: aid, form_version_id: vid, data: { customer_name: "Test" } }).select("id").single();
  check("A creates an owned unconfirmed draft", !draft.error && Boolean(draft.data?.id));
  const concealed = await b.from("entries").select("id").eq("id", draft.data.id);
  check("B cannot read A draft", !concealed.error && concealed.data.length === 0);
  const premature = await a.from("entries").insert({ owner_id: aid, form_version_id: vid, data: {}, status: "confirmed", confirmed_at: new Date().toISOString() });
  check("Direct confirmed insertion is blocked", Boolean(premature.error));
  const versionChange = await a.from("form_versions").update({ schema_json: {} }).eq("id", vid);
  check("Existing form version is immutable", Boolean(versionChange.error));

  // Custom dynamic form + append-only versioning RLS checks (Week 3 migration)
  const customV1Schema = {
    type: "object",
    title: "Custom Delivery",
    properties: { area: { type: "string", title: "Area", "x-field-type": "location" } },
    required: ["area"],
    additionalProperties: false,
    "x-field-order": ["area"],
  };
  const customCreate = await a.rpc("create_custom_form", {
    p_title: `RLS custom A ${Date.now()}`,
    p_schema_json: customV1Schema,
  }).single();
  assert.ifError(customCreate.error);
  const customFormId = customCreate.data.form_id;
  ownedForms.push([a, customFormId]);
  check("A creates custom form v1", customCreate.data.version === 1 && Boolean(customCreate.data.form_version_id));

  const customV2Schema = {
    ...customV1Schema,
    properties: {
      ...customV1Schema.properties,
      delivered: { type: "boolean", title: "Delivered", "x-field-type": "boolean" },
    },
    "x-field-order": ["area", "delivered"],
  };
  const customV2 = await a.rpc("create_form_version", {
    p_form_id: customFormId,
    p_title: `RLS custom A v2 ${Date.now()}`,
    p_schema_json: customV2Schema,
  }).single();
  check("A appends custom form version v2", !customV2.error && customV2.data?.version === 2);

  const bAppendAttempt = await b.rpc("create_form_version", {
    p_form_id: customFormId,
    p_title: "Hijack attempt",
    p_schema_json: customV2Schema,
  }).single();
  check("B cannot append a version to A custom form", Boolean(bAppendAttempt.error));

  const aVersionsList = await a.from("form_versions").select("version").eq("form_id", customFormId);
  check("A retains both v1 and v2 append-only versions", !aVersionsList.error && aVersionsList.data.length === 2);

  const bytes = new Uint8Array(44); bytes.set(new TextEncoder().encode("RIFF")); bytes.set(new TextEncoder().encode("WAVE"), 8);
  path = `${aid}/${randomUUID()}.wav`;
  const uploaded = await a.storage.from("voice-notes").upload(path, bytes, { contentType: "audio/wav" });
  check("A uploads inside A folder", !uploaded.error);
  const signed = await a.storage.from("voice-notes").createSignedUrl(path, 2);
  check("A obtains signed URL", !signed.error && Boolean(signed.data?.signedUrl));
  const denied = await b.storage.from("voice-notes").createSignedUrl(path, 60);
  check("B cannot obtain A signed URL", Boolean(denied.error));
  const noAnon = await anonymous.storage.from("voice-notes").download(path);
  check("Anonymous authenticated-download route denied", Boolean(noAnon.error));
  const badUpload = await b.storage.from("voice-notes").upload(`${aid}/${randomUUID()}.wav`, bytes, { contentType: "audio/wav" });
  check("B cannot upload into A folder", Boolean(badUpload.error));
  await b.storage.from("voice-notes").remove([path]);
  const remains = await a.storage.from("voice-notes").download(path);
  check("A file remains after B delete attempt", !remains.error);
  await new Promise(resolve => setTimeout(resolve, 4000));
  const expired = await fetch(signed.data.signedUrl, { cache: "no-store" });
  check("Expired URL rejects a fresh request", !expired.ok);
  console.log(`All ${passed} RLS/storage checks passed.`);
} finally {
  if (path) {
    const r = await a.storage.from("voice-notes").remove([path]);
    if (r.error) { console.error("Cleanup failed for test audio; remove it manually."); process.exitCode = 1; }
  }
  for (const [owner, id] of ownedForms) {
    const r = await owner.from("forms").delete().eq("id", id);
    if (r.error) { console.error("Cleanup failed for a test form; remove it manually."); process.exitCode = 1; }
  }
  await Promise.allSettled([a.auth.signOut(), b.auth.signOut()]);
}