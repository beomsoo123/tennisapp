import bcrypt from "bcryptjs";
import { SignJWT, jwtVerify } from "jose";
import { Types } from "mongoose";
import { config } from "./config";
import { AppError } from "./errors";
import { Member, User } from "./models";

export type Role = "ACADEMY" | "MEMBER";

/**
 * 토큰에 담긴 계정 정보. 개인회원은 아카데미에 연결하기 전까지 academyId가 null이다.
 * 그런 계정은 아카데미 연결(services/join.ts)만 할 수 있다.
 */
export interface AccountClaims {
  userId: Types.ObjectId;
  academyId: Types.ObjectId | null;
  role: Role;
  memberId: Types.ObjectId | null;
  issuedAt?: number;
}

/** 서비스 계층에 넘기는 인증 문맥. 아카데미가 있는 계정만 여기까지 온다. */
export interface AuthContext {
  userId: Types.ObjectId;
  academyId: Types.ObjectId;
  role: Role;
  /** MEMBER일 때만 존재 */
  memberId: Types.ObjectId | null;
  /** 토큰 발급 시각(초) */
  issuedAt?: number;
}

export const TOKEN_COOKIE = "tennis_token";
const secret = () => new TextEncoder().encode(config.jwtSecret);

export async function hashPassword(password: string): Promise<string> {
  return bcrypt.hash(password, 10);
}

export async function verifyPassword(password: string, hash: string): Promise<boolean> {
  return bcrypt.compare(password, hash);
}

export async function signToken(ctx: AccountClaims): Promise<string> {
  return new SignJWT({
    academyId: ctx.academyId?.toString() ?? null,
    role: ctx.role,
    memberId: ctx.memberId?.toString() ?? null,
  })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(ctx.userId.toString())
    .setIssuedAt()
    .setExpirationTime(`${config.tokenTtlSeconds}s`)
    .sign(secret());
}

export async function verifyToken(token: string): Promise<AccountClaims> {
  try {
    const { payload } = await jwtVerify(token, secret(), { algorithms: ["HS256"] });
    const role = payload.role;
    if (typeof payload.sub !== "string" || (role !== "ACADEMY" && role !== "MEMBER")) {
      throw new Error("bad payload");
    }
    return {
      userId: new Types.ObjectId(payload.sub),
      academyId: payload.academyId ? new Types.ObjectId(String(payload.academyId)) : null,
      role,
      memberId: payload.memberId ? new Types.ObjectId(String(payload.memberId)) : null,
      issuedAt: payload.iat,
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
  return authenticateToken(readToken(req), ...roles);
}

/** 아카데미에 아직 연결되지 않은 계정도 받아 준다 (아카데미 연결 화면 전용). */
export async function authenticateAccount(req: Request): Promise<AccountClaims> {
  return checkAccount(readToken(req));
}

/** 토큰이 유효하고, 계정이 남아 있고, 비밀번호를 바꾸기 전 토큰이 아닌지 */
async function checkAccount(token: string | null | undefined, ...roles: Role[]): Promise<AccountClaims> {
  if (!token) throw new AppError("UNAUTHORIZED");
  const claims = await verifyToken(token);
  if (roles.length > 0 && !roles.includes(claims.role)) throw new AppError("FORBIDDEN");
  // 계정이 지워졌거나 비밀번호를 바꾼 뒤라면 예전 토큰은 쓸 수 없다.
  const user = await User.findById(claims.userId, { passwordChangedAt: 1 }).lean();
  if (!user) throw new AppError("UNAUTHORIZED");
  if (user.passwordChangedAt && (claims.issuedAt ?? 0) * 1000 < user.passwordChangedAt.getTime() - 1000) {
    throw new AppError("UNAUTHORIZED");
  }
  return claims;
}

/** 서버 컴포넌트처럼 Request 객체가 없는 곳에서 쿠키 값으로 인증한다. */
export async function authenticateToken(token: string | null | undefined, ...roles: Role[]): Promise<AuthContext> {
  const claims = await checkAccount(token, ...roles);
  if (!claims.academyId) throw new AppError("NO_ACADEMY");
  const ctx: AuthContext = { ...claims, academyId: claims.academyId };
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
