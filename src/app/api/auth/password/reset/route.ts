import { clientIp, handler, parseBody, rateLimit } from "@/lib/http";
import { requestPasswordReset, resetRequestSchema } from "@/lib/services/auth";

/** FR-A7: 가입 여부와 관계없이 같은 응답 */
export const POST = handler(async (req) => {
  rateLimit(`reset:${clientIp(req)}`, 5, 15 * 60_000);
  await requestPasswordReset(await parseBody(req, resetRequestSchema));
  return Response.json({ ok: true, message: "가입된 이메일이면 재설정 링크를 보냈습니다." });
});
