"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { GenieEvent } from "@/lib/genie";
import { api, type Cart, type Order, STATUS_LABEL } from "./api";
import type { Tool } from "./ToolStep";

export type Message = { id: number; from: "user" | "genie" | "status"; text: string; tools: Tool[]; failed?: boolean };
let nextId = 1;
const make = (from: Message["from"], text = ""): Message => ({ id: nextId++, from, text, tools: [] });

/** Reads "data: {...}" lines from a streaming response. */
async function* readEvents(res: Response): AsyncGenerator<GenieEvent> {
  const reader = res.body!.pipeThrough(new TextDecoderStream()).getReader();
  let buffer = "";
  for (;;) {
    const { value, done } = await reader.read();
    if (done) return;
    const parts = (buffer + value).split("\n\n");
    buffer = parts.pop()!;
    for (const p of parts) if (p.startsWith("data: ")) yield JSON.parse(p.slice(6));
  }
}

export function useGenie(onReply: (text: string) => void) {
  const [messages, setMessages] = useState<Message[]>([]);
  const [cart, setCart] = useState<Cart | null>(null);
  const [order, setOrder] = useState<Order | null>(null);
  const [busy, setBusy] = useState(false);
  const [awaitingYes, setAwaitingYes] = useState(false);
  const running = useRef(false);

  const refresh = useCallback(() => api<Cart>("cart").then(setCart).catch(() => {}), []);
  useEffect(() => {
    refresh();
    api<Order>("orders").then(setOrder).catch(() => {}); // 404 simply means no orders yet
    api<{ user_text: string; reply: string }[]>("chat").then((turns) => setMessages(turns.flatMap((t) => [make("user", t.user_text), make("genie", t.reply)]))).catch(() => {});
  }, [refresh]);

  // Live tracking: the server pushes each status change into the chat.
  const tracking = order && !["DELIVERED", "CANCELLED"].includes(order.status) ? order.order_id : null;
  useEffect(() => {
    if (!tracking) return;
    let last = "";
    const source = new EventSource("/api/orders/stream");
    source.onmessage = (e) => {
      const o = JSON.parse(e.data) as Order;
      if (last && last !== o.status) setMessages((m) => [...m, make("status", `${STATUS_LABEL[o.status]}: ${o.restaurant}`)]);
      last = o.status;
      setOrder(o);
    };
    return () => source.close();
  }, [tracking]);

  const send = useCallback(async (text: string) => {
    if (running.current || !text.trim()) return;
    running.current = true;
    setBusy(true);
    setAwaitingYes(false);
    const reply = make("genie");
    setMessages((m) => [...m, make("user", text.trim()), reply]);
    const patch = (change: (m: Message) => Message) => setMessages((all) => all.map((m) => (m.id === reply.id ? change(m) : m)));
    let pending = false;
    try {
      const res = await fetch("/api/chat", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ message: text.trim() }) });
      if (!res.ok) throw new Error((await res.json().catch(() => null))?.error?.message);
      for await (const e of readEvents(res)) {
        if (e.type === "text") patch((m) => ({ ...m, text: m.text + e.delta }));
        else if (e.type === "tool_start") patch((m) => ({ ...m, tools: [...m.tools, { id: e.id, name: e.name, args: e.args }] }));
        else if (e.type === "tool_end") {
          const r = e.result as Record<string, unknown>;
          patch((m) => ({ ...m, tools: m.tools.map((t) => (t.id === e.id ? { ...t, ok: e.ok, result: r, ms: e.ms } : t)) }));
          if (!e.ok) continue;
          if (e.name === "add_to_cart" || e.name === "view_cart") setCart(r as Cart);
          if (e.name === "add_to_cart") pending = false;
          if (e.name === "preview_order") { setCart(r.cart as Cart); pending = true; }
          if (e.name === "place_order") pending = !r.placed;
          if (e.name === "place_order" && r.placed) { setOrder(r.order as Order); refresh(); }
          if (e.name === "cancel_order") setOrder(r as Order);
        } else if (e.type === "done") onReply(e.reply);
        else if (e.type === "error") throw new Error(e.message);
      }
      setAwaitingYes(pending);
    } catch (e) {
      const message = (e as Error).message || "The connection dropped. Please send that again.";
      patch((m) => ({ ...m, text: m.text ? `${m.text}\n\n${message}` : message, failed: true }));
      refresh();
    } finally {
      running.current = false;
      setBusy(false);
    }
  }, [onReply, refresh]);

  const setQuantity = useCallback(async (dish_id: string, quantity: number) => {
    setAwaitingYes(false); // the old preview no longer matches the cart
    await api<Cart>("cart", "POST", { dish_id, quantity, mode: "set" }).then(setCart).catch(refresh);
  }, [refresh]);
  const cancel = useCallback((id: string) => api<Order>(`orders/${id}`, "DELETE").then(setOrder).catch(() => api<Order>("orders").then(setOrder)), []);
  const clear = useCallback(async () => { await api("chat", "DELETE"); setMessages([]); setAwaitingYes(false); }, []);
  return { messages, cart, order, busy, awaitingYes, send, setQuantity, cancel, clear, refresh };
}
