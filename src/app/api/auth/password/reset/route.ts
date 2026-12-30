import { clientIp, handler, parseBody, rateLimit } from "@/lib/http";
import { FEATURES, PASSWORD_RESET_NOT_READY } from "@/lib/features";
import { requestPasswordReset, resetRequestSchema } from "@/lib/services/auth";

/** FR-A7: 가입 여부와 관계없이 같은 응답 */
export const POST = handler(async (req) => {
  // 메일 연결 전에는 보냈다고 속이지 않고 준비 중이라고 답한다 (lib/features.ts)
  if (!FEATURES.passwordResetMail) {
    return Response.json({ error: { code: "NOT_READY", message: PASSWORD_RESET_NOT_READY } }, { status: 503 });
  }
  rateLimit(`reset:${clientIp(req)}`, 5, 15 * 60_000);
  await requestPasswordReset(await parseBody(req, resetRequestSchema));
  return Response.json({ ok: true, message: "가입된 이메일이면 재설정 링크를 보냈습니다." });
});
