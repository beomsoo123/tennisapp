import { authenticate } from "@/lib/auth";
import { handler, parseBody } from "@/lib/http";
import { createEvent, eventCreateSchema, eventRangeSchema, listEvents } from "@/lib/services/events";

export const GET = handler(async (req) => {
  const ctx = await authenticate(req);
  const range = eventRangeSchema.parse(Object.fromEntries(new URL(req.url).searchParams));
  return Response.json(await listEvents(ctx, range));
});

export const POST = handler(async (req) => {
  const ctx = await authenticate(req, "ACADEMY");
  return Response.json(await createEvent(ctx, await parseBody(req, eventCreateSchema)), { status: 201 });
});
