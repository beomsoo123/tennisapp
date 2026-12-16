import { authenticate } from "@/lib/auth";
import { handler, oid, parseBody } from "@/lib/http";
import { deleteMember, getMemberDetail, memberUpdateSchema, updateMember } from "@/lib/services/members";

type Ctx = { params: Promise<{ id: string }> };

export const GET = handler<Ctx>(async (req, { params }) => {
  const ctx = await authenticate(req, "ACADEMY");
  return Response.json(await getMemberDetail(ctx, oid((await params).id)));
});

export const PATCH = handler<Ctx>(async (req, { params }) => {
  const ctx = await authenticate(req, "ACADEMY");
  const id = oid((await params).id);
  return Response.json(await updateMember(ctx, id, await parseBody(req, memberUpdateSchema)));
});

export const DELETE = handler<Ctx>(async (req, { params }) => {
  const ctx = await authenticate(req, "ACADEMY");
  await deleteMember(ctx, oid((await params).id));
  return new Response(null, { status: 204 });
});
