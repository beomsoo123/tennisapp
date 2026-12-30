import { config } from "@/lib/config";
import { handler } from "@/lib/http";
import { sendDueReminders } from "@/lib/services/reminders";

/**
 * 예약 알림 보내기. Vercel Schedules가 15분마다 부른다 (vercel.json "schedules").
 * 공개 주소이므로 Vercel이 붙여 보내는 Authorization: Bearer <CRON_SECRET>을 꼭 확인한다.
 * CRON_SECRET이 없거나 짧으면 항상 거절한다.
 */
async function run(req: Request) {
  const secret = config.cronSecret;
  if (secret.length < 16 || req.headers.get("authorization") !== `Bearer ${secret}`) {
    return new Response("Unauthorized", { status: 401 });
  }
  return Response.json(await sendDueReminders());
}

export const POST = handler(run);
export const GET = handler(run);
