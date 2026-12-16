import crypto from "node:crypto";
import type { Types } from "mongoose";
import { z } from "zod";
import { type AuthContext, hashPassword, signToken, verifyPassword } from "../auth";
import { config } from "../config";
import { AppError } from "../errors";
import { Academy, Member, SignupCode, User } from "../models";
import { sendMail } from "../mailer";

const email = z.string().trim().toLowerCase().email("이메일 형식이 올바르지 않습니다.");
const password = z.string().min(8, "비밀번호는 8자 이상이어야 합니다.").max(100);

export const academySignupSchema = z.object({
  academyName: z.string().trim().min(1, "업체 이름을 입력하세요.").max(100),
  email,
  password,
});

export const memberSignupSchema = z.object({
  code: z.string().trim().toUpperCase().min(1, "가입 코드를 입력하세요."),
  email,
  password,
  consent: z.literal(true, { message: "신분확인 사진 처리에 동의해야 가입할 수 있습니다." }),
});

export const loginSchema = z.object({ email, password: z.string().min(1) });
export const resetRequestSchema = z.object({ email });
export const resetConfirmSchema = z.object({ token: z.string().min(1), password });

export interface LoginResult {
  token: string;
  role: AuthContext["role"];
  academyId: string;
  memberId: string | null;
}

async function issue(ctx: AuthContext): Promise<LoginResult> {
  return {
    token: await signToken(ctx),
    role: ctx.role,
    academyId: ctx.academyId.toString(),
    memberId: ctx.memberId?.toString() ?? null,
  };
}

async function assertEmailFree(address: string) {
  if (await User.exists({ email: address })) throw new AppError("EMAIL_DUPLICATED");
}

function isDuplicateKey(err: unknown): boolean {
  return typeof err === "object" && err !== null && (err as { code?: number }).code === 11000;
}

/** FR-A8: 누구나 업체로 가입할 수 있다. */
export async function signupAcademy(input: z.infer<typeof academySignupSchema>) {
  await assertEmailFree(input.email);
  const academy = await Academy.create({ name: input.academyName });
  try {
    const user = await User.create({
      academyId: academy._id,
      role: "ACADEMY",
      email: input.email,
      passwordHash: await hashPassword(input.password),
    });
    return issue({ userId: user._id, academyId: academy._id, role: "ACADEMY", memberId: null });
  } catch (err) {
    await Academy.deleteOne({ _id: academy._id });
    if (isDuplicateKey(err)) throw new AppError("EMAIL_DUPLICATED");
    throw err;
  }
}

/** FR-A9, FR-A10: 업체가 발급한 1회용 코드로 회원 계정을 만든다. */
export async function signupMember(input: z.infer<typeof memberSignupSchema>) {
  await assertEmailFree(input.email);
  const now = new Date();
  // 코드를 먼저 원자적으로 "사용됨" 처리해 같은 코드로 두 번 가입하는 것을 막는다.
  const code = await SignupCode.findOneAndUpdate(
    { code: input.code, usedAt: null, expiresAt: { $gt: now } },
    { $set: { usedAt: now } },
    { returnDocument: "after" },
  );
  if (!code) throw new AppError("INVALID_SIGNUP_CODE");

  const release = () => SignupCode.updateOne({ _id: code._id }, { $set: { usedAt: null } });
  const member = await Member.findOne({ _id: code.memberId, status: "ACTIVE", userId: null });
  if (!member) {
    await release();
    throw new AppError("INVALID_SIGNUP_CODE");
  }
  let user;
  try {
    user = await User.create({
      academyId: code.academyId,
      role: "MEMBER",
      email: input.email,
      passwordHash: await hashPassword(input.password),
    });
  } catch (err) {
    await release();
    if (isDuplicateKey(err)) throw new AppError("EMAIL_DUPLICATED");
    throw err;
  }
  const linked = await Member.updateOne(
    { _id: member._id, userId: null },
    { $set: { userId: user._id, consentAt: now } },
  );
  if (linked.modifiedCount === 0) {
    await User.deleteOne({ _id: user._id });
    await release();
    throw new AppError("ALREADY_LINKED");
  }
  return issue({ userId: user._id, academyId: code.academyId, role: "MEMBER", memberId: member._id });
}

let dummyHash: string | undefined;

/**
 * FR-A2~A6: 이메일 없음과 비밀번호 틀림은 같은 401로 응답한다.
 * 5회 연속 실패하면 15분간 잠근다.
 */
export async function login(input: z.infer<typeof loginSchema>, now = new Date()) {
  const user = await User.findOne({ email: input.email });
  if (!user) {
    // 존재 여부가 응답 시간으로 드러나지 않도록 해시 비교를 한 번 수행한다.
    dummyHash ??= await hashPassword("timing-equalizer");
    await verifyPassword(input.password, dummyHash);
    throw new AppError("INVALID_CREDENTIALS");
  }
  if (user.lockedUntil && user.lockedUntil > now) throw new AppError("TOO_MANY_REQUESTS",
    "로그인 시도가 너무 많습니다. 잠시 후 다시 시도해 주세요.");

  if (!(await verifyPassword(input.password, user.passwordHash))) {
    // 동시 요청에도 실패 횟수가 빠짐없이 쌓이도록 원자적으로 센다.
    const after = await User.findOneAndUpdate(
      { _id: user._id },
      { $inc: { failedLoginCount: 1 } },
      { returnDocument: "after", projection: { failedLoginCount: 1 } },
    ).lean();
    if ((after?.failedLoginCount ?? 0) >= config.loginMaxFailures) {
      await User.updateOne(
        { _id: user._id },
        { $set: { failedLoginCount: 0, lockedUntil: new Date(now.getTime() + config.loginLockMinutes * 60_000) } },
      );
    }
    throw new AppError("INVALID_CREDENTIALS");
  }

  let memberId: Types.ObjectId | null = null;
  if (user.role === "MEMBER") {
    const member = await Member.findOne({ userId: user._id, status: "ACTIVE" }).select("_id");
    if (!member) throw new AppError("INVALID_CREDENTIALS");
    memberId = member._id;
  }
  await User.updateOne(
    { _id: user._id },
    { $set: { failedLoginCount: 0, lockedUntil: null, lastLoginAt: now } },
  );
  return issue({ userId: user._id, academyId: user.academyId, role: user.role, memberId });
}

const sha256 = (v: string) => crypto.createHash("sha256").update(v).digest("hex");

/** FR-A7: 가입 여부와 관계없이 같은 응답을 준다. */
export async function requestPasswordReset(input: z.infer<typeof resetRequestSchema>) {
  const user = await User.findOne({ email: input.email });
  if (!user) return;
  const token = crypto.randomBytes(32).toString("base64url");
  await User.updateOne(
    { _id: user._id },
    {
      $set: {
        resetTokenHash: sha256(token),
        resetTokenExpiresAt: new Date(Date.now() + config.passwordResetMinutes * 60_000),
      },
    },
  );
  const link = `${config.appUrl}/reset-password?token=${token}`;
  await sendMail({
    to: user.email,
    subject: "[tennisapp] 비밀번호 재설정",
    text: `아래 링크에서 ${config.passwordResetMinutes}분 안에 비밀번호를 다시 설정하세요.\n${link}`,
  });
}

export async function confirmPasswordReset(input: z.infer<typeof resetConfirmSchema>) {
  const user = await User.findOneAndUpdate(
    { resetTokenHash: sha256(input.token), resetTokenExpiresAt: { $gt: new Date() } },
    {
      $set: {
        passwordHash: await hashPassword(input.password),
        resetTokenHash: null,
        resetTokenExpiresAt: null,
        failedLoginCount: 0,
        lockedUntil: null,
        // 이 시각 이전에 발급된 토큰은 모두 무효가 된다 (src/lib/auth.ts authenticate)
        passwordChangedAt: new Date(),
      },
    },
  );
  if (!user) throw new AppError("INVALID_RESET_TOKEN");
}
