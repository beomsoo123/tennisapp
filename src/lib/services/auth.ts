import crypto from "node:crypto";
import type { Types } from "mongoose";
import { z } from "zod";
import { type AccountClaims, hashPassword, signToken, verifyPassword } from "../auth";
import { config } from "../config";
import { AppError } from "../errors";
import { Academy, Member, User } from "../models";
import { ageOn, isValidDate, todayKst } from "../time";
import { sendMail } from "../mailer";
import { APP_NAME } from "../brand";

const email = z.string().trim().toLowerCase().email("이메일 형식이 올바르지 않습니다.");
const password = z.string().min(8, "비밀번호는 8자 이상이어야 합니다.").max(100);

export const academySignupSchema = z.object({
  academyName: z.string().trim().min(1, "업체 이름을 입력하세요.").max(100),
  email,
  password,
});

const phone = z.string().trim().regex(/^[0-9-]{9,15}$/, "연락처는 숫자와 - 로 입력하세요 (예: 010-1234-5678).");

/**
 * 개인회원 가입. 아카데미는 가입 뒤 로그인해서 연결 코드로 고른다 (services/join.ts).
 * 미성년자(만 19세 미만)는 보호자 연락처가 필요하다 (BR-15).
 */
export const memberSignupSchema = z
  .object({
    name: z.string().trim().min(1, "이름을 입력하세요.").max(50),
    birthDate: z.string().refine(isValidDate, "생년월일을 입력하세요.")
      .refine((d) => d <= todayKst() && d >= "1900-01-01", "생년월일을 확인하세요."),
    phone,
    guardianPhone: phone.optional(),
    email,
    password,
    agreeTerms: z.literal(true, { message: "이용약관에 동의해야 가입할 수 있습니다." }),
    /** 이름·생년월일·연락처와 신분확인 사진의 수집·이용 */
    agreePrivacy: z.literal(true, { message: "개인정보 수집·이용에 동의해야 가입할 수 있습니다." }),
    /** 선택: 레슨 알림 받기 */
    agreeNotifications: z.boolean().default(false),
  })
  .superRefine((v, ctx) => {
    if (isValidDate(v.birthDate) && ageOn(v.birthDate, todayKst()) < config.adultAge && !v.guardianPhone) {
      ctx.addIssue({ code: "custom", path: ["guardianPhone"], message: "미성년자는 보호자 연락처가 필요합니다." });
    }
  });

export const loginSchema = z.object({ email, password: z.string().min(1) });
export const resetRequestSchema = z.object({ email });
export const resetConfirmSchema = z.object({ token: z.string().min(1), password });

export interface LoginResult {
  token: string;
  role: AccountClaims["role"];
  /** null이면 아직 아카데미에 연결하지 않은 개인회원이다. 화면은 연결 코드 입력으로 보낸다. */
  academyId: string | null;
  memberId: string | null;
}

export async function issue(ctx: AccountClaims): Promise<LoginResult> {
  return {
    token: await signToken(ctx),
    role: ctx.role,
    academyId: ctx.academyId?.toString() ?? null,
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

/** 개인회원 가입: 아카데미 없이 계정만 만들고 바로 로그인시킨다. 다음 화면에서 연결 코드를 넣는다. */
export async function signupMember(input: z.infer<typeof memberSignupSchema>) {
  await assertEmailFree(input.email);
  const now = new Date();
  const isMinor = ageOn(input.birthDate, todayKst(now)) < config.adultAge;
  try {
    const user = await User.create({
      academyId: null,
      role: "MEMBER",
      email: input.email,
      passwordHash: await hashPassword(input.password),
      profile: {
        name: input.name, birthDate: input.birthDate, phone: input.phone,
        isMinor, guardianPhone: isMinor ? input.guardianPhone : null,
      },
      termsAgreedAt: now,
      privacyAgreedAt: now,
      notificationSettings: { enabled: input.agreeNotifications },
    });
    return issue({ userId: user._id, academyId: null, role: "MEMBER", memberId: null });
  } catch (err) {
    if (isDuplicateKey(err)) throw new AppError("EMAIL_DUPLICATED");
    throw err;
  }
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
  let academyId: Types.ObjectId | null = user.academyId ?? null;
  if (user.role === "MEMBER" && academyId) {
    const member = await Member.findOne({ userId: user._id, academyId, status: "ACTIVE" }).select("_id");
    if (member) memberId = member._id;
    else {
      // 아카데미가 회원을 삭제했다. 계정은 그대로 두고 다른 아카데미에 다시 연결할 수 있게 푼다.
      await User.updateOne({ _id: user._id }, { $set: { academyId: null } });
      academyId = null;
    }
  }
  await User.updateOne(
    { _id: user._id },
    { $set: { failedLoginCount: 0, lockedUntil: null, lastLoginAt: now } },
  );
  return issue({ userId: user._id, academyId, role: user.role, memberId });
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
    subject: `[${APP_NAME}] 비밀번호 재설정`,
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
