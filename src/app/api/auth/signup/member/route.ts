import { tokenCookie } from "@/lib/auth";
import { clientIp, handler, parseBody, rateLimit } from "@/lib/http";
import { memberSignupSchema, signupMember } from "@/lib/services/auth";

export const POST = handler(async (req) => {
  rateLimit(`signup:${clientIp(req)}`, 10, 60 * 60_000);
  const res = await signupMember(await parseBody(req, memberSignupSchema));
  return Response.json(res, { status: 201, headers: { "Set-Cookie": tokenCookie(res.token) } });
});
