import { authenticateAccount, tokenCookie } from "@/lib/auth";
import { clientIp, handler, parseBody, rateLimit } from "@/lib/http";
import { issue } from "@/lib/services/auth";
import { joinAcademy, joinSchema } from "@/lib/services/join";

/** 연결 코드로 아카데미에 연결한다. 토큰에 아카데미가 들어가야 하므로 새 토큰을 쿠키로 준다. */
export const POST = handler(async (req) => {
  // 6자리 코드를 하나씩 맞혀 보는 것을 막는다.
  rateLimit(`join:${clientIp(req)}`, 10, 15 * 60_000);
  const account = await authenticateAccount(req);
  const joined = await joinAcademy(account, await parseBody(req, joinSchema));
  const res = await issue({ userId: account.userId, academyId: joined.academyId, role: "MEMBER", memberId: joined.memberId });
  return Response.json(
    { academyName: joined.academyName, linkedExisting: joined.linkedExisting },
    { headers: { "Set-Cookie": tokenCookie(res.token) } },
  );
});
