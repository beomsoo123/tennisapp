import { tokenCookie } from "@/lib/auth";
import { clientIp, handler, parseBody, rateLimit } from "@/lib/http";
import { memberSignupSchema, signupMember } from "@/lib/services/auth";

/** 개인회원 가입. 바로 로그인되고, 화면은 아카데미 연결 코드 입력으로 넘어간다. */
export const POST = handler(async (req) => {
  rateLimit(`signup:${clientIp(req)}`, 10, 60 * 60_000);
  const res = await signupMember(await parseBody(req, memberSignupSchema));
  return Response.json(res, { status: 201, headers: { "Set-Cookie": tokenCookie(res.token) } });
});
