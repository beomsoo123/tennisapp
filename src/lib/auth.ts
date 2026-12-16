import bcrypt from "bcryptjs";
import { SignJWT, jwtVerify } from "jose";
import { Types } from "mongoose";
import { config } from "./config";
import { AppError } from "./errors";
import { Member } from "./models";

export type Role = "ACADEMY" | "MEMBER";

/** 서비스 계층에 넘기는 인증 문맥 */
export interface AuthContext {
  userId: Types.ObjectId;
  academyId: Types.ObjectId;
  role: Role;
  /** MEMBER일 때만 존재 */
  memberId: Types.ObjectId | null;
}

export const TOKEN_COOKIE = "tennis_token";
const secret = () => new TextEncoder().encode(config.jwtSecret);

export async function hashPassword(password: string): Promise<string> {
  return bcrypt.hash(password, 10);
}

export async function verifyPassword(password: string, hash: string): Promise<boolean> {
  return bcrypt.compare(password, hash);
}

export async function signToken(ctx: AuthContext): Promise<string> {
  return new SignJWT({
    academyId: ctx.academyId.toString(),
    role: ctx.role,
    memberId: ctx.memberId?.toString() ?? null,
  })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(ctx.userId.toString())
    .setIssuedAt()
    .setExpirationTime(`${config.tokenTtlSeconds}s`)
    .sign(secret());
}

export async function verifyToken(token: string): Promise<AuthContext> {
  try {
    const { payload } = await jwtVerify(token, secret(), { algorithms: ["HS256"] });
    const role = payload.role;
    if (typeof payload.sub !== "string" || (role !== "ACADEMY" && role !== "MEMBER")) {
      throw new Error("bad payload");
    }
    return {
      userId: new Types.ObjectId(payload.sub),
      academyId: new Types.ObjectId(String(payload.academyId)),
      role,
      memberId: payload.memberId ? new Types.ObjectId(String(payload.memberId)) : null,
    };
  } catch {
    throw new AppError("UNAUTHORIZED");
  }
}

function readToken(req: Request): string | null {
  const header = req.headers.get("authorization");
  if (header?.startsWith("Bearer ")) return header.slice(7).trim();
  const cookie = req.headers.get("cookie") ?? "";
  const match = cookie.split(/;\s*/).find((c) => c.startsWith(`${TOKEN_COOKIE}=`));
  return match ? decodeURIComponent(match.slice(TOKEN_COOKIE.length + 1)) : null;
}

/**
 * Bearer 헤더 또는 httpOnly 쿠키에서 토큰을 읽는다.
 * 회원 계정은 회원 레코드가 삭제(숨김)되면 더 이상 쓸 수 없다.
 */
export async function authenticate(req: Request, ...roles: Role[]): Promise<AuthContext> {
  const token = readToken(req);
  if (!token) throw new AppError("UNAUTHORIZED");
  const ctx = await verifyToken(token);
  if (roles.length > 0 && !roles.includes(ctx.role)) throw new AppError("FORBIDDEN");
  if (ctx.role === "MEMBER") {
    const member = await Member.exists({ _id: ctx.memberId, status: "ACTIVE" });
    if (!member) throw new AppError("UNAUTHORIZED");
  }
  return ctx;
}

export function tokenCookie(token: string): string {
  const secure = process.env.NODE_ENV === "production" ? "; Secure" : "";
  return `${TOKEN_COOKIE}=${encodeURIComponent(token)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${config.tokenTtlSeconds}${secure}`;
}

export function clearTokenCookie(): string {
  return `${TOKEN_COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0`;
}
