import { authenticate } from "@/lib/auth";
import { handler, parseBody } from "@/lib/http";
import { announcementSchema, listAnnouncements, sendAnnouncement } from "@/lib/services/announcements";

/** 업체: 최근 보낸 공지 10개 */
export const GET = handler(async (req) => {
  return Response.json(await listAnnouncements(await authenticate(req, "ACADEMY")));
});

/** 업체: 공지 보내기 (앱 알림 + 알림함) */
export const POST = handler(async (req) => {
  const ctx = await authenticate(req, "ACADEMY");
  return Response.json(await sendAnnouncement(ctx, await parseBody(req, announcementSchema)), { status: 201 });
});
