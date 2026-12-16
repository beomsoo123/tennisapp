import { authenticate } from "@/lib/auth";
import { handler, parseBody } from "@/lib/http";
import { createLesson, lessonCreateSchema, lessonRangeSchema, listLessons } from "@/lib/services/lessons";

export const GET = handler(async (req) => {
  const ctx = await authenticate(req);
  const range = lessonRangeSchema.parse(Object.fromEntries(new URL(req.url).searchParams));
  return Response.json(await listLessons(ctx, range));
});

export const POST = handler(async (req) => {
  const ctx = await authenticate(req);
  return Response.json(await createLesson(ctx, await parseBody(req, lessonCreateSchema)), { status: 201 });
});
