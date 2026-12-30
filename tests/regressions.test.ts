/** 코드 리뷰에서 확인된 결함의 회귀 테스트 */
import { config } from "@/lib/config";
import { Types } from "mongoose";
import { describe, expect, it } from "vitest";
import { type AuthContext, signToken, verifyToken } from "@/lib/auth";
import { AppError } from "@/lib/errors";
import { CourtSlot, Lesson, MemberProduct, User } from "@/lib/models";
import { confirmPasswordReset, login, signupAcademy } from "@/lib/services/auth";
import { createProduct, deleteProduct } from "@/lib/services/catalog";
import { changeStatus, enroll } from "@/lib/services/enrollments";
import {
  cancelRequestSchema, createLesson, decideCancel, listCancelRequests, requestCancel, updateLesson, updateParticipant,
} from "@/lib/services/lessons";
import { createMember } from "@/lib/services/members";
import { couponFor, id, newAcademy, NOW, seed, setupTestDb } from "./helpers";

setupTestDb();

async function codeOf(p: Promise<unknown>) {
  const err = await p.then(() => null, (e) => e);
  expect(err).toBeInstanceOf(AppError);
  return (err as AppError).code;
}

const blank = { phone: "", isMinor: false, skillLevel: "", goal: "", memo: "" };

async function setup() {
  const ctx = await newAcademy();
  const s = await seed(ctx);
  const ticket = await couponFor(ctx, s.member._id, 5);
  return { ctx, ...s, ticket, coachId: id(s.coach), memberId: id(s.member) };
}

const book = (ctx: AuthContext, coachId: string, memberIds: string[], date: string, time: string, now = NOW) =>
  createLesson(ctx, { date, time, coachId, participants: memberIds.map((memberId) => ({ memberId })), memo: "" }, now);

describe("레슨 수정 실패 시 코트 슬롯 원상복구", () => {
  it("시간 이동 + 잔여 없는 회원 추가가 실패하면 원래 시간을 계속 점유한다", async () => {
    const { ctx, coachId, memberId } = await setup();
    const l = await book(ctx, coachId, [memberId], "2027-01-10", "10:00");
    const broke = await createMember(ctx, { name: "잔여없음", ...blank });
    expect(await codeOf(updateLesson(ctx, l._id, { time: "15:00", addParticipants: [{ memberId: id(broke) }] }, NOW)))
      .toBe("NO_AVAILABLE_COUNT");
    const slots = await CourtSlot.find({ lessonId: l._id }).sort({ slotStart: 1 }).lean();
    expect(slots[0].slotStart.toISOString()).toBe("2027-01-10T01:00:00.000Z");
    expect(slots).toHaveLength(config.lessonMinutes / config.slotMinutes);
    // 원래 시간은 여전히 막혀 있고, 15:00은 비어 있다
    const other = await createMember(ctx, { name: "다른", ...blank });
    await couponFor(ctx, other._id, 3);
    expect(await codeOf(book(ctx, coachId, [id(other)], "2027-01-10", "10:00"))).toBe("LESSON_OVERLAP");
    await book(ctx, coachId, [id(other)], "2027-01-10", "15:00");
  });
});

describe("로그인 잠금 동시성", () => {
  it("틀린 비밀번호를 동시에 여러 번 보내도 잠긴다", async () => {
    await signupAcademy({ academyName: "A", email: "race@test.com", password: "password123" });
    await Promise.allSettled(Array.from({ length: 12 }, () => login({ email: "race@test.com", password: "wrong-pass" })));
    const u = await User.findOne({ email: "race@test.com" }).lean();
    expect(u!.lockedUntil).toBeTruthy();
    expect(await codeOf(login({ email: "race@test.com", password: "password123" }))).toBe("TOO_MANY_REQUESTS");
  });
});

describe("회원 취소 신청", () => {
  const asMember = (ctx: AuthContext, memberId: string): AuthContext =>
    ({ ...ctx, role: "MEMBER", memberId: new Types.ObjectId(memberId) });
  const reason = { reason: "출장이 잡혔어요" };
  const statusOf = async (lessonId: Types.ObjectId) => (await Lesson.findById(lessonId).lean())!.participants[0];

  it("회원은 바로 취소하지 못하고 신청만 한다", async () => {
    const { ctx, coachId, memberId } = await setup();
    const l = await book(ctx, coachId, [memberId], "2027-01-10", "10:00");
    expect(await codeOf(updateParticipant(asMember(ctx, memberId), l._id, l.participants[0]._id, { status: "CANCELED" })))
      .toBe("FORBIDDEN");
    await requestCancel(asMember(ctx, memberId), l._id, l.participants[0]._id, reason, NOW);
    const p = await statusOf(l._id);
    expect(p.status).toBe("RESERVED");
    expect(p.cancelRequest).toMatchObject({ reason: "출장이 잡혔어요", status: "PENDING" });
    // 기다리는 신청이 있으면 다시 신청할 수 없다
    expect(await codeOf(requestCancel(asMember(ctx, memberId), l._id, l.participants[0]._id, reason, NOW))).toBe("INVALID_STATE");
    expect(await listCancelRequests(ctx)).toHaveLength(1);
  });

  it("정기형 예약도 신청할 수 있고, 승인하면 취소되고 횟수가 돌아온다", async () => {
    const { ctx, coachId } = await setup();
    const m = await createMember(ctx, { name: "정기", ...blank });
    const fixed = await createProduct(ctx, { name: "정기", type: "FIXED_SCHEDULE", totalCount: 1, price: 0, periodDays: 30 });
    const res = await enroll(ctx, m._id, {
      productId: id(fixed), paidAt: "2027-01-02", paymentMethod: "", memo: "",
      schedule: { slots: [{ weekday: 3, startTime: "08:00" }], startsOn: "2027-01-02", coachId },
    }, NOW);
    const lesson = (await Lesson.findById(res.lessons[0]).lean())!;
    const pid = lesson.participants[0]._id;
    await requestCancel(asMember(ctx, id(m)), lesson._id, pid, reason, NOW);
    await decideCancel(ctx, lesson._id, pid, { decision: "APPROVE" });
    const p = await statusOf(lesson._id);
    expect(p.status).toBe("CANCELED");
    expect(p.cancelRequest?.status).toBe("APPROVED");
    const mp = (await MemberProduct.findById(lesson.participants[0].memberProductId).lean())!;
    expect(mp.reservedCount).toBe(0);
    expect(await listCancelRequests(ctx)).toHaveLength(0);
  });

  it("거절하면 예약은 그대로이고, 다시 신청할 수 있다", async () => {
    const { ctx, coachId, memberId } = await setup();
    const l = await book(ctx, coachId, [memberId], "2027-01-10", "10:00");
    const pid = l.participants[0]._id;
    await requestCancel(asMember(ctx, memberId), l._id, pid, reason, NOW);
    await decideCancel(ctx, l._id, pid, { decision: "REJECT" });
    const p = await statusOf(l._id);
    expect(p.status).toBe("RESERVED");
    expect(p.cancelRequest?.status).toBe("REJECTED");
    await requestCancel(asMember(ctx, memberId), l._id, pid, { reason: "다시 부탁드려요" }, NOW);
    expect((await statusOf(l._id)).cancelRequest?.status).toBe("PENDING");
  });

  it("바꿀 날짜를 고르면 업체가 변경 승인할 때 그 시각으로 옮겨진다 (혼자인 레슨)", async () => {
    const { ctx, coachId, memberId } = await setup();
    const l = await book(ctx, coachId, [memberId], "2027-01-10", "10:00");
    const pid = l.participants[0]._id;
    await requestCancel(asMember(ctx, memberId), l._id, pid, { ...reason, desiredDate: "2027-01-12", desiredTime: "19:00" }, NOW);
    expect((await listCancelRequests(ctx))[0].desiredStartAt?.toISOString()).toBe("2027-01-12T10:00:00.000Z");
    await decideCancel(ctx, l._id, pid, { decision: "MOVE" }, NOW);
    const moved = (await Lesson.findById(l._id).lean())!;
    expect(moved.startAt.toISOString()).toBe("2027-01-12T10:00:00.000Z");
    expect(moved.participants[0].status).toBe("RESERVED");
    expect(moved.participants[0].cancelRequest).toMatchObject({ status: "APPROVED", outcome: "MOVED" });
    const mp = (await MemberProduct.findById(moved.participants[0].memberProductId).lean())!;
    expect(mp.reservedCount).toBe(1);
  });

  it("단체 레슨이면 그 회원만 새 시각의 레슨으로 옮기고 나머지는 그대로 둔다", async () => {
    const { ctx, coachId, memberId } = await setup();
    const other = await createMember(ctx, { name: "같이", ...blank });
    await couponFor(ctx, other._id, 3);
    const l = await book(ctx, coachId, [memberId, id(other)], "2027-01-10", "10:00");
    const pid = l.participants.find((p) => id(p.memberId) === memberId)!._id;
    await requestCancel(asMember(ctx, memberId), l._id, pid, { ...reason, desiredDate: "2027-01-12", desiredTime: "19:00" }, NOW);
    const res = await decideCancel(ctx, l._id, pid, { decision: "MOVE" }, NOW);
    const old = (await Lesson.findById(l._id).lean())!;
    expect(old.status).toBe("ACTIVE");
    expect(old.participants.find((p) => p._id.equals(pid))!.status).toBe("CANCELED");
    expect(old.participants.find((p) => !p._id.equals(pid))!.status).toBe("RESERVED");
    const fresh = (await Lesson.findById(res._id).lean())!;
    expect(fresh.startAt.toISOString()).toBe("2027-01-12T10:00:00.000Z");
    expect(id(fresh.participants[0].memberId)).toBe(memberId);
  });

  it("고른 시각에 코트가 차 있으면 변경은 실패하고 신청과 예약은 그대로 남는다", async () => {
    const { ctx, coachId, memberId } = await setup();
    const other = await createMember(ctx, { name: "선점", ...blank });
    await couponFor(ctx, other._id, 3);
    const l = await book(ctx, coachId, [memberId], "2027-01-10", "10:00");
    const pid = l.participants[0]._id;
    await requestCancel(asMember(ctx, memberId), l._id, pid, { ...reason, desiredDate: "2027-01-12", desiredTime: "19:00" }, NOW);
    await book(ctx, coachId, [id(other)], "2027-01-12", "19:00");
    expect(await codeOf(decideCancel(ctx, l._id, pid, { decision: "MOVE" }, NOW))).toBe("LESSON_OVERLAP");
    const p = await statusOf(l._id);
    expect(p.status).toBe("RESERVED");
    expect(p.cancelRequest?.status).toBe("PENDING");
    // 그럴 때는 취소만 하고 회원과 다시 날짜를 잡는다
    await decideCancel(ctx, l._id, pid, { decision: "APPROVE" }, NOW);
    expect((await statusOf(l._id)).cancelRequest).toMatchObject({ status: "APPROVED", outcome: "CANCELED" });
  });

  it("바꿀 날짜만 있고 시각이 없거나, 지난 시각이면 신청할 수 없다", async () => {
    const { ctx, coachId, memberId } = await setup();
    const l = await book(ctx, coachId, [memberId], "2027-01-10", "10:00");
    expect(cancelRequestSchema.safeParse({ reason: "사정", desiredDate: "2027-01-12" }).success).toBe(false);
    expect(await codeOf(requestCancel(asMember(ctx, memberId), l._id, l.participants[0]._id,
      { ...reason, desiredDate: "2026-12-01", desiredTime: "10:00" }, NOW))).toBe("VALIDATION_ERROR");
  });

  it("사유가 비었거나 이미 시작한 레슨은 신청할 수 없다", async () => {
    const { ctx, coachId, memberId } = await setup();
    const l = await book(ctx, coachId, [memberId], "2027-01-10", "10:00");
    expect(cancelRequestSchema.safeParse({ reason: "   " }).success).toBe(false);
    const later = new Date("2027-01-10T02:00:00Z");
    expect(await codeOf(requestCancel(asMember(ctx, memberId), l._id, l.participants[0]._id, reason, later))).toBe("FORBIDDEN");
  });

  it("다른 회원의 예약에는 신청할 수 없다", async () => {
    const { ctx, coachId, memberId } = await setup();
    const other = await createMember(ctx, { name: "남", ...blank });
    const l = await book(ctx, coachId, [memberId], "2027-01-10", "10:00");
    expect(await codeOf(requestCancel(asMember(ctx, id(other)), l._id, l.participants[0]._id, reason, NOW))).toBe("NOT_FOUND");
  });
});

describe("양도·환불은 예정 레슨만 취소한다 (BR-12)", () => {
  it("지난 미처리 예약은 남기고, 나중에 완료 처리하면 원래 수강권에서 차감된다", async () => {
    const { ctx, coachId, memberId, ticket } = await setup();
    const pastNow = new Date("2026-11-01T00:00:00Z");
    const past = await book(ctx, coachId, [memberId], "2026-11-20", "10:00", pastNow); // 당시엔 미래 → RESERVED
    const future = await book(ctx, coachId, [memberId], "2099-01-10", "10:00");
    const to = await createMember(ctx, { name: "받는", ...blank });
    const res = await changeStatus(ctx, ticket._id, { action: "TRANSFER", toMemberId: id(to), reason: "" });
    expect(res.canceledReservations).toBe(1);
    expect((await Lesson.findById(past._id).lean())!.participants[0].status).toBe("RESERVED");
    expect((await Lesson.findById(future._id).lean())!.participants[0].status).toBe("CANCELED");
    expect(res.newMemberProduct!.totalCount).toBe(4); // 5 − 미처리 예약 1
    await updateParticipant(ctx, past._id, past.participants[0]._id, { status: "COMPLETED" });
    const t = (await MemberProduct.findById(ticket._id).lean())!;
    expect(t.usedCount).toBe(1);
    expect(t.reservedCount).toBe(0);
  });

  it("기간이 끝난 수강권은 양도할 수 없다 (§12-Q6)", async () => {
    const { ctx, ticket } = await setup();
    await MemberProduct.updateOne({ _id: ticket._id }, { $set: { status: "EXPIRED" } });
    const to = await createMember(ctx, { name: "받는", ...blank });
    expect(await codeOf(changeStatus(ctx, ticket._id, { action: "TRANSFER", toMemberId: id(to), reason: "" })))
      .toBe("PRODUCT_NOT_ACTIVE");
  });
});

describe("비밀번호 변경 후 이전 토큰 무효", () => {
  it("재설정 전에 발급된 토큰은 인증에 실패한다", async () => {
    const { authenticate } = await import("@/lib/auth");
    const res = await signupAcademy({ academyName: "A", email: "tok@test.com", password: "password123" });
    const ctx = await verifyToken(res.token);
    const oldToken = await signToken({ ...ctx });
    const req = (t: string) => new Request("http://x/api/me", { headers: { authorization: `Bearer ${t}` } });
    await expect(authenticate(req(oldToken))).resolves.toBeTruthy();
    const crypto = await import("node:crypto");
    await User.updateOne({ email: "tok@test.com" }, {
      $set: { resetTokenHash: crypto.createHash("sha256").update("t").digest("hex"), resetTokenExpiresAt: new Date(Date.now() + 60_000) },
    });
    await new Promise((r) => setTimeout(r, 2100));
    await confirmPasswordReset({ token: "t", password: "newpassword1" });
    expect(await codeOf(authenticate(req(oldToken)))).toBe("UNAUTHORIZED");
    const fresh = await login({ email: "tok@test.com", password: "newpassword1" });
    await expect(authenticate(req(fresh.token))).resolves.toBeTruthy();
  });
});

describe("잔여 표시는 예약 중을 빼지 않는다", () => {
  it("총 4회, 사용 1, 예약 중 3 → 잔여 3, 예약 가능 0", async () => {
    const { listMembers, getMemberDetail } = await import("@/lib/services/members");
    const { myProducts } = await import("@/lib/services/enrollments");
    const { dashboardSummary } = await import("@/lib/services/dashboard");
    const ctx = await newAcademy();
    const { coach, member } = await seed(ctx);
    const ticket = await couponFor(ctx, member._id, 4);
    await book(ctx, id(coach), [id(member)], "2026-12-01", "10:00"); // 과거 → 사용 1
    for (const d of ["2099-01-10", "2099-01-11", "2099-01-12"]) await book(ctx, id(coach), [id(member)], d, "10:00");
    expect(await codeOf(book(ctx, id(coach), [id(member)], "2099-01-13", "10:00"))).toBe("NO_AVAILABLE_COUNT");

    const list = await listMembers(ctx, { page: 1, limit: 20 });
    expect(list.items[0]).toMatchObject({ remaining: 3, available: 0 });
    const detail = await getMemberDetail(ctx, member._id);
    expect(detail.products[0]).toMatchObject({ remaining: 3, available: 0, usedCount: 1, reservedCount: 3 });
    const mine = await myProducts({ ...ctx, role: "MEMBER", memberId: member._id });
    expect(mine.find((p) => p._id.equals(ticket._id))).toMatchObject({ remaining: 3, available: 0 });
    const dash = await dashboardSummary(ctx);
    expect(dash.lowRemaining).toHaveLength(0); // 잔여 3 → 2회 이하 아님
  });
});

describe("정기형 상품의 수업 요일", () => {
  const enrollFixed = (ctx: AuthContext, memberId: Types.ObjectId, productId: string, coachId: string, weekdays: number[]) =>
    enroll(ctx, memberId, {
      productId, paidAt: "2027-01-02", paymentMethod: "", memo: "",
      schedule: { slots: weekdays.map((weekday) => ({ weekday, startTime: "19:00" })), startsOn: "2027-01-04", coachId },
    }, NOW);

  it("요일이 정해진 상품은 그 요일로만 결제 등록된다", async () => {
    const { ctx, coachId } = await setup();
    const m = await createMember(ctx, { name: "화목", ...blank });
    // 겹치거나 순서가 섞여 들어와도 정리해서 저장한다
    const p = await createProduct(ctx, { name: "화목반", type: "FIXED_SCHEDULE", totalCount: 4, price: 0, periodDays: 30, weekdays: [4, 2, 4] });
    expect(p.weekdays).toEqual([2, 4]);
    expect(await codeOf(enrollFixed(ctx, m._id, id(p), coachId, [1, 3]))).toBe("VALIDATION_ERROR");
    expect(await codeOf(enrollFixed(ctx, m._id, id(p), coachId, [2]))).toBe("VALIDATION_ERROR");
    const res = await enrollFixed(ctx, m._id, id(p), coachId, [4, 2]);
    const days = (await Lesson.find({ _id: { $in: res.lessons } }).lean()).map((l) => new Date(l.startAt.getTime() + 9 * 3600_000).getUTCDay());
    expect(new Set(days)).toEqual(new Set([2, 4]));
  });

  it("요일이 비어 있으면 아무 요일이나 고를 수 있고, 쿠폰형에는 요일을 저장하지 않는다", async () => {
    const { ctx, coachId } = await setup();
    const m = await createMember(ctx, { name: "자유", ...blank });
    const free = await createProduct(ctx, { name: "자유반", type: "FIXED_SCHEDULE", totalCount: 2, price: 0, periodDays: 30 });
    await enrollFixed(ctx, m._id, id(free), coachId, [6]);
    const coupon = await createProduct(ctx, { name: "쿠폰", type: "COUPON", totalCount: 5, price: 0, weekdays: [1] });
    expect(coupon.weekdays).toEqual([]);
  });
});

describe("상품 삭제", () => {
  it("삭제해도 이미 결제된 수강권은 남고, 그 상품으로는 새로 결제할 수 없다", async () => {
    const { ctx, memberId, ticket } = await setup();
    const productId = (await MemberProduct.findById(ticket._id).lean())!.productId;
    const res = await deleteProduct(ctx, productId);
    expect(res.activeTickets).toBe(1);
    expect((await MemberProduct.findById(ticket._id).lean())!.status).toBe("ACTIVE");
    expect(await codeOf(enroll(ctx, new Types.ObjectId(memberId), { productId: id(productId), paidAt: "2027-01-02", paymentMethod: "", memo: "" }, NOW)))
      .toBe("NOT_FOUND");
    expect(await codeOf(deleteProduct(ctx, productId))).toBe("NOT_FOUND");
  });

  it("다른 아카데미의 상품은 삭제할 수 없다", async () => {
    const { ctx } = await setup();
    const other = await newAcademy();
    const p = await createProduct(other, { name: "남의 것", type: "COUPON", totalCount: 5, price: 0 });
    expect(await codeOf(deleteProduct(ctx, p._id))).toBe("NOT_FOUND");
  });
});
