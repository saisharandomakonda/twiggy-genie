"use client";

import { useState } from "react";
import { api } from "./api";
import { ProfileFields, readProfile } from "./ProfileFields";

export function Auth({ onDone }: { onDone: () => void }) {
  const [mode, setMode] = useState<"signup" | "login">("signup");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function go(work: () => Promise<unknown>) {
    setBusy(true);
    setError("");
    try { await work(); onDone(); } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  }
  function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const login = { email: f.get("email"), password: f.get("password") };
    go(() => (mode === "login" ? api("auth/login", "POST", login) : api("auth/signup", "POST", { ...login, name: f.get("name"), ...readProfile(f) })));
  }

  return (
    <main className="mx-auto grid min-h-dvh max-w-6xl content-center gap-10 px-5 py-10 lg:grid-cols-[1fr_minmax(0,30rem)] lg:gap-16">
      <section className="self-start lg:sticky lg:top-10 lg:pt-16">
        <p className="font-display text-xl font-bold text-leaf-600">Twiggy Genie</p>
        <h1 className="mt-6 max-w-[14ch] font-display text-5xl font-extrabold leading-[1.02] tracking-tight text-balance sm:text-6xl">Say what you feel like eating.</h1>
        <p className="mt-5 max-w-md text-lg text-muted">Genie finds it, checks it against your diet and allergies, and orders only after you say yes.</p>
        <button disabled={busy} onClick={() => go(() => api("auth/guest", "POST"))} className="btn-main mt-8 text-lg">Try it as a guest</button>
        <p className="mt-3 max-w-md text-sm text-muted">The guest profile is vegetarian with a peanut allergy, in Bengaluru, with a ₹500 budget. You can change it inside.</p>
      </section>
      <form key={mode} onSubmit={submit} className="grid gap-4 rounded-2xl border border-leaf-200 bg-white p-5 sm:p-7">
        <h2 className="font-display text-2xl font-bold">{mode === "signup" ? "Create your account" : "Log in"}</h2>
        {mode === "signup" && <label className="grid gap-1 text-sm font-medium">Name<input name="name" required maxLength={60} autoComplete="name" className="field" /></label>}
        <label className="grid gap-1 text-sm font-medium">Email<input name="email" type="email" required autoComplete="email" className="field" /></label>
        <label className="grid gap-1 text-sm font-medium">Password
          <input name="password" type="password" required minLength={mode === "signup" ? 8 : 1} maxLength={72} autoComplete={mode === "signup" ? "new-password" : "current-password"} className="field" />
          {mode === "signup" && <span className="font-normal text-muted">At least 8 characters</span>}
        </label>
        {mode === "signup" && <ProfileFields />}
        {error && <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-chilli">{error}</p>}
        <button disabled={busy} className="btn-main">{mode === "signup" ? "Create account" : "Log in"}</button>
        <button type="button" onClick={() => { setMode(mode === "signup" ? "login" : "signup"); setError(""); }} className="min-h-11 text-sm font-medium text-leaf-700 underline">
          {mode === "signup" ? "I already have an account" : "Create a new account"}
        </button>
      </form>
    </main>
  );
}
