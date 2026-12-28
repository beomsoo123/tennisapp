import { describe, expect, it } from "vitest";
import { AppError } from "@/lib/errors";
import { Member, User } from "@/lib/models";
import {
  confirmPasswordReset, login, memberSignupSchema, requestPasswordReset, signupAcademy, signupMember,
} from "@/lib/services/auth";
import { authenticateToken, verifyToken } from "@/lib/auth";
import { getJoinCode, joinAcademy, joinSchema, regenerateJoinCode } from "@/lib/services/join";
import { createMember, deleteMember } from "@/lib/services/members";
import { newAcademy, setupTestDb } from "./helpers";

setupTestDb();

const FIXED_MESSAGE = "이메일 또는 비밀번호가 올바르지 않습니다.";

async function expectCode(p: Promise<unknown>, code: string) {
  const err = await p.then(() => null, (e) => e);
  expect(err).toBeInstanceOf(AppError);
  expect((err as AppError).code).toBe(code);
  return err as AppError;
}

describe("로그인 (FR-A1~A6)", () => {
  it("성공하면 토큰과 역할을 준다", async () => {
    await signupAcademy({ academyName: "A", email: "a@test.com", password: "password123" });
    const res = await login({ email: "a@test.com", password: "password123" });
    expect(res.role).toBe("ACADEMY");
    expect(res.token).toBeTruthy();
  });

  it("비밀번호 틀림과 이메일 없음은 같은 401과 고정 메시지", async () => {
    await signupAcademy({ academyName: "A", email: "a@test.com", password: "password123" });
    const e1 = await expectCode(login({ email: "a@test.com", password: "wrong-pass" }), "INVALID_CREDENTIALS");
    const e2 = await expectCode(login({ email: "none@test.com", password: "whatever1" }), "INVALID_CREDENTIALS");
    expect(e1.status).toBe(401);
    expect(e1.message).toBe(FIXED_MESSAGE);
    expect(e2.message).toBe(FIXED_MESSAGE);
  });

  it("5회 연속 실패하면 잠긴다", async () => {
    await signupAcademy({ academyName: "A", email: "a@test.com", password: "password123" });
    for (let i = 0; i < 5; i++) {
      await expectCode(login({ email: "a@test.com", password: "wrong-pass" }), "INVALID_CREDENTIALS");
    }
    await expectCode(login({ email: "a@test.com", password: "password123" }), "TOO_MANY_REQUESTS");
    const later = new Date(Date.now() + 16 * 60_000);
    expect((await login({ email: "a@test.com", password: "password123" }, later)).role).toBe("ACADEMY");
  });

  it("이메일 중복 가입은 409", async () => {
    await signupAcademy({ academyName: "A", email: "a@test.com", password: "password123" });
    const e = await expectCode(
      signupAcademy({ academyName: "B", email: "A@test.com", password: "password123" }),
      "EMAIL_DUPLICATED",
    );
    expect(e.status).toBe(409);
  });
});

describe("개인회원 가입과 아카데미 연결 코드", () => {
  const signup = (over: Record<string, unknown> = {}) =>
    signupMember(memberSignupSchema.parse({
      name: "김회원", birthDate: "1995-03-02", phone: "010-1111-2222",
      email: "m@test.com", password: "password123", agreeTerms: true, agreePrivacy: true, ...over,
    }));
  const join = async (token: string, code: string) => joinAcademy(await verifyToken(token), joinSchema.parse({ code }));

  it("가입하면 아카데미 없이 로그인되고, 그 상태로는 다른 기능을 쓸 수 없다", async () => {
    const res = await signup();
    expect(res.academyId).toBeNull();
    await expectCode(authenticateToken(res.token), "NO_ACADEMY");
    expect((await login({ email: "m@test.com", password: "password123" })).academyId).toBeNull();
  });

  it("연결 코드를 넣으면 그 아카데미에 회원으로 자동 등록되고 다시 로그인하면 회원으로 들어간다", async () => {
    const ctx = await newAcademy();
    const { code } = await getJoinCode(ctx);
    const res = await signup();
    // 소문자·하이픈을 섞어 넣어도 된다
    const joined = await join(res.token, `${code.slice(0, 3).toLowerCase()}-${code.slice(3)}`);
    expect(joined.linkedExisting).toBe(false);

    const member = (await Member.findById(joined.memberId).lean())!;
    expect([member.academyId.toString(), member.name, member.birthDate, member.phone])
      .toEqual([ctx.academyId.toString(), "김회원", "1995-03-02", "010-1111-2222"]);
    const again = await login({ email: "m@test.com", password: "password123" });
    expect([again.academyId, again.memberId]).toEqual([ctx.academyId.toString(), joined.memberId.toString()]);
  });

  it("업체가 같은 연락처로 등록해 둔 회원이 있으면 그 회원에 연결된다", async () => {
    const ctx = await newAcademy();
    const existing = await createMember(ctx, { name: "김회원", phone: "01011112222", isMinor: false, skillLevel: "", goal: "", memo: "" });
    const res = await signup();
    const joined = await join(res.token, (await getJoinCode(ctx)).code);
    expect(joined).toMatchObject({ memberId: existing._id, linkedExisting: true });
    expect(await Member.countDocuments({ academyId: ctx.academyId })).toBe(1);
    expect((await Member.findById(existing._id).lean())!.birthDate).toBe("1995-03-02");
  });

  it("틀린 코드, 재발급 전 코드, 두 번째 연결은 거절한다", async () => {
    const ctx = await newAcademy();
    const old = (await getJoinCode(ctx)).code;
    const fresh = (await regenerateJoinCode(ctx)).code;
    const res = await signup();
    await expectCode(join(res.token, "ZZZZZZ"), "INVALID_JOIN_CODE");
    await expectCode(join(res.token, old), "INVALID_JOIN_CODE");
    await join(res.token, fresh);
    await expectCode(join(res.token, fresh), "ALREADY_LINKED");
  });

  it("업체 계정은 연결 코드를 쓸 수 없다", async () => {
    const ctx = await newAcademy();
    const owner = await signupAcademy({ academyName: "다른", email: "o2@test.com", password: "password123" });
    await expectCode(join(owner.token, (await getJoinCode(ctx)).code), "FORBIDDEN");
  });

  it("회원을 삭제하면 계정은 남고 연결만 풀려 다른 아카데미에 다시 연결할 수 있다", async () => {
    const a = await newAcademy();
    const b = await newAcademy();
    const res = await signup();
    const joined = await join(res.token, (await getJoinCode(a)).code);
    await deleteMember(a, joined.memberId);
    const relog = await login({ email: "m@test.com", password: "password123" });
    expect(relog.academyId).toBeNull();
    expect((await join(relog.token, (await getJoinCode(b)).code)).academyName).toBeTruthy();
  });

  it("미성년자는 보호자 연락처가 필요하고, 필수 동의가 없으면 가입할 수 없다", () => {
    const base = { name: "어린이", phone: "010-1111-2222", email: "kid@test.com", password: "password123", agreeTerms: true, agreePrivacy: true };
    const thisYear = new Date().getUTCFullYear();
    expect(memberSignupSchema.safeParse({ ...base, birthDate: `${thisYear - 10}-01-01` }).success).toBe(false);
    expect(memberSignupSchema.safeParse({ ...base, birthDate: `${thisYear - 10}-01-01`, guardianPhone: "010-3333-4444" }).success).toBe(true);
    expect(memberSignupSchema.safeParse({ ...base, birthDate: "1990-01-01", agreePrivacy: false }).success).toBe(false);
    expect(memberSignupSchema.safeParse({ ...base, birthDate: "1990-01-01", agreeTerms: false }).success).toBe(false);
  });

  it("선택 동의한 알림 수신이 알림 설정에 반영된다", async () => {
    await signup({ agreeNotifications: false });
    expect((await User.findOne({ email: "m@test.com" }).lean())!.notificationSettings!.enabled).toBe(false);
  });
});

describe("비밀번호 재설정 (FR-A7)", () => {
  it("토큰으로 비밀번호를 바꾸고, 토큰은 한 번만 쓴다", async () => {
    await signupAcademy({ academyName: "A", email: "a@test.com", password: "password123" });
    // 메일 대신 토큰을 직접 심어 검증한다.
    await requestPasswordReset({ email: "a@test.com" });
    const crypto = await import("node:crypto");
    const token = "known-token";
    await User.updateOne(
      { email: "a@test.com" },
      { $set: { resetTokenHash: crypto.createHash("sha256").update(token).digest("hex") } },
    );
    await confirmPasswordReset({ token, password: "newpassword1" });
    expect((await login({ email: "a@test.com", password: "newpassword1" })).role).toBe("ACADEMY");
    await expectCode(confirmPasswordReset({ token, password: "another123" }), "INVALID_RESET_TOKEN");
  });
  it("없는 이메일도 에러 없이 끝난다", async () => {
    await expect(requestPasswordReset({ email: "none@test.com" })).resolves.toBeUndefined();
  });
});
