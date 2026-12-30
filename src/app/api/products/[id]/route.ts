import { authenticate } from "@/lib/auth";
import { handler, oid, parseBody } from "@/lib/http";
import { deleteProduct, productUpdateSchema, updateProduct } from "@/lib/services/catalog";

type Ctx = { params: Promise<{ id: string }> };

export const PATCH = handler<Ctx>(async (req, { params }) => {
  const ctx = await authenticate(req, "ACADEMY");
  const id = oid((await params).id);
  return Response.json(await updateProduct(ctx, id, await parseBody(req, productUpdateSchema)));
});

/** 상품 삭제. 이미 결제된 수강권은 그대로 남는다. */
export const DELETE = handler<Ctx>(async (req, { params }) => {
  const ctx = await authenticate(req, "ACADEMY");
  return Response.json(await deleteProduct(ctx, oid((await params).id)));
});
