import { authenticate } from "@/lib/auth";
import { handler } from "@/lib/http";
import { listNotifications, markAllRead, unreadCount } from "@/lib/services/notify";

/** 알림함: 최근 50개와 안 읽은 수. ?count=1이면 안 읽은 수만 (메뉴 배지용). */
export const GET = handler(async (req) => {
  const ctx = await authenticate(req);
  if (new URL(req.url).searchParams.get("count") === "1") return Response.json({ unread: await unreadCount(ctx.userId) });
  return Response.json(await listNotifications(ctx.userId));
});

/** 모두 읽음으로 */
export const POST = handler(async (req) => {
  const ctx = await authenticate(req);
  await markAllRead(ctx.userId);
  return Response.json({ ok: true });
});
