"use client";
import Link from "next/link";
import { BrandMark } from "../visuals";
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
  return (
    <main className="vd-auth">
      <div className="vd-auth-card">
        <Link href="/" className="vd-logo"><BrandMark />VoiceDoc</Link>
        <h1>Sign in to VoiceDoc</h1>
        <p>Save your forms and voice notes in your own account.</p>
        <button className="vd-action vd-google" disabled={busy} onClick={login}>
          <span aria-hidden="true">G</span>
          {busy ? "Opening Google…" : "Continue with Google"}
        </button>
        <p role="status">{message}</p>
      </div>
    </main>
  );
}
