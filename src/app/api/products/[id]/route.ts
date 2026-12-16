import { authenticate } from "@/lib/auth";
import { handler, oid, parseBody } from "@/lib/http";
import { productUpdateSchema, updateProduct } from "@/lib/services/catalog";

type Ctx = { params: Promise<{ id: string }> };

export const PATCH = handler<Ctx>(async (req, { params }) => {
  const ctx = await authenticate(req, "ACADEMY");
  const id = oid((await params).id);
  return Response.json(await updateProduct(ctx, id, await parseBody(req, productUpdateSchema)));
});
