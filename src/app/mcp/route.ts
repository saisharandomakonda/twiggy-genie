import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { bearer, userFromToken } from "@/lib/auth";
import { createTwiggyServer } from "@/lib/mcp";

export const maxDuration = 60;
const CORS = {
  "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Methods": "POST, OPTIONS", "Access-Control-Expose-Headers": "Mcp-Session-Id",
  "Access-Control-Allow-Headers": "Authorization, Content-Type, Accept, Mcp-Session-Id, Mcp-Protocol-Version, Last-Event-ID",
};
const rpcError = (status: number, message: string, headers = {}) =>
  Response.json({ jsonrpc: "2.0", id: null, error: { code: -32000, message } }, { status, headers: { ...CORS, ...headers } });

// Only a bearer token works here, never the web cookie, so another website can't use a visitor's login.
export async function POST(req: Request) {
  const user = await userFromToken(bearer(req));
  if (!user) return rpcError(401, "Send a valid token: Authorization: Bearer <token>", { "WWW-Authenticate": 'Bearer realm="twiggy"' });

  const server = createTwiggyServer(user);
  const transport = new WebStandardStreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
  await server.connect(transport);
  const res = await transport.handleRequest(req);
  const headers = new Headers(res.headers);
  Object.entries(CORS).forEach(([k, v]) => headers.set(k, v));
  return new Response(res.body, { status: res.status, headers });
}

export const GET = () => rpcError(405, "This server is stateless. Use POST.", { Allow: "POST" });
export const DELETE = GET;
export const OPTIONS = () => new Response(null, { status: 204, headers: CORS });
