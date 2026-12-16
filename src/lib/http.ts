import mongoose, { Types } from "mongoose";
import { unstable_rethrow } from "next/navigation";
import { ZodError, type ZodType } from "zod";
import { connectDb } from "./db";
import { AppError } from "./errors";

export function errorResponse(err: unknown): Response {
  if (err instanceof AppError) {
    return Response.json(
      { error: { code: err.code, message: err.message, details: err.details } },
      { status: err.status },
    );
  }
  if (err instanceof ZodError) {
    return Response.json(
      {
        error: {
          code: "VALIDATION_ERROR",
          message: err.issues[0]?.message ?? "입력값이 올바르지 않습니다.",
          details: err.issues.map((i) => ({ path: i.path.join("."), message: i.message })),
        },
      },
      { status: 400 },
    );
  }
  if (err instanceof mongoose.Error.CastError) {
    return Response.json(
      { error: { code: "NOT_FOUND", message: "대상을 찾을 수 없습니다." } },
      { status: 404 },
    );
  }
  console.error(err);
  return Response.json(
    { error: { code: "INTERNAL_ERROR", message: "서버 오류가 발생했습니다." } },
    { status: 500 },
  );
}

/** Route Handler 공통 래퍼: DB 연결, 에러를 명세 §6.2 형식으로 변환 */
export function handler<C>(fn: (req: Request, ctx: C) => Promise<Response>) {
  return async (req: Request, ctx: C): Promise<Response> => {
    try {
      await connectDb();
      return await fn(req, ctx);
    } catch (err) {
      // 빌드 시 프리렌더 중단 신호 같은 Next.js 내부 에러는 삼키지 않고 Next.js에 돌려준다.
      unstable_rethrow(err);
      return errorResponse(err);
    }
  };
}

export async function parseBody<T>(req: Request, schema: ZodType<T>): Promise<T> {
  let raw: unknown;
  try {
    raw = await req.json();
  } catch {
    throw new AppError("VALIDATION_ERROR", "JSON 본문이 필요합니다.");
  }
  return schema.parse(raw);
}

export function oid(id: string): Types.ObjectId {
  if (!Types.ObjectId.isValid(id)) throw new AppError("NOT_FOUND");
  return new Types.ObjectId(id);
}

export function clientIp(req: Request): string {
  return (
    req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    req.headers.get("x-real-ip") ||
    "local"
  );
}

/**
 * IP당 요청 수 제한 (FR-A6). 프로세스 메모리 기반이라 서버 인스턴스가 여러 대면
 * 인스턴스마다 따로 센다. 여러 대로 운영하면 Redis 등 공유 저장소로 옮겨야 한다.
 */
const buckets = new Map<string, { count: number; resetAt: number }>();
export function rateLimit(key: string, limit: number, windowMs: number): void {
  const now = Date.now();
  const b = buckets.get(key);
  if (!b || b.resetAt <= now) {
    buckets.set(key, { count: 1, resetAt: now + windowMs });
    if (buckets.size > 10_000) {
      for (const [k, v] of buckets) if (v.resetAt <= now) buckets.delete(k);
    }
    return;
  }
  b.count += 1;
  if (b.count > limit) throw new AppError("TOO_MANY_REQUESTS");
}
