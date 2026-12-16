import { tokenCookie } from "@/lib/auth";
import { clientIp, handler, parseBody, rateLimit } from "@/lib/http";
import { login, loginSchema } from "@/lib/services/auth";

/** FR-A2, FR-A3, FR-A6 */
export const POST = handler(async (req) => {
  rateLimit(`login:${clientIp(req)}`, 20, 60_000);
  const res = await login(await parseBody(req, loginSchema));
  return Response.json(res, { headers: { "Set-Cookie": tokenCookie(res.token) } });
});
