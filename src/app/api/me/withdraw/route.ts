import { authenticateAccount, clearTokenCookie } from "@/lib/auth";
import { clientIp, handler, parseBody, rateLimit } from "@/lib/http";
import { withdrawMember, withdrawSchema } from "@/lib/services/auth";

/** 개인회원 탈퇴 (비밀번호 확인). 아카데미에 아직 연결하지 않은 계정도 탈퇴할 수 있다. */
export const POST = handler(async (req) => {
  rateLimit(`withdraw:${clientIp(req)}`, 10, 15 * 60_000);
  const account = await authenticateAccount(req);
  await withdrawMember(account, await parseBody(req, withdrawSchema));
  return Response.json({ ok: true }, { headers: { "Set-Cookie": clearTokenCookie() } });
});
