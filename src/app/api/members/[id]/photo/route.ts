import { authenticate } from "@/lib/auth";
import { AppError } from "@/lib/errors";
import { handler, oid } from "@/lib/http";
import { deletePhoto, readPhoto, savePhoto } from "@/lib/services/members";

type Ctx = { params: Promise<{ id: string }> };

/** BR-16: 신분확인 사진은 업체 계정만 본다. 캐시되지 않게 한다. */
export const GET = handler<Ctx>(async (req, { params }) => {
  const ctx = await authenticate(req, "ACADEMY");
  const { data, type } = await readPhoto(ctx, oid((await params).id));
  return new Response(new Uint8Array(data), {
    headers: { "Content-Type": type, "Cache-Control": "private, no-store" },
  });
});

export const POST = handler<Ctx>(async (req, { params }) => {
  const ctx = await authenticate(req, "ACADEMY");
  const form = await req.formData().catch(() => null);
  const file = form?.get("file");
  if (!(file instanceof File)) throw new AppError("VALIDATION_ERROR", "사진 파일이 필요합니다.");
  await savePhoto(ctx, oid((await params).id), file);
  return Response.json({ ok: true }, { status: 201 });
});

export const DELETE = handler<Ctx>(async (req, { params }) => {
  const ctx = await authenticate(req, "ACADEMY");
  await deletePhoto(ctx, oid((await params).id));
  return new Response(null, { status: 204 });
});
