import { authenticate } from "@/lib/auth";
import { handler, parseBody } from "@/lib/http";
import { coachCreateSchema, createCoach, listCoaches } from "@/lib/services/catalog";

export const GET = handler(async (req) => {
  return Response.json(await listCoaches(await authenticate(req, "ACADEMY")));
});

export const POST = handler(async (req) => {
  const ctx = await authenticate(req, "ACADEMY");
  return Response.json(await createCoach(ctx, await parseBody(req, coachCreateSchema)), { status: 201 });
});
