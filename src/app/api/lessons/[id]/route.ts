import { authenticate } from "@/lib/auth";
import { handler, oid, parseBody } from "@/lib/http";
import { getLesson, lessonUpdateSchema, updateLesson } from "@/lib/services/lessons";

type Ctx = { params: Promise<{ id: string }> };

export const GET = handler<Ctx>(async (req, { params }) => {
  const ctx = await authenticate(req);
  return Response.json(await getLesson(ctx, oid((await params).id)));
});

export const PATCH = handler<Ctx>(async (req, { params }) => {
  const ctx = await authenticate(req, "ACADEMY");
  const id = oid((await params).id);
  return Response.json(await updateLesson(ctx, id, await parseBody(req, lessonUpdateSchema)));
});
