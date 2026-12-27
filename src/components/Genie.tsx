"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { api, type Me } from "./api";
import { CartPanel } from "./CartPanel";
import { RichText } from "./RichText";
import { Settings } from "./Settings";
import { ToolStep } from "./ToolStep";
import { useGenie } from "./useGenie";
import { useVoice } from "./useVoice";

function ideas() {
  const hour = Number(new Date().toLocaleString("en-GB", { timeZone: "Asia/Kolkata", hour: "2-digit", hour12: false }));
  const now = hour < 11 ? "A light breakfast under ₹200" : hour < 16 ? "A filling lunch under ₹300" : hour < 19 ? "An evening snack under ₹200" : "Dinner in 30 minutes, under ₹350";
  return [now, "Kuch teekha khilao, 300 ke andar", "Something sweet, no nuts"];
}

export function Genie({ me, onProfile, onLogout }: { me: Me; onProfile: () => void; onLogout: () => void }) {
  const [text, setText] = useState("");
  const [hindi, setHindi] = useState(false);
  const [aloud, setAloud] = useState(false);
  const [settings, setSettings] = useState(false);
  const speakRef = useRef<(t: string) => void>(() => {});
  const genie = useGenie(useCallback((reply: string) => speakRef.current(reply), []));
  const { send, busy, messages } = genie;
  const lang = hindi ? "hi-IN" : "en-IN";
  const voice = useVoice(useCallback((heard: string) => { setAloud(true); send(heard); }, [send]));
  useEffect(() => { speakRef.current = (t) => { if (aloud) voice.speak(t, lang); }; }, [aloud, lang, voice]);

  const end = useRef<HTMLDivElement>(null);
  useEffect(() => { end.current?.scrollIntoView({ block: "end" }); }, [messages, genie.awaitingYes]);

  function submit(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    send(text);
    setText("");
  }
  const panel = <CartPanel me={me} cart={genie.cart} order={genie.order} busy={busy} onQuantity={genie.setQuantity} onCancel={genie.cancel} />;

  return (
    <div className="mx-auto grid h-dvh max-w-6xl grid-rows-[auto_1fr] px-4 sm:px-6">
      <header className="flex items-center gap-2 py-3">
        <h1 className="mr-auto font-display text-xl font-bold text-leaf-600">Twiggy Genie</h1>
        {messages.length > 0 && <button disabled={busy} onClick={genie.clear} className="btn-soft text-sm">New chat</button>}
        <button onClick={() => setSettings(true)} className="btn-soft text-sm">Profile</button>
      </header>
      <div className="grid min-h-0 gap-6 lg:grid-cols-[1fr_22rem]">
        <main className="flex min-h-0 flex-col">
          <div className="min-h-0 flex-1 overflow-y-auto pb-4" aria-live="polite">
            {messages.length === 0 && (
              <div className="grid min-h-full content-center gap-5 py-8">
                <h2 className="max-w-[16ch] font-display text-4xl font-extrabold tracking-tight text-balance">What do you feel like eating?</h2>
                <div className="flex flex-wrap gap-2">{ideas().map((i) => <button key={i} onClick={() => send(i)} className="btn-soft text-left">{i}</button>)}</div>
              </div>
            )}
            <ul className="grid gap-4">
              {messages.map((m) => m.from === "user" ? (
                <li key={m.id} className="ml-auto max-w-[80%] rounded-2xl rounded-br-sm bg-leaf-600 px-4 py-2.5 whitespace-pre-wrap text-white">{m.text}</li>
              ) : m.from === "status" ? (
                <li key={m.id} className="mx-auto rounded-full bg-turmeric-50 px-4 py-1.5 text-sm font-medium">{m.text}</li>
              ) : (
                <li key={m.id} className="max-w-[92%] sm:max-w-[85%]">
                  {m.tools.length > 0 && <div className="mb-2 border-l-2 border-leaf-200 pl-3">{m.tools.map((t) => <ToolStep key={t.id} tool={t} />)}</div>}
                  {m.text ? <div className={`rounded-2xl rounded-bl-sm border bg-white px-4 py-3 ${m.failed ? "border-chilli" : "border-leaf-200"}`}><RichText text={m.text} /></div>
                    : m.tools.every((t) => t.ok !== undefined) && <p className="flex items-center gap-2 text-sm text-muted"><span className="pulse-dot size-2 rounded-full bg-turmeric" />Thinking</p>}
                </li>
              ))}
            </ul>
            {genie.awaitingYes && !busy && (
              <div className="mt-4 flex flex-wrap gap-2">
                <button onClick={() => send("Yes, place the order")} className="btn-main">Yes, place the order</button>
                <button onClick={() => send("No, not yet. Show me something else.")} className="btn-soft">Show me something else</button>
              </div>
            )}
            <div className="mt-6 lg:hidden">{(messages.length > 0 || !genie.cart?.empty) && panel}</div>
            <div ref={end} />
          </div>
          <form onSubmit={submit} className="grid gap-2 border-t border-leaf-200 py-3">
            <div className="flex gap-2">
              <input value={text} onChange={(e) => setText(e.target.value)} maxLength={1000} aria-label="Message Genie" placeholder={voice.listening ? "Listening..." : "Something spicy under ₹300"} className="field min-w-0 flex-1" />
              {voice.supported && <button type="button" disabled={busy} aria-pressed={voice.listening} onClick={() => voice.listen(lang)} className={voice.listening ? "btn bg-turmeric text-ink" : "btn-soft"}>{voice.listening ? "Stop" : "Speak"}</button>}
              <button disabled={busy || !text.trim()} className="btn-main">Send</button>
            </div>
            <div className="flex gap-5 text-sm text-muted">
              <label className="flex min-h-8 items-center gap-2"><input type="checkbox" checked={aloud} onChange={(e) => setAloud(e.target.checked)} className="size-4 accent-leaf-600" />Read replies aloud</label>
              {voice.supported && <label className="flex min-h-8 items-center gap-2"><input type="checkbox" checked={hindi} onChange={(e) => setHindi(e.target.checked)} className="size-4 accent-leaf-600" />I&apos;ll speak Hindi</label>}
            </div>
          </form>
        </main>
        <aside className="hidden min-h-0 overflow-y-auto pb-4 lg:block">{panel}</aside>
      </div>
      {settings && <Settings me={me} onClose={() => setSettings(false)} onSaved={() => { setSettings(false); onProfile(); genie.refresh(); }} onLogout={() => api("auth/logout", "POST").then(onLogout)} />}
    </div>
  );
}
