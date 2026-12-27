import { trackOrder } from "@/lib/commerce";
import { withUser } from "@/lib/http";
import { sse } from "@/lib/sse";

export const maxDuration = 300;

/** Pushes the latest order each time its status changes, until it is delivered or cancelled. */
export const GET = (req: Request) =>
  withUser(req, async (user) => {
    async function* updates() {
      let last = "";
      for (const end = Date.now() + 280_000; Date.now() < end; await new Promise((r) => setTimeout(r, 3000))) {
        const order = await trackOrder(user);
        if (order.status !== last) yield order;
        last = order.status;
        if (last === "DELIVERED" || last === "CANCELLED") return;
      }
    }
    await trackOrder(user); // a clear 404 when there is no order yet
    return sse(updates());
  });
