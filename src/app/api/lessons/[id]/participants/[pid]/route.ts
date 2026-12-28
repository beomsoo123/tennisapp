import { authenticate } from "@/lib/auth";
import { handler, oid, parseBody } from "@/lib/http";
import { participantUpdateSchema, updateParticipant } from "@/lib/services/lessons";

type Ctx = { params: Promise<{ id: string; pid: string }> };

/** 업체: 완료·노쇼·취소. 회원은 취소 신청(cancel-request)을 쓴다. */
export const PATCH = handler<Ctx>(async (req, { params }) => {
  const ctx = await authenticate(req);
  const { id, pid } = await params;
  return Response.json(
    await updateParticipant(ctx, oid(id), oid(pid), await parseBody(req, participantUpdateSchema)),
  );
});
