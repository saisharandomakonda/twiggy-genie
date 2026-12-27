export type Tool = { id: string; name: string; args: Record<string, unknown>; ok?: boolean; result?: Record<string, unknown>; ms?: number };

/** One readable line per tool call. The full input and output are one click away. */
function summary({ name, args, ok, result }: Tool) {
  const r = (result ?? {}) as Record<string, never> & { error?: { message: string } };
  if (ok === undefined) return ({ search_restaurants: "Searching restaurants", get_menu: "Reading the menu", add_to_cart: "Updating your cart", preview_order: "Preparing your preview", place_order: "Placing the order" } as Record<string, string>)[name] ?? "Working";
  if (!ok) return `Blocked: ${r.error?.message ?? "that isn't possible"}`;
  switch (name) {
    case "search_restaurants": {
      const hidden = (r.hidden_for_safety as { count: number }).count;
      return `Searched ${r.city}: ${r.total_matches} ${r.total_matches === 1 ? "restaurant" : "restaurants"}${hidden ? `, ${hidden} unsafe dishes hidden` : ""}`;
    }
    case "get_menu": return `Read the menu of ${(r.restaurant as { name: string }).name}`;
    case "add_to_cart": return args.quantity === 0 ? "Removed a dish from the cart" : `Updated the cart: ₹${r.total}`;
    case "view_cart": return "Looked at the cart";
    case "preview_order": return "Checked the rules and prepared a preview";
    case "place_order": return r.placed ? "Placed the order" : "Needs a second yes";
    case "track_order": return "Checked the order status";
    case "cancel_order": return "Cancelled the order";
    default: return name;
  }
}

export function ToolStep({ tool }: { tool: Tool }) {
  const color = tool.ok === undefined ? "bg-turmeric pulse-dot" : tool.ok ? "bg-leaf-600" : "bg-chilli";
  return (
    <details className="text-sm text-muted">
      <summary className="flex cursor-pointer items-baseline gap-2 py-1">
        <span className={`size-2 shrink-0 rounded-full ${color}`} />
        <span className="min-w-0">{summary(tool)}</span>
        <code className="ml-auto hidden shrink-0 text-xs sm:inline">{tool.name}{tool.ms !== undefined && ` ${tool.ms} ms`}</code>
      </summary>
      <pre className="my-1 max-h-64 overflow-auto rounded-lg bg-ink p-3 text-xs whitespace-pre-wrap text-leaf-100">{JSON.stringify({ input: tool.args, output: tool.result }, null, 2)}</pre>
    </details>
  );
}
