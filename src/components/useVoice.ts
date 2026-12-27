"use client";

import { useCallback, useRef, useState, useSyncExternalStore } from "react";

type Recognition = { lang: string; interimResults: boolean; start(): void; stop(): void; onresult: (e: { results: { [i: number]: { [i: number]: { transcript: string } } } }) => void; onend: () => void; onerror: () => void };
type SpeechWindow = { SpeechRecognition?: new () => Recognition; webkitSpeechRecognition?: new () => Recognition };
const recognizer = () => (window as SpeechWindow).SpeechRecognition ?? (window as SpeechWindow).webkitSpeechRecognition;

/** Speech in and out with the browser's own engine. No audio passes through our server. */
export function useVoice(onHeard: (text: string) => void) {
  const supported = useSyncExternalStore(() => () => {}, () => !!recognizer(), () => false);
  const [listening, setListening] = useState(false);
  const active = useRef<Recognition | null>(null);

  const listen = useCallback((lang: string) => {
    if (active.current) return active.current.stop();
    const Engine = recognizer();
    if (!Engine) return;
    window.speechSynthesis?.cancel();
    const r = new Engine();
    r.lang = lang;
    r.interimResults = false;
    r.onresult = (e) => onHeard(e.results[0][0].transcript);
    r.onend = r.onerror = () => { active.current = null; setListening(false); };
    active.current = r;
    setListening(true);
    r.start();
  }, [onHeard]);

  const speak = useCallback((text: string, lang: string) => {
    if (!window.speechSynthesis) return;
    window.speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(text.replace(/\*\*/g, "").replace(/₹(\d+)/g, "$1 rupees"));
    u.lang = lang;
    window.speechSynthesis.speak(u);
  }, []);
  return { supported, listening, listen, speak };
}
