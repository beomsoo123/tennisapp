/** 회원 탈퇴와 업체 공지 */
import { Types } from "mongoose";
import { describe, expect, it } from "vitest";
import { type AccountClaims, authenticateToken, signToken, verifyToken } from "@/lib/auth";
import { AppError } from "@/lib/errors";
import { Member, Notification, PushSubscription, User } from "@/lib/models";
import { countRecipients, sendAnnouncement } from "@/lib/services/announcements";
import { signupMember, withdrawMember } from "@/lib/services/auth";
import { getJoinCode, joinAcademy } from "@/lib/services/join";
import { createLesson } from "@/lib/services/lessons";
import { createMember } from "@/lib/services/members";
import { couponFor, id, newAcademy, NOW, seed, setupTestDb } from "./helpers";

setupTestDb();

async function codeOf(p: Promise<unknown>) {
  const err = await p.then(() => null, (e) => e);
  expect(err).toBeInstanceOf(AppError);
  return (err as AppError).code;
}

let n = 0;
/** 앱에 가입하고 연결 코드로 아카데미에 연결한 회원 */
async function appMember(ctx: Awaited<ReturnType<typeof newAcademy>>, name: string) {
  n += 1;
  const res = await signupMember({
    name, birthDate: "1995-03-02", phone: `010-1000-${String(1000 + n)}`, email: `app${n}_${Date.now()}@test.com`, password: "password123",
    agreeTerms: true, agreePrivacy: true, agreeNotifications: true,
  });
  const claims = await verifyToken(res.token);
  const joined = await joinAcademy(claims, await getJoinCode(ctx));
  const account: AccountClaims = { ...claims, academyId: ctx.academyId, memberId: new Types.ObjectId(String(joined.memberId)) };
  return { account, memberId: account.memberId!, userId: claims.userId };
}

describe("회원 탈퇴", () => {
  it("비밀번호가 맞으면 계정·알림·기기 등록을 지우고, 아카데미의 회원 카드는 연결만 끊어 남긴다", async () => {
    const ctx = await newAcademy();
    const m = await appMember(ctx, "탈퇴할");
    await PushSubscription.create({ userId: m.userId, endpoint: "https://push.example/1", keys: { p256dh: "k", auth: "a" } });
    await Notification.create({ userId: m.userId, kind: "changes", title: "x" });
    const token = await signToken(m.account);

    expect(await codeOf(withdrawMember(m.account, { password: "wrong-password" }))).toBe("VALIDATION_ERROR");
    await withdrawMember(m.account, { password: "password123" });

    expect(await User.exists({ _id: m.userId })).toBeNull();
    expect(await PushSubscription.countDocuments({ userId: m.userId })).toBe(0);
    expect(await Notification.countDocuments({ userId: m.userId })).toBe(0);
    const card = (await Member.findById(m.memberId).lean())!;
    expect(card.status).toBe("ACTIVE");
    expect(card.userId).toBeNull();
    // 예전 로그인은 더 이상 쓸 수 없다
    expect(await codeOf(authenticateToken(token))).toBe("UNAUTHORIZED");
    // 업체에는 탈퇴 소식이 간다
    expect((await Notification.findOne({ userId: ctx.userId }).sort({ createdAt: -1 }).lean())?.title).toBe("탈퇴할 회원이 앱에서 탈퇴했어요");
  });

  it("업체 계정은 앱에서 탈퇴할 수 없다", async () => {
    const ctx = await newAcademy();
    const claims: AccountClaims = { userId: ctx.userId, academyId: ctx.academyId, role: "ACADEMY", memberId: null };
    expect(await codeOf(withdrawMember(claims, { password: "password123" }))).toBe("FORBIDDEN");
  });
});

describe("업체 공지", () => {
  it("전체 회원 중 앱 계정이 있는 회원에게만 보내고, 없는 회원 수를 알려 준다", async () => {
    const ctx = await newAcademy();
    const a = await appMember(ctx, "앱회원");
    await createMember(ctx, { name: "앱없음", phone: "", isMinor: false, skillLevel: "", goal: "", memo: "" });
    expect(await countRecipients(ctx, { target: "ALL" })).toEqual({ count: 1, withoutApp: 1 });

    const res = await sendAnnouncement(ctx, { target: "ALL", title: "오늘 휴강", body: "비가 와서 쉽니다" });
    expect(res).toMatchObject({ recipientCount: 1, withoutApp: 1 });
    const got = (await Notification.find({ userId: a.userId, kind: "announcement" }).lean())[0];
    expect(got).toMatchObject({ title: "공지 · 오늘 휴강", body: "비가 와서 쉽니다" });
  });

  it("특정 날짜를 고르면 그날 레슨이 있는 회원에게만 간다", async () => {
    const ctx = await newAcademy();
    const { coach } = await seed(ctx);
    const today = await appMember(ctx, "그날");
    const other = await appMember(ctx, "다른날");
    for (const m of [today, other]) await couponFor(ctx, m.memberId, 5);
    await createLesson(ctx, { date: "2027-01-10", time: "10:00", coachId: id(coach), participants: [{ memberId: id(today.memberId) }], memo: "" }, NOW);
    await createLesson(ctx, { date: "2027-01-11", time: "10:00", coachId: id(coach), participants: [{ memberId: id(other.memberId) }], memo: "" }, NOW);

    await sendAnnouncement(ctx, { target: "DATE", date: "2027-01-10", title: "코트 변경", body: "" });
    expect(await Notification.countDocuments({ userId: today.userId, kind: "announcement" })).toBe(1);
    expect(await Notification.countDocuments({ userId: other.userId, kind: "announcement" })).toBe(0);
  });

  it("받을 사람이 없으면 보내지 않고, 하루 20건을 넘기면 막는다", async () => {
    const ctx = await newAcademy();
    expect(await codeOf(sendAnnouncement(ctx, { target: "ALL", title: "아무도", body: "" }))).toBe("VALIDATION_ERROR");
    await appMember(ctx, "받는");
    for (let i = 0; i < 20; i++) await sendAnnouncement(ctx, { target: "ALL", title: `공지 ${i}`, body: "" });
    expect(await codeOf(sendAnnouncement(ctx, { target: "ALL", title: "21번째", body: "" }))).toBe("TOO_MANY_REQUESTS");
  });
});
