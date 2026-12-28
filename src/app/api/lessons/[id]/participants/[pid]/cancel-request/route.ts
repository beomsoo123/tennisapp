import { authenticate } from "@/lib/auth";
import { handler, oid, parseBody } from "@/lib/http";
import { cancelDecisionSchema, cancelRequestSchema, decideCancel, requestCancel } from "@/lib/services/lessons";

type Ctx = { params: Promise<{ id: string; pid: string }> };

/** 회원: 사유를 적어 본인 예약 취소를 신청한다. 바로 취소되지 않는다. */
export const POST = handler<Ctx>(async (req, { params }) => {
  const ctx = await authenticate(req, "MEMBER");
  const { id, pid } = await params;
  return Response.json(await requestCancel(ctx, oid(id), oid(pid), await parseBody(req, cancelRequestSchema)));
});

/** 업체: 취소 신청 승인(APPROVE) 또는 거절(REJECT). */
export const PATCH = handler<Ctx>(async (req, { params }) => {
  const ctx = await authenticate(req, "ACADEMY");
  const { id, pid } = await params;
  return Response.json(await decideCancel(ctx, oid(id), oid(pid), await parseBody(req, cancelDecisionSchema)));
});
