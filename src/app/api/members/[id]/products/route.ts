import { authenticate } from "@/lib/auth";
import { handler, oid, parseBody } from "@/lib/http";
import { enroll, enrollSchema } from "@/lib/services/enrollments";

type Ctx = { params: Promise<{ id: string }> };

/** §4.5 수강권 결제 등록. 정기형이면 schedule을 함께 보낸다. */
export const POST = handler<Ctx>(async (req, { params }) => {
  const ctx = await authenticate(req, "ACADEMY");
  const id = oid((await params).id);
  return Response.json(await enroll(ctx, id, await parseBody(req, enrollSchema)), { status: 201 });
});
