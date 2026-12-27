import { type Cart, type Me, type Order, STATUS_LABEL } from "./api";

type Props = { me: Me; cart: Cart | null; order: Order | null; busy: boolean; onQuantity: (dishId: string, quantity: number) => void; onCancel: (id: string) => void };

export function CartPanel({ me, cart, order, busy, onQuantity, onCancel }: Props) {
  const done = order?.timeline.findIndex((s) => s.status === order.status) ?? -1;
  return (
    <div className="grid content-start gap-4">
      <section aria-label="Cart" className="rounded-2xl border border-leaf-200 bg-white p-5">
        <h2 className="font-display text-xl font-bold">Your cart</h2>
        {!cart || cart.empty ? <p className="mt-2 text-muted">Nothing here yet. Tell Genie what you feel like eating.</p> : (
          <>
            <p className="text-sm text-muted">from {cart.restaurant?.name}</p>
            <ul className="mt-3 divide-y divide-leaf-100">
              {cart.items.map((i) => (
                <li key={i.dish_id} className="flex items-center gap-3 py-3">
                  <span className="min-w-0 flex-1">{i.name}<span className="block text-sm text-muted">₹{i.unit_price} each</span></span>
                  <span className="flex items-center rounded-lg border border-leaf-200">
                    <button disabled={busy} aria-label={`One less ${i.name}`} onClick={() => onQuantity(i.dish_id, i.quantity - 1)} className="size-10 text-lg">−</button>
                    <span className="w-6 text-center tabular-nums">{i.quantity}</span>
                    <button disabled={busy} aria-label={`One more ${i.name}`} onClick={() => onQuantity(i.dish_id, i.quantity + 1)} className="size-10 text-lg">+</button>
                  </span>
                  <span className="w-14 text-right tabular-nums">₹{i.line_total}</span>
                </li>
              ))}
            </ul>
            <p className="flex justify-between border-t border-leaf-200 pt-3 text-lg font-bold"><span>Total</span><span className="tabular-nums">₹{cart.total}</span></p>
            <p className="mt-1 text-sm text-muted">About {cart.eta_minutes} minutes to {cart.delivery_address}</p>
          </>
        )}
      </section>
      {order && (
        <section aria-label="Latest order" className="rounded-2xl border border-leaf-200 bg-white p-5">
          <h2 className="font-display text-xl font-bold">{STATUS_LABEL[order.status]}</h2>
          <p className="text-sm text-muted">{order.restaurant}, ₹{order.total}, {order.order_id}</p>
          {order.status !== "CANCELLED" && (
            <ol className="mt-4 grid grid-cols-5 gap-1" aria-hidden>{order.timeline.map((s, i) => <li key={s.status} className={`h-1.5 rounded-full ${i <= done ? "bg-leaf-600" : "bg-leaf-100"}`} />)}</ol>
          )}
          {order.can_cancel && <button onClick={() => onCancel(order.order_id)} className="btn-soft mt-4 w-full">Cancel this order</button>}
          <p className="mt-3 text-xs text-muted">Simulated delivery: about 5 minutes from start to finish.</p>
        </section>
      )}
      <section aria-label="Rules" className="rounded-2xl bg-leaf-100 p-5 text-sm">
        <h2 className="font-display text-base font-bold">Always checked</h2>
        <p className="mt-1">Diet: {me.diet}. Avoiding: {me.allergens.length ? me.allergens.join(", ").replaceAll("_", " ") : "nothing listed"}. Budget: {me.budget ? `₹${me.budget}` : "not set"}.</p>
      </section>
    </div>
  );
}
