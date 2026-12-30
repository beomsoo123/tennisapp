import { authenticate } from "@/lib/auth";
import { AppError } from "@/lib/errors";
import { handler } from "@/lib/http";
import { countRecipients, recipientsQuerySchema } from "@/lib/services/announcements";

/** 업체: 보내기 전에 몇 명이 받는지 (?target=ALL 또는 ?target=DATE&date=YYYY-MM-DD) */
export const GET = handler(async (req) => {
  const ctx = await authenticate(req, "ACADEMY");
  const q = Object.fromEntries(new URL(req.url).searchParams);
  const parsed = recipientsQuerySchema.safeParse(q);
  if (!parsed.success) throw new AppError("VALIDATION_ERROR", parsed.error.issues[0]?.message);
  return Response.json(await countRecipients(ctx, parsed.data));
});
