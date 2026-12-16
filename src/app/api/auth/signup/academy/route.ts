import { tokenCookie } from "@/lib/auth";
import { clientIp, handler, parseBody, rateLimit } from "@/lib/http";
import { academySignupSchema, signupAcademy } from "@/lib/services/auth";

export const POST = handler(async (req) => {
  rateLimit(`signup:${clientIp(req)}`, 10, 60 * 60_000);
  const res = await signupAcademy(await parseBody(req, academySignupSchema));
  return Response.json(res, { status: 201, headers: { "Set-Cookie": tokenCookie(res.token) } });
});
