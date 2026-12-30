/** 알림(알림함)·예약 알림·지난 레슨 일괄 완료 */
import { Types } from "mongoose";
import { describe, expect, it } from "vitest";
import type { AuthContext } from "@/lib/auth";
import { Lesson, Member, MemberProduct, Notification, User } from "@/lib/models";
import { completePast, createLesson, decideCancel, listUnprocessed, requestCancel, updateParticipant } from "@/lib/services/lessons";
import { sendDueReminders } from "@/lib/services/reminders";
import { couponFor, id, newAcademy, NOW, seed, setupTestDb } from "./helpers";

setupTestDb();

/** 회원에게 앱 계정을 붙인다 (알림은 계정으로 간다) */
async function withAccount(ctx: AuthContext, memberId: Types.ObjectId) {
  const user = await User.create({
    academyId: ctx.academyId, role: "MEMBER", email: `m${Math.random().toString(36).slice(2)}@test.com`, passwordHash: "x",
  });
  await Member.updateOne({ _id: memberId }, { $set: { userId: user._id } });
  return user._id;
}

async function setup() {
  const ctx = await newAcademy();
  const s = await seed(ctx);
  const ticket = await couponFor(ctx, s.member._id, 5);
  const memberUser = await withAccount(ctx, s.member._id);
  const asMember: AuthContext = { ...ctx, role: "MEMBER", memberId: s.member._id, userId: memberUser };
  return { ctx, asMember, memberUser, ticket, coachId: id(s.coach), memberId: s.member._id };
}

const book = (ctx: AuthContext, coachId: string, memberId: Types.ObjectId, date: string, time: string, now = NOW) =>
  createLesson(ctx, { date, time, coachId, participants: [{ memberId: id(memberId) }], memo: "" }, now);

const inbox = (userId: Types.ObjectId) => Notification.find({ userId }).sort({ createdAt: 1 }).lean();

describe("알림함", () => {
  it("업체가 레슨을 잡으면 회원에게, 회원이 취소 신청하면 업체에, 결과는 다시 회원에게 간다", async () => {
    const { ctx, asMember, memberUser, coachId, memberId } = await setup();
    const l = await book(ctx, coachId, memberId, "2027-01-10", "10:00");
    expect((await inbox(memberUser)).map((n) => n.title)).toEqual(["레슨이 잡혔어요"]);

    await requestCancel(asMember, l._id, l.participants[0]._id, { reason: "출장" }, NOW);
    const owner = await inbox(ctx.userId);
    expect(owner.at(-1)?.title).toBe("홍길동 회원 취소 신청");
    expect(owner.at(-1)?.body).toContain("출장");

    await decideCancel(ctx, l._id, l.participants[0]._id, { decision: "APPROVE" }, NOW);
    // 승인 안에서 하는 취소는 따로 "레슨이 취소됐어요"를 보내지 않는다 (한 번만)
    expect((await inbox(memberUser)).map((n) => n.title)).toEqual(["레슨이 잡혔어요", "취소 신청이 승인됐어요"]);
  });

  it("차감 뒤 잔여가 2회 이하이면 회원과 업체에 알린다", async () => {
    const { ctx, memberUser, coachId, memberId, ticket } = await setup();
    await MemberProduct.updateOne({ _id: ticket._id }, { $set: { usedCount: 2 } }); // 5회 중 2회 사용 → 다음 차감으로 잔여 2
    const past = new Date("2026-11-01T00:00:00Z");
    const l = await book(ctx, coachId, memberId, "2026-11-20", "10:00", past);
    await updateParticipant(ctx, l._id, l.participants[0]._id, { status: "COMPLETED" });
    expect((await inbox(memberUser)).at(-1)?.title).toBe("수강권이 2회 남았어요");
    expect((await inbox(ctx.userId)).at(-1)?.title).toBe("홍길동 회원 잔여 2회");
  });
});

describe("예약 알림 (스케줄)", () => {
  it("전날 저녁 20시 이후 한 번만 보낸다", async () => {
    const { ctx, memberUser, coachId, memberId } = await setup();
    await book(ctx, coachId, memberId, "2027-01-11", "10:00");
    const before = await Notification.countDocuments({ userId: memberUser });
    // KST 1월 10일 19:30 → 아직 아님, 20:30 → 보냄, 21:00 → 이미 보냄
    expect((await sendDueReminders(new Date("2027-01-10T10:30:00Z"))).dayBefore).toBe(0);
    expect((await sendDueReminders(new Date("2027-01-10T11:30:00Z"))).dayBefore).toBe(1);
    expect((await sendDueReminders(new Date("2027-01-10T12:00:00Z"))).dayBefore).toBe(0);
    expect((await inbox(memberUser)).slice(before).map((n) => n.title)).toEqual(["내일 레슨이 있어요"]);
  });

  it("시작 60분 전(기본값) 안에 들어오면 한 번 보내고, 끈 회원에게는 보내지 않는다", async () => {
    const { ctx, memberUser, coachId, memberId } = await setup();
    await book(ctx, coachId, memberId, "2027-01-10", "10:00"); // KST 10:00 = UTC 01:00
    expect((await sendDueReminders(new Date("2027-01-09T23:30:00Z"))).beforeStart).toBe(0); // 90분 전
    expect((await sendDueReminders(new Date("2027-01-10T00:15:00Z"))).beforeStart).toBe(1); // 45분 전
    expect((await sendDueReminders(new Date("2027-01-10T00:30:00Z"))).beforeStart).toBe(0);

    await User.updateOne({ _id: memberUser }, { $set: { "notificationSettings.beforeStart": false } });
    await book(ctx, coachId, memberId, "2027-01-12", "10:00");
    expect((await sendDueReminders(new Date("2027-01-12T00:15:00Z"))).beforeStart).toBe(0);
  });

  it("업체에는 아침에 오늘 레슨 요약을 하루 한 번 보낸다", async () => {
    const { ctx, coachId, memberId } = await setup();
    await book(ctx, coachId, memberId, "2027-01-10", "15:00");
    expect((await sendDueReminders(new Date("2027-01-09T21:00:00Z"))).summaries).toBe(0); // KST 06:00
    expect((await sendDueReminders(new Date("2027-01-09T22:30:00Z"))).summaries).toBe(1); // KST 07:30
    expect((await sendDueReminders(new Date("2027-01-09T23:00:00Z"))).summaries).toBe(0);
    expect((await inbox(ctx.userId)).at(-1)?.title).toBe("오늘 레슨 1건");
  });
});

describe("지난 레슨 일괄 완료", () => {
  it("끝난 레슨의 남은 예약만 완료로 바꾸고 1회씩 차감한다", async () => {
    const { ctx, coachId, memberId, ticket } = await setup();
    const past = new Date("2026-11-01T00:00:00Z");
    const a = await book(ctx, coachId, memberId, "2026-11-20", "10:00", past);
    await book(ctx, coachId, memberId, "2026-11-21", "10:00", past);
    const future = await book(ctx, coachId, memberId, "2099-01-10", "10:00", past);
    const now = new Date("2026-12-01T00:00:00Z");

    expect((await listUnprocessed(ctx, now)).count).toBe(2);
    const res = await completePast(ctx, now);
    expect(res).toEqual({ completed: 2, skipped: [] });
    expect((await Lesson.findById(a._id).lean())!.participants[0].status).toBe("COMPLETED");
    expect((await Lesson.findById(future._id).lean())!.participants[0].status).toBe("RESERVED");
    expect((await MemberProduct.findById(ticket._id).lean())!.usedCount).toBe(2);
    expect((await listUnprocessed(ctx, now)).count).toBe(0);
  });

  it("다른 아카데미의 레슨은 건드리지 않는다", async () => {
    const { coachId, memberId, ctx } = await setup();
    const other = await newAcademy();
    const past = new Date("2026-11-01T00:00:00Z");
    await book(ctx, coachId, memberId, "2026-11-20", "10:00", past);
    expect((await completePast(other, new Date("2026-12-01T00:00:00Z"))).completed).toBe(0);
  });
});
