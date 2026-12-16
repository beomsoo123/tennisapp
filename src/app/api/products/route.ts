import { authenticate } from "@/lib/auth";
import { handler, parseBody } from "@/lib/http";
import { createProduct, listProducts, productCreateSchema } from "@/lib/services/catalog";

export const GET = handler(async (req) => {
  return Response.json(await listProducts(await authenticate(req, "ACADEMY")));
});

export const POST = handler(async (req) => {
  const ctx = await authenticate(req, "ACADEMY");
  return Response.json(await createProduct(ctx, await parseBody(req, productCreateSchema)), { status: 201 });
});
