"use client";
import { useEffect, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
type FormRow = { id: string; title: string; form_versions: { id: string; version: number }[] };
type Entry = { id: string; status: string; data: Record<string, unknown> };
type AudioRow = { name: string; path: string };
async function api(path: string, options?: RequestInit) {
  const response = await fetch(path, { ...options, cache: "no-store" });
  const body = await response.json();
  if (!response.ok) throw new Error(body.error ?? "Request failed.");
  return body;
}
const button = "rounded bg-blue-700 px-4 py-2 text-white disabled:opacity-50";
const input = "w-full rounded border border-slate-400 p-2";
export default function Workspace({ email }: { email: string }) {
  const router = useRouter();
  const [forms, setForms] = useState<FormRow[]>([]);
  const [entries, setEntries] = useState<Entry[]>([]);
  const [files, setFiles] = useState<AudioRow[]>([]);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [url, setUrl] = useState("");
  async function reload() {
    const [f, e, a] = await Promise.all([api("/api/forms"), api("/api/entries"), api("/api/audio")]);
    setForms(f.forms); setEntries(e.entries); setFiles(a.files);
  }
  useEffect(() => {
    let active = true;
    Promise.all([api("/api/forms"), api("/api/entries"), api("/api/audio")])
      .then(([f, e, a]) => { if (active) { setForms(f.forms); setEntries(e.entries); setFiles(a.files); } })
      .catch(error => { if (active) setMessage(String(error.message)); });
    return () => { active = false; };
  }, []);
  async function run(work: () => Promise<void>) {
    setBusy(true); setMessage("");
    try { await work(); } catch (error) { setMessage(error instanceof Error ? error.message : "Request failed."); }
    finally { setBusy(false); }
  }
  function createForm(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); const form = event.currentTarget; const fields = new FormData(form);
    void run(async () => {
      await api("/api/forms", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ title: fields.get("title") }) });
      form.reset(); await reload(); setMessage("Form created.");
    });
  }
  function saveDraft(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); const form = event.currentTarget; const fields = new FormData(form);
    void run(async () => {
      await api("/api/entries", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({
        form_version_id: fields.get("version"), data: {
          customer_name: fields.get("customer"), product: fields.get("product"),
          quantity: Number(fields.get("quantity")), unit_price: Number(fields.get("price")),
          payment_status: fields.get("payment"),
        },
      }) });
      form.reset(); await reload(); setMessage("Draft saved. It is not a confirmed sale.");
    });
  }
  function upload(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); const form = event.currentTarget; const fields = new FormData(form);
    void run(async () => { await api("/api/audio", { method: "POST", body: fields }); form.reset(); await reload(); setMessage("Audio uploaded privately."); });
  }
  return <main className="mx-auto max-w-3xl space-y-8 p-6">
    <header className="space-y-3"><h1 className="text-3xl font-bold">VoiceDoc workspace</h1><p>{email}</p>
      <button className={button} disabled={busy} onClick={() => void run(async () => {
        await api("/api/auth/signout", { method: "POST" }); router.replace("/login"); router.refresh();
      })}>Sign out</button>
    </header>
    <p role="status" className="rounded bg-slate-100 p-3 text-slate-900">{message || "Your private forms, drafts, and audio."}</p>
    <section className="space-y-3"><h2 className="text-xl font-semibold">Create a sales form</h2>
      <form className="space-y-3" onSubmit={createForm}><label className="block">Title<input name="title" className={input} required maxLength={80} /></label><button className={button} disabled={busy}>Create form</button></form>
      <ul>{forms.map(f => <li key={f.id}>{f.title}</li>)}</ul>
    </section>
    <section className="space-y-3"><h2 className="text-xl font-semibold">Save a test draft</h2>
      <p>These are unconfirmed drafts. Voice extraction and confirmation come later.</p>
      <form className="space-y-3" onSubmit={saveDraft}>
        <label className="block">Form<select name="version" className={input} required><option value="">Choose a form</option>
          {forms.flatMap(f => f.form_versions.map(v => <option key={v.id} value={v.id}>{f.title} (v{v.version})</option>))}</select></label>
        <label className="block">Customer<input className={input} name="customer" required maxLength={120} /></label>
        <label className="block">Product<input className={input} name="product" required maxLength={120} /></label>
        <label className="block">Quantity<input className={input} name="quantity" type="number" min="1" step="1" required /></label>
        <label className="block">Unit price<input className={input} name="price" type="number" min="0" step="0.01" required /></label>
        <label className="block">Payment<select className={input} name="payment"><option>Unknown</option><option>Paid</option><option>Unpaid</option></select></label>
        <button className={button} disabled={busy || forms.length === 0}>Save draft</button>
      </form>
      <ul className="space-y-2">{entries.map(e => <li className="rounded border p-3" key={e.id}><strong>{e.status}</strong><pre className="overflow-auto text-sm">{JSON.stringify(e.data, null, 2)}</pre></li>)}</ul>
    </section>
    <section className="space-y-3"><h2 className="text-xl font-semibold">Private audio</h2>
      <form className="space-y-3" onSubmit={upload}><label className="block">Audio, up to 2 MiB<input className={input} type="file" name="audio" accept=".wav,.mp3,.ogg,.webm" required /></label><button className={button} disabled={busy}>Upload</button></form>
      <ul className="space-y-3">{files.map(f => <li key={f.path} className="space-x-3"><span className="break-all">{f.name}</span>
        <button className={button} disabled={busy} onClick={() => void run(async () => {
          const result = await api("/api/audio/url", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ path: f.path }) }); setUrl(result.url);
        })}>Play</button>
        <button className={button} disabled={busy} onClick={() => void run(async () => {
          await api("/api/audio", { method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ path: f.path }) }); setUrl(""); await reload();
        })}>Delete</button>
      </li>)}</ul>
      {url && <audio key={url} src={url} controls />}
    </section>
  </main>;
}
