import { authenticate } from "@/lib/auth";
import { handler, oid, parseBody } from "@/lib/http";
import { coachUpdateSchema, updateCoach } from "@/lib/services/catalog";

type Ctx = { params: Promise<{ id: string }> };

export const PATCH = handler<Ctx>(async (req, { params }) => {
  const ctx = await authenticate(req, "ACADEMY");
  const { id } = await params;
  return Response.json(await updateCoach(ctx, oid(id), await parseBody(req, coachUpdateSchema)));
});
