import { authenticate } from "@/lib/auth";
import { handler, oid, parseBody } from "@/lib/http";
import { deleteEvent, eventUpdateSchema, updateEvent } from "@/lib/services/events";

type Ctx = { params: Promise<{ id: string }> };

export const PATCH = handler<Ctx>(async (req, { params }) => {
  const ctx = await authenticate(req, "ACADEMY");
  const id = oid((await params).id);
  return Response.json(await updateEvent(ctx, id, await parseBody(req, eventUpdateSchema)));
});

export const DELETE = handler<Ctx>(async (req, { params }) => {
  const ctx = await authenticate(req, "ACADEMY");
  await deleteEvent(ctx, oid((await params).id));
  return new Response(null, { status: 204 });
});
