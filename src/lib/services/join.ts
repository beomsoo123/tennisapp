/**
 * 개인회원 ↔ 아카데미 연결.
 *
 * 아카데미마다 연결 코드가 하나 있다 (카톡 오픈채팅 비밀번호처럼). 업체가 회원에게 알려 주고,
 * 회원은 가입 뒤 로그인해서 코드를 넣는다. 코드가 맞으면:
 *   - 업체가 같은 연락처로 미리 등록해 둔(계정 없는) 회원이 딱 한 명 있으면 그 회원에 계정을 붙인다.
 *     그래야 이미 결제한 수강권·레슨 이력이 이어진다.
 *   - 없으면 가입 때 적은 정보로 그 아카데미에 새 회원을 만든다.
 * 승인 단계는 없다. 코드를 아는 것이 곧 그 아카데미에 다닌다는 뜻이고, 코드가 새면 업체가 재발급한다.
 */
import crypto from "node:crypto";
import { z } from "zod";
import type { AccountClaims, AuthContext } from "../auth";
import { AppError } from "../errors";
import { Academy, Member, User } from "../models";

/** 헷갈리는 글자(0/O, 1/I/L)를 뺀 대문자·숫자 */
const ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
const CODE_LENGTH = 6;

/** 입력한 코드를 비교할 모양으로: 공백·하이픈을 지우고 대문자로 */
export const normalizeCode = (v: string) => v.replace(/[\s-]/g, "").toUpperCase();

export const joinSchema = z.object({
  code: z.string().transform(normalizeCode).pipe(z.string().length(CODE_LENGTH, `연결 코드는 ${CODE_LENGTH}자리입니다.`)),
});

function randomCode(): string {
  return Array.from(crypto.randomBytes(CODE_LENGTH), (b) => ALPHABET[b % ALPHABET.length]).join("");
}

const isDuplicateKey = (err: unknown) => (err as { code?: number })?.code === 11000;

/** 새 코드를 넣는다. 다른 아카데미와 겹치면(유니크 인덱스) 다시 뽑는다. */
async function setNewCode(academyId: AuthContext["academyId"]): Promise<string> {
  for (let attempt = 0; attempt < 5; attempt++) {
    const code = randomCode();
    try {
      await Academy.updateOne({ _id: academyId }, { $set: { joinCode: code } });
      return code;
    } catch (err) {
      if (!isDuplicateKey(err)) throw err;
    }
  }
  throw new Error("연결 코드 생성 실패");
}

/** 업체 화면에 보여 줄 연결 코드. 없으면 이때 만든다. */
export async function getJoinCode(ctx: AuthContext): Promise<{ code: string }> {
  const academy = await Academy.findById(ctx.academyId, { joinCode: 1 }).lean();
  if (!academy) throw new AppError("NOT_FOUND");
  return { code: academy.joinCode ?? (await setNewCode(ctx.academyId)) };
}

/** 재발급: 예전 코드는 바로 못 쓰게 된다. 이미 연결된 회원은 그대로다. */
export async function regenerateJoinCode(ctx: AuthContext): Promise<{ code: string }> {
  return { code: await setNewCode(ctx.academyId) };
}

const digits = (v: string | null | undefined) => (v ?? "").replace(/[^0-9]/g, "");

/** 코드로 아카데미에 연결한다. 연결된 아카데미·회원 정보를 돌려주고, 부르는 쪽이 새 토큰을 발급한다. */
export async function joinAcademy(account: AccountClaims, input: z.infer<typeof joinSchema>, now = new Date()) {
  if (account.role !== "MEMBER") throw new AppError("FORBIDDEN", "개인회원 계정만 아카데미에 연결할 수 있습니다.");
  const user = await User.findById(account.userId).lean();
  if (!user) throw new AppError("UNAUTHORIZED");
  if (user.academyId) throw new AppError("ALREADY_LINKED", "이미 아카데미에 연결된 계정입니다.");
  if (!user.profile) throw new AppError("VALIDATION_ERROR", "가입 정보가 없습니다. 다시 가입해 주세요.");

  const academy = await Academy.findOne({ joinCode: input.code }, { name: 1 }).lean();
  if (!academy) throw new AppError("INVALID_JOIN_CODE");

  // 계정을 먼저 이 아카데미로 묶는다. 같은 계정이 동시에 두 번 연결하려 해도 하나만 성공한다.
  const claimed = await User.updateOne({ _id: user._id, academyId: null }, { $set: { academyId: academy._id } });
  if (claimed.modifiedCount === 0) throw new AppError("ALREADY_LINKED", "이미 아카데미에 연결된 계정입니다.");

  try {
    const memberId = await linkOrCreateMember(academy._id, user._id, user.profile, user.privacyAgreedAt ?? now);
    return { academyId: academy._id, academyName: academy.name, memberId: memberId.id, linkedExisting: memberId.existing };
  } catch (err) {
    await User.updateOne({ _id: user._id }, { $set: { academyId: null } });
    throw err;
  }
}

async function linkOrCreateMember(
  academyId: AuthContext["academyId"],
  userId: AuthContext["userId"],
  profile: { name: string; birthDate: string; phone: string; isMinor: boolean; guardianPhone?: string | null },
  consentAt: Date,
) {
  const phone = digits(profile.phone);
  const matches = phone
    ? (await Member.find({ academyId, status: "ACTIVE", userId: null }).lean()).filter((m) => digits(m.phone) === phone)
    : [];
  if (matches.length === 1) {
    const existing = matches[0];
    const linked = await Member.updateOne(
      { _id: existing._id, userId: null },
      {
        $set: {
          userId, consentAt,
          birthDate: existing.birthDate ?? profile.birthDate,
          isMinor: existing.isMinor || profile.isMinor,
          guardianPhone: existing.guardianPhone ?? profile.guardianPhone ?? null,
        },
      },
    );
    if (linked.modifiedCount === 1) return { id: existing._id, existing: true };
    // 그 사이 다른 계정이 먼저 붙었다면 새 회원으로 만든다.
  }
  const created = await Member.create({
    academyId, userId, consentAt,
    name: profile.name, birthDate: profile.birthDate, phone: profile.phone,
    isMinor: profile.isMinor, guardianPhone: profile.isMinor ? profile.guardianPhone : null,
  });
  return { id: created._id, existing: false };
}
