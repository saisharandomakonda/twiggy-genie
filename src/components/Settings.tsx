"use client";

import { useEffect, useRef, useState } from "react";
import { api, type Me } from "./api";
import { ProfileFields, readProfile } from "./ProfileFields";

export function Settings({ me, onClose, onSaved, onLogout }: { me: Me; onClose: () => void; onSaved: () => void; onLogout: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [error, setError] = useState("");
  const [token, setToken] = useState("");
  useEffect(() => { dialog.current?.showModal(); }, []);

  async function save(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    try { await api("me", "PUT", readProfile(new FormData(e.currentTarget))); onSaved(); } catch (err) { setError((err as Error).message); }
  }
  return (
    <dialog ref={dialog} onClose={onClose} className="m-auto w-[min(36rem,calc(100%-2rem))] rounded-2xl p-6 backdrop:bg-ink/50">
      <form onSubmit={save} className="grid gap-4">
        <h2 className="font-display text-2xl font-bold">Your profile</h2>
        <ProfileFields me={me} />
        {error && <p role="alert" className="text-sm text-chilli">{error}</p>}
        <div className="flex gap-3"><button className="btn-main flex-1">Save profile</button><button type="button" onClick={() => dialog.current?.close()} className="btn-soft">Close</button></div>
      </form>
      <section className="mt-6 grid gap-3 border-t border-leaf-200 pt-5">
        <h3 className="font-display text-lg font-bold">Use Twiggy in Claude or Cursor</h3>
        <p className="text-sm text-muted">Create a private token, then add it as a bearer token for <code className="break-all">{window.location.origin}/mcp</code></p>
        {token ? <code className="rounded-lg bg-leaf-100 p-3 text-sm break-all select-all">{token}</code>
          : <button onClick={() => api<{ token: string }>("token", "POST").then((r) => setToken(r.token)).catch((e) => setError(e.message))} className="btn-soft">Create MCP token</button>}
        {token && <p className="text-sm text-muted">Copy it now. It is shown only once and can order food for you, so keep it private.</p>}
        <button onClick={onLogout} className="min-h-11 text-sm font-medium text-chilli underline">Log out</button>
      </section>
    </dialog>
  );
}
