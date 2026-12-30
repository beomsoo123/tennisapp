import { authenticate } from "@/lib/auth";
import { handler } from "@/lib/http";
import { completePast } from "@/lib/services/lessons";

/** 업체: 끝난 레슨의 남은 예약을 모두 완료 처리 (1회씩 차감) */
export const POST = handler(async (req) => {
  const ctx = await authenticate(req, "ACADEMY");
  return Response.json(await completePast(ctx));
});
