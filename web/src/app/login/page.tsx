"use client";
import { useState } from "react";
import { createClient } from "@/lib/supabase/client";
export default function LoginPage() {
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  async function login() {
    setBusy(true); setMessage("");
    try {
      const { error } = await createClient().auth.signInWithOAuth({
        provider: "google",
        options: { redirectTo: `${window.location.origin}/auth/callback` },
      });
      if (error) throw error;
    } catch {
      setMessage("Sign-in could not start. Check your connection and try again.");
      setBusy(false);
    }
  }
  return <main className="mx-auto max-w-lg space-y-5 p-8">
    <h1 className="text-3xl font-bold">Sign in to VoiceDoc</h1>
    <p>Save your forms and voice notes in your own account.</p>
    <button className="rounded bg-blue-700 px-5 py-3 text-white disabled:opacity-50" disabled={busy} onClick={login}>
      {busy ? "Opening Google…" : "Continue with Google"}
    </button>
    <p role="status">{message}</p>
  </main>;
}
