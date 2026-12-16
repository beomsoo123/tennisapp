import { authenticate } from "@/lib/auth";
import { handler, oid } from "@/lib/http";
import { issueSignupCode } from "@/lib/services/members";

type Ctx = { params: Promise<{ id: string }> };

export const POST = handler<Ctx>(async (req, { params }) => {
  const ctx = await authenticate(req, "ACADEMY");
  return Response.json(await issueSignupCode(ctx, oid((await params).id)), { status: 201 });
});
