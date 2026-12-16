import { describe, expect, it } from "vitest";
import { AppError } from "@/lib/errors";
import { Member, User } from "@/lib/models";
import {
  confirmPasswordReset, login, memberSignupSchema, requestPasswordReset, signupAcademy, signupMember,
} from "@/lib/services/auth";
import { createMember, issueSignupCode } from "@/lib/services/members";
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

describe("회원 가입 코드 (FR-A9, FR-A10)", () => {
  it("코드로 가입하면 회원과 계정이 연결되고 코드는 1회만 쓴다", async () => {
    const ctx = await newAcademy();
    const m = await createMember(ctx, { name: "회원", phone: "", isMinor: false, skillLevel: "", goal: "", memo: "" });
    const { code } = await issueSignupCode(ctx, m._id);
    const res = await signupMember({ code, email: "m@test.com", password: "password123", consent: true });
    expect(res.role).toBe("MEMBER");
    expect(res.memberId).toBe(m._id.toString());
    const linked = await Member.findById(m._id).lean();
    expect(linked?.userId).toBeTruthy();
    expect(linked?.consentAt).toBeTruthy();
    await expectCode(
      signupMember({ code, email: "m2@test.com", password: "password123", consent: true }),
      "INVALID_SIGNUP_CODE",
    );
    await expectCode(issueSignupCode(ctx, m._id), "ALREADY_LINKED");
  });

  it("동의하지 않으면 가입할 수 없다", () => {
    const r = memberSignupSchema.safeParse({ code: "X", email: "m@test.com", password: "password123", consent: false });
    expect(r.success).toBe(false);
  });

  it("재발급하면 이전 코드는 무효", async () => {
    const ctx = await newAcademy();
    const m = await createMember(ctx, { name: "회원", phone: "", isMinor: false, skillLevel: "", goal: "", memo: "" });
    const first = await issueSignupCode(ctx, m._id);
    const second = await issueSignupCode(ctx, m._id);
    expect(second.code).not.toBe(first.code);
    await expectCode(
      signupMember({ code: first.code, email: "m@test.com", password: "password123", consent: true }),
      "INVALID_SIGNUP_CODE",
    );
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
