import { clientIp, handler, parseBody, rateLimit } from "@/lib/http";
import { confirmPasswordReset, resetConfirmSchema } from "@/lib/services/auth";

export const POST = handler(async (req) => {
  rateLimit(`reset-confirm:${clientIp(req)}`, 10, 15 * 60_000);
  await confirmPasswordReset(await parseBody(req, resetConfirmSchema));
  return Response.json({ ok: true });
});
