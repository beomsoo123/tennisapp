import { authenticate } from "@/lib/auth";
import { handler, parseBody } from "@/lib/http";
import { createMember, listMembers, memberCreateSchema, memberListSchema } from "@/lib/services/members";

export const GET = handler(async (req) => {
  const ctx = await authenticate(req, "ACADEMY");
  const query = memberListSchema.parse(Object.fromEntries(new URL(req.url).searchParams));
  return Response.json(await listMembers(ctx, query));
});

export const POST = handler(async (req) => {
  const ctx = await authenticate(req, "ACADEMY");
  return Response.json(await createMember(ctx, await parseBody(req, memberCreateSchema)), { status: 201 });
});
