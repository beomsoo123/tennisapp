import { authenticate } from "@/lib/auth";
import { handler, oid, parseBody } from "@/lib/http";
import { adjust, adjustmentSchema } from "@/lib/services/enrollments";

type Ctx = { params: Promise<{ id: string }> };

/** §4.7 수동 차감(delta>0)·복구(delta<0). 사유 필수. */
export const POST = handler<Ctx>(async (req, { params }) => {
  const ctx = await authenticate(req, "ACADEMY");
  const id = oid((await params).id);
  return Response.json(await adjust(ctx, id, await parseBody(req, adjustmentSchema)), { status: 201 });
});
