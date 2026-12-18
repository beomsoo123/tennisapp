import { authenticate } from "@/lib/auth";
import { handler } from "@/lib/http";
import { availabilityQuerySchema, listAvailability } from "@/lib/services/availability";

/** 레슨 가능 시간. 업체·회원 모두 볼 수 있다 (비어 있는 시각만 알려 주고 누가 예약했는지는 담지 않는다). */
export const GET = handler(async (req) => {
  const ctx = await authenticate(req);
  const query = availabilityQuerySchema.parse(Object.fromEntries(new URL(req.url).searchParams));
  return Response.json(await listAvailability(ctx, query));
});
