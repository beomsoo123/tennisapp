import { authenticate } from "@/lib/auth";
import { handler, oid, parseBody } from "@/lib/http";
import { changeStatus, statusChangeSchema } from "@/lib/services/enrollments";

type Ctx = { params: Promise<{ id: string }> };

/** §4.6 휴회(PAUSE, REMOVE_PAUSE), 양도(TRANSFER), 환불(REFUND) */
export const PATCH = handler<Ctx>(async (req, { params }) => {
  const ctx = await authenticate(req, "ACADEMY");
  const id = oid((await params).id);
  return Response.json(await changeStatus(ctx, id, await parseBody(req, statusChangeSchema)));
});
