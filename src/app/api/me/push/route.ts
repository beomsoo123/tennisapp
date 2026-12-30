import { z } from "zod";
import { authenticate } from "@/lib/auth";
import { handler, parseBody } from "@/lib/http";
import { removeSubscription, saveSubscription } from "@/lib/services/notify";

const subscriptionSchema = z.object({
  endpoint: z.string().url().max(2000),
  keys: z.object({ p256dh: z.string().min(1).max(200), auth: z.string().min(1).max(100) }),
});

/** 이 기기(브라우저)의 푸시 구독을 로그인한 계정에 등록한다. */
export const POST = handler(async (req) => {
  const ctx = await authenticate(req);
  await saveSubscription(ctx.userId, await parseBody(req, subscriptionSchema), req.headers.get("user-agent") ?? "");
  return Response.json({ ok: true });
});

/** 이 기기에서 알림 끄기 */
export const DELETE = handler(async (req) => {
  const ctx = await authenticate(req);
  const { endpoint } = await parseBody(req, z.object({ endpoint: z.string().max(2000) }));
  await removeSubscription(ctx.userId, endpoint);
  return Response.json({ ok: true });
});
