import fs from "node:fs/promises";
import path from "node:path";
import { describe, expect, it } from "vitest";
import type { AuthContext } from "@/lib/auth";
import { config } from "@/lib/config";
import { AppError } from "@/lib/errors";
import { CourtSlot, Lesson, Member, MemberProduct } from "@/lib/models";
import { createProduct } from "@/lib/services/catalog";
import { adjust, changeStatus, enroll } from "@/lib/services/enrollments";
import { createLesson, listLessons, requestCancel, updateLesson, updateParticipant } from "@/lib/services/lessons";
import { availableCount } from "@/lib/services/memberProducts";
import { createMember, deleteMember, getMemberDetail, savePhoto } from "@/lib/services/members";
import { couponFor, id, newAcademy, NOW, seed, setupTestDb } from "./helpers";

setupTestDb();

async function expectCode(p: Promise<unknown>, code: string) {
  const err = await p.then(() => null, (e) => e);
  expect(err, `expected ${code}`).toBeInstanceOf(AppError);
  expect((err as AppError).code).toBe(code);
}

const mp = async (mpId: unknown) => (await MemberProduct.findById(mpId).lean())!;

async function book(ctx: AuthContext, coachId: string, memberIds: string[], date: string, time: string) {
  return createLesson(
    ctx,
    { date, time, coachId, participants: memberIds.map((memberId) => ({ memberId })), memo: "" },
    NOW,
  );
}

async function setup() {
  const ctx = await newAcademy();
  const s = await seed(ctx);
  const ticket = await couponFor(ctx, s.member._id, 3);
  return { ctx, ...s, ticket, coachId: id(s.coach), memberId: id(s.member) };
}

describe("예약과 잔여 계산 (BR-4, BR-5)", () => {
  it("예약하면 예약 중 횟수만 늘고 차감은 없다", async () => {
    const { ctx, coachId, memberId, ticket } = await setup();
    await book(ctx, coachId, [memberId], "2027-01-10", "19:00");
    const p = await mp(ticket._id);
    expect(p.usedCount).toBe(0);
    expect(p.reservedCount).toBe(1);
    expect(availableCount(p)).toBe(2);
  });

  it("예약 중 횟수를 포함해 잔여가 없으면 예약할 수 없다", async () => {
    const { ctx, coachId, memberId } = await setup();
    await book(ctx, coachId, [memberId], "2027-01-10", "10:00");
    await book(ctx, coachId, [memberId], "2027-01-11", "10:00");
    await book(ctx, coachId, [memberId], "2027-01-12", "10:00");
    await expectCode(book(ctx, coachId, [memberId], "2027-01-13", "10:00"), "NO_AVAILABLE_COUNT");
  });

  it("완료와 노쇼는 1회 차감, 취소는 차감 없음", async () => {
    const { ctx, coachId, memberId, ticket } = await setup();
    const a = await book(ctx, coachId, [memberId], "2027-01-10", "10:00");
    const b = await book(ctx, coachId, [memberId], "2027-01-11", "10:00");
    const c = await book(ctx, coachId, [memberId], "2027-01-12", "10:00");
    await updateParticipant(ctx, a._id, a.participants[0]._id, { status: "COMPLETED" });
    await updateParticipant(ctx, b._id, b.participants[0]._id, { status: "NO_SHOW" });
    await updateParticipant(ctx, c._id, c.participants[0]._id, { status: "CANCELED" });
    const p = await mp(ticket._id);
    expect(p.usedCount).toBe(2);
    expect(p.reservedCount).toBe(0);
    expect(availableCount(p)).toBe(1);
  });

  it("같은 완료 처리를 두 번 보내도 한 번만 차감한다", async () => {
    const { ctx, coachId, memberId, ticket } = await setup();
    const a = await book(ctx, coachId, [memberId], "2027-01-10", "10:00");
    await Promise.allSettled([
      updateParticipant(ctx, a._id, a.participants[0]._id, { status: "COMPLETED" }),
      updateParticipant(ctx, a._id, a.participants[0]._id, { status: "COMPLETED" }),
    ]);
    expect((await mp(ticket._id)).usedCount).toBe(1);
  });

  it("차감된 예약은 취소할 수 없다", async () => {
    const { ctx, coachId, memberId } = await setup();
    const a = await book(ctx, coachId, [memberId], "2027-01-10", "10:00");
    await updateParticipant(ctx, a._id, a.participants[0]._id, { status: "COMPLETED" });
    await expectCode(updateParticipant(ctx, a._id, a.participants[0]._id, { status: "CANCELED" }), "INVALID_STATE");
  });

  it("마지막 1회를 동시에 예약하면 하나만 성공한다", async () => {
    const { ctx, coachId, member } = await setup();
    const other = await couponFor(ctx, member._id, 1, "2027-01-01");
    // 3회권을 다 쓰게 해 1회권만 남긴다
    await MemberProduct.updateMany({ memberId: member._id, _id: { $ne: other._id } }, { $set: { usedCount: 3 } });
    const results = await Promise.allSettled([
      book(ctx, coachId, [id(member)], "2027-01-10", "10:00"),
      book(ctx, coachId, [id(member)], "2027-01-10", "12:00"),
    ]);
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    expect((await mp(other._id)).reservedCount).toBe(1);
  });

  it("잔여가 0이 되면 EXHAUSTED, 복구하면 ACTIVE", async () => {
    const { ctx, coachId, member } = await setup();
    const one = await couponFor(ctx, member._id, 1, "2026-01-01");
    const l = await book(ctx, coachId, [id(member)], "2027-01-10", "10:00");
    expect(l.participants[0].memberProductId.toString()).toBe(id(one)); // BR-8 결제일 빠른 순
    await updateParticipant(ctx, l._id, l.participants[0]._id, { status: "COMPLETED" });
    expect((await mp(one._id)).status).toBe("EXHAUSTED");
    await adjust(ctx, one._id, { delta: -1, reason: "선생님 재량 복구" });
    expect((await mp(one._id)).status).toBe("ACTIVE");
  });

  it("과거 날짜 레슨은 바로 완료되고 차감된다 (BR-13)", async () => {
    const { ctx, coachId, memberId, ticket } = await setup();
    const l = await book(ctx, coachId, [memberId], "2026-12-20", "10:00");
    expect(l.participants[0].status).toBe("COMPLETED");
    const p = await mp(ticket._id);
    expect(p.usedCount).toBe(1);
    expect(p.reservedCount).toBe(0);
  });
});

describe("코트 겹침 (BR-6)", () => {
  it("같은 시각, 부분 겹침은 막고 바로 이어지는 시각은 허용한다", async () => {
    const { ctx, coachId, member } = await setup();
    const m2 = await createMember(ctx, { name: "둘", phone: "", isMinor: false, skillLevel: "", goal: "", memo: "" });
    await couponFor(ctx, m2._id, 5);
    // 레슨 길이(설정값)에 맞춰 시각을 계산한다: 10:00 시작 레슨과 겹치는 시각, 바로 이어지는 시각.
    const at = (min: number) => `${String(Math.floor(min / 60)).padStart(2, "0")}:${String(min % 60).padStart(2, "0")}`;
    const start = 10 * 60;
    const len = config.lessonMinutes;
    await book(ctx, coachId, [id(member)], "2027-01-10", at(start));
    await expectCode(book(ctx, coachId, [id(m2)], "2027-01-10", at(start)), "LESSON_OVERLAP");
    await expectCode(book(ctx, coachId, [id(m2)], "2027-01-10", at(start + len - 10)), "LESSON_OVERLAP"); // 뒤쪽이 겹침
    await expectCode(book(ctx, coachId, [id(m2)], "2027-01-10", at(start - len + 10)), "LESSON_OVERLAP"); // 앞쪽이 겹침
    await book(ctx, coachId, [id(m2)], "2027-01-10", at(start + len)); // 끝나는 시각에 바로 시작
    // 실패한 시도가 예약 중 횟수나 슬롯을 남기지 않는다
    const p2 = await MemberProduct.findOne({ memberId: m2._id }).lean();
    expect(p2!.reservedCount).toBe(1);
    expect(await CourtSlot.countDocuments()).toBe(2 * (config.lessonMinutes / config.slotMinutes));
  });

  it("선생님이 달라도 업체 전체 기준으로 막는다", async () => {
    const { ctx, coachId, member } = await setup();
    const { createCoach } = await import("@/lib/services/catalog");
    const coach2 = await createCoach(ctx, { name: "이코치" });
    const m2 = await createMember(ctx, { name: "둘", phone: "", isMinor: false, skillLevel: "", goal: "", memo: "" });
    await couponFor(ctx, m2._id, 5);
    await book(ctx, coachId, [id(member)], "2027-01-10", "10:00");
    await expectCode(book(ctx, id(coach2), [id(m2)], "2027-01-10", "10:10"), "LESSON_OVERLAP");
  });

  it("동시에 겹치는 두 요청 중 하나만 성공한다", async () => {
    const { ctx, coachId, member } = await setup();
    const m2 = await createMember(ctx, { name: "둘", phone: "", isMinor: false, skillLevel: "", goal: "", memo: "" });
    await couponFor(ctx, m2._id, 5);
    const r = await Promise.allSettled([
      book(ctx, coachId, [id(member)], "2027-01-10", "10:00"),
      book(ctx, coachId, [id(m2)], "2027-01-10", "10:10"), // 레슨 길이가 20분 이상이면 항상 겹친다
    ]);
    expect(r.filter((x) => x.status === "fulfilled")).toHaveLength(1);
    expect(await Lesson.countDocuments()).toBe(1);
  });

  it("레슨을 취소하면 그 시간에 다시 예약할 수 있다", async () => {
    const { ctx, coachId, memberId } = await setup();
    const l = await book(ctx, coachId, [memberId], "2027-01-10", "10:00");
    await updateLesson(ctx, l._id, { status: "CANCELED" }, NOW);
    await book(ctx, coachId, [memberId], "2027-01-10", "10:00");
  });

  it("레슨 시간을 옮기면 슬롯도 옮겨지고, 자기 자신과는 겹침으로 보지 않는다", async () => {
    const { ctx, coachId, memberId } = await setup();
    const l = await book(ctx, coachId, [memberId], "2027-01-10", "10:00");
    await updateLesson(ctx, l._id, { time: "10:20" }, NOW);
    const slots = await CourtSlot.find({ lessonId: l._id }).sort({ slotStart: 1 }).lean();
    expect(slots[0].slotStart.toISOString()).toBe("2027-01-10T01:20:00.000Z");
    expect(slots).toHaveLength(config.lessonMinutes / config.slotMinutes);
  });

  it("시작 시각은 10분 단위여야 한다", async () => {
    const { ctx, coachId, memberId } = await setup();
    await expectCode(book(ctx, coachId, [memberId], "2027-01-10", "10:05"), "VALIDATION_ERROR");
  });
});

describe("단체 레슨 (BR-7)", () => {
  it("참여자마다 상태와 차감을 따로 관리한다", async () => {
    const { ctx, coachId, member, ticket } = await setup();
    const m2 = await createMember(ctx, { name: "둘", phone: "", isMinor: false, skillLevel: "", goal: "", memo: "" });
    const t2 = await couponFor(ctx, m2._id, 5);
    const l = await book(ctx, coachId, [id(member), id(m2)], "2027-01-10", "10:00");
    expect(l.participants).toHaveLength(2);
    const [p1, p2] = l.participants;
    await updateParticipant(ctx, l._id, p1._id, { status: "COMPLETED" });
    await updateParticipant(ctx, l._id, p2._id, { status: "CANCELED" });
    expect((await mp(ticket._id)).usedCount).toBe(1);
    expect((await mp(t2._id)).usedCount).toBe(0);
    expect((await mp(t2._id)).reservedCount).toBe(0);
  });

  it("한 명이라도 잔여가 없으면 레슨 전체가 만들어지지 않고 앞사람 예약도 되돌린다", async () => {
    const { ctx, coachId, member, ticket } = await setup();
    const m2 = await createMember(ctx, { name: "둘", phone: "", isMinor: false, skillLevel: "", goal: "", memo: "" });
    await expectCode(book(ctx, coachId, [id(member), id(m2)], "2027-01-10", "10:00"), "NO_AVAILABLE_COUNT");
    expect((await mp(ticket._id)).reservedCount).toBe(0);
    expect(await CourtSlot.countDocuments()).toBe(0);
  });

  it("모든 참여자가 취소되면 레슨도 취소되어 코트가 비워진다", async () => {
    const { ctx, coachId, memberId } = await setup();
    const l = await book(ctx, coachId, [memberId], "2027-01-10", "10:00");
    await updateParticipant(ctx, l._id, l.participants[0]._id, { status: "CANCELED" });
    expect((await Lesson.findById(l._id).lean())!.status).toBe("CANCELED");
    expect(await CourtSlot.countDocuments()).toBe(0);
  });
});

describe("휴회 (BR-9, §12-Q4)", () => {
  it("휴회 기간에는 예약할 수 없고, 이미 잡힌 예약은 취소된다", async () => {
    const { ctx, coachId, memberId, ticket } = await setup();
    const inPause = await book(ctx, coachId, [memberId], "2027-01-12", "10:00");
    const outside = await book(ctx, coachId, [memberId], "2027-01-20", "10:00");
    const res = await changeStatus(ctx, ticket._id, {
      action: "PAUSE", startDate: "2027-01-11", endDate: "2027-01-15", reason: "부상",
    });
    expect(res.canceledReservations).toBe(1);
    expect((await Lesson.findById(inPause._id).lean())!.participants[0].status).toBe("CANCELED");
    expect((await Lesson.findById(outside._id).lean())!.participants[0].status).toBe("RESERVED");
    await expectCode(book(ctx, coachId, [memberId], "2027-01-13", "10:00"), "PRODUCT_PAUSED");
    await book(ctx, coachId, [memberId], "2027-01-16", "10:00");
  });

  it("휴회 기간으로 레슨을 옮길 수 없다", async () => {
    const { ctx, coachId, memberId, ticket } = await setup();
    await changeStatus(ctx, ticket._id, { action: "PAUSE", startDate: "2027-01-11", endDate: "2027-01-15", reason: "여행" });
    const l = await book(ctx, coachId, [memberId], "2027-01-20", "10:00");
    await expectCode(updateLesson(ctx, l._id, { date: "2027-01-12" }, NOW), "PRODUCT_PAUSED");
  });
});

describe("양도·환불·수동 조정 (§4.6, §4.7)", () => {
  it("양도하면 예정 레슨을 취소하고 남은 횟수로 새 수강권을 만든다", async () => {
    const { ctx, coachId, memberId, ticket } = await setup();
    const done = await book(ctx, coachId, [memberId], "2026-12-20", "10:00"); // 과거 → 1회 사용
    expect(done.participants[0].status).toBe("COMPLETED");
    await book(ctx, coachId, [memberId], "2027-01-10", "10:00");
    const m2 = await createMember(ctx, { name: "받는사람", phone: "", isMinor: false, skillLevel: "", goal: "", memo: "" });
    const res = await changeStatus(ctx, ticket._id, { action: "TRANSFER", toMemberId: id(m2), reason: "" });
    expect(res.canceledReservations).toBe(1);
    expect(res.memberProduct!.status).toBe("TRANSFERRED");
    expect(res.memberProduct!.reservedCount).toBe(0);
    expect(res.newMemberProduct!.totalCount).toBe(2);
    expect(res.newMemberProduct!.memberId.toString()).toBe(id(m2));
    await expectCode(book(ctx, coachId, [memberId], "2027-01-11", "10:00"), "NO_AVAILABLE_COUNT");
  });

  it("환불은 상태와 메모만 기록하고 예약을 취소한다", async () => {
    const { ctx, coachId, memberId, ticket } = await setup();
    await book(ctx, coachId, [memberId], "2027-01-10", "10:00");
    const res = await changeStatus(ctx, ticket._id, { action: "REFUND", refundedOn: "2027-01-05", memo: "이사" });
    expect(res.memberProduct!.status).toBe("REFUNDED");
    expect(res.memberProduct!.statusReason).toContain("2027-01-05");
    expect(res.canceledReservations).toBe(1);
  });

  it("수동 조정은 사유가 필수이고 이력을 남긴다", async () => {
    const { ctx, member, ticket } = await setup();
    await expectCode(adjust(ctx, ticket._id, { delta: 1, reason: "  " }), "ADJUSTMENT_REASON_REQUIRED");
    await adjust(ctx, ticket._id, { delta: 2, reason: "지난주 미기록분" });
    expect((await mp(ticket._id)).usedCount).toBe(2);
    await expectCode(adjust(ctx, ticket._id, { delta: 5, reason: "초과" }), "VALIDATION_ERROR");
    await expectCode(adjust(ctx, ticket._id, { delta: -3, reason: "과다 복구" }), "VALIDATION_ERROR");
    const detail = await getMemberDetail(ctx, member._id);
    expect(detail.adjustments).toHaveLength(1);
    expect(detail.adjustments[0].reason).toBe("지난주 미기록분");
  });
});

describe("정기형 (§4.9)", () => {
  it("요일·시간·시작일로 기간 안에서 횟수만큼 레슨을 만든다", async () => {
    const { ctx, coachId, member } = await setup();
    const fixed = await createProduct(ctx, {
      name: "화요일 정기", type: "FIXED_SCHEDULE", totalCount: 4, price: 200000, periodDays: 90,
    });
    const res = await enroll(
      ctx, member._id,
      {
        productId: id(fixed), paidAt: "2027-01-02", paymentMethod: "카드", memo: "",
        schedule: { slots: [{ weekday: 2, startTime: "19:00" }], startsOn: "2027-01-02", coachId },
      },
      NOW,
    );
    expect(res.lessons).toHaveLength(4);
    const lessons = await Lesson.find({ _id: { $in: res.lessons } }).sort({ startAt: 1 }).lean();
    expect(lessons[0].startAt.toISOString()).toBe("2027-01-05T10:00:00.000Z"); // 화 19:00 KST
    expect(lessons[3].startAt.toISOString()).toBe("2027-01-26T10:00:00.000Z");
    expect(res.memberProduct.reservedCount).toBe(4);
    expect(res.memberProduct.endsOn).toBe("2027-04-01");
  });

  it("주 2회(화 19:00, 목 20:00)는 두 요일을 날짜순으로 번갈아 만든다", async () => {
    const { ctx, coachId, member } = await setup();
    const fixed = await createProduct(ctx, {
      name: "주2회", type: "FIXED_SCHEDULE", totalCount: 5, price: 0, periodDays: 90,
    });
    const res = await enroll(
      ctx, member._id,
      {
        productId: id(fixed), paidAt: "2027-01-02", paymentMethod: "", memo: "",
        schedule: {
          slots: [{ weekday: 4, startTime: "20:00" }, { weekday: 2, startTime: "19:00" }],
          startsOn: "2027-01-02", coachId,
        },
      },
      NOW,
    );
    const lessons = await Lesson.find({ _id: { $in: res.lessons } }).sort({ startAt: 1 }).lean();
    expect(lessons.map((l) => l.startAt.toISOString())).toEqual([
      "2027-01-05T10:00:00.000Z", // 화 19:00 KST
      "2027-01-07T11:00:00.000Z", // 목 20:00 KST
      "2027-01-12T10:00:00.000Z",
      "2027-01-14T11:00:00.000Z",
      "2027-01-19T10:00:00.000Z",
    ]);
    expect(res.memberProduct.reservedCount).toBe(5);
  });

  it("같은 요일을 두 번 고를 수 없다", async () => {
    const { enrollSchema } = await import("@/lib/services/enrollments");
    const r = enrollSchema.safeParse({
      productId: "000000000000000000000000", paidAt: "2027-01-02",
      schedule: { slots: [{ weekday: 2, startTime: "19:00" }, { weekday: 2, startTime: "20:00" }], startsOn: "2027-01-02", coachId: "000000000000000000000000" },
    });
    expect(r.success).toBe(false);
  });

  it("한 회차라도 코트가 겹치면 전체를 되돌린다", async () => {
    const { ctx, coachId, member, memberId } = await setup();
    await book(ctx, coachId, [memberId], "2027-01-12", "19:00");
    const fixed = await createProduct(ctx, {
      name: "화요일 정기", type: "FIXED_SCHEDULE", totalCount: 4, price: 0, periodDays: 90,
    });
    const err = await enroll(
      ctx, member._id,
      {
        productId: id(fixed), paidAt: "2027-01-02", paymentMethod: "", memo: "",
        schedule: { slots: [{ weekday: 2, startTime: "19:00" }], startsOn: "2027-01-02", coachId },
      },
      NOW,
    ).catch((e) => e);
    expect(err).toBeInstanceOf(AppError);
    expect(err.code).toBe("LESSON_OVERLAP");
    expect(err.details.dates).toEqual(["2027-01-12"]);
    expect(await MemberProduct.countDocuments({ productId: fixed._id })).toBe(0);
    expect(await Lesson.countDocuments()).toBe(1);
  });
});

describe("회원 계정 권한 (§3)", () => {
  async function memberCtx(ctx: AuthContext, memberId: string): Promise<AuthContext> {
    return { ...ctx, role: "MEMBER", memberId: new (await import("mongoose")).Types.ObjectId(memberId) };
  }

  it("본인 쿠폰형으로 본인 예약만 만들고, 취소는 신청만 할 수 있다", async () => {
    const { ctx, coachId, memberId } = await setup();
    const me = await memberCtx(ctx, memberId);
    const l = await book(me, coachId, [memberId], "2027-01-10", "10:00");
    await expectCode(updateParticipant(me, l._id, l.participants[0]._id, { status: "COMPLETED" }), "FORBIDDEN");
    // 회원은 바로 취소하지 못하고 사유를 적어 신청한다 (업체가 승인해야 취소된다)
    await expectCode(updateParticipant(me, l._id, l.participants[0]._id, { status: "CANCELED" }), "FORBIDDEN");
    await requestCancel(me, l._id, l.participants[0]._id, { reason: "개인 사정" }, NOW);

    const other = await createMember(ctx, { name: "남", phone: "", isMinor: false, skillLevel: "", goal: "", memo: "" });
    await couponFor(ctx, other._id, 3);
    await expectCode(book(me, coachId, [id(other)], "2027-01-11", "10:00"), "FORBIDDEN");
  });

  it("정기형 수강권으로는 직접 예약할 수 없다", async () => {
    const { ctx, coachId } = await setup();
    const m = await createMember(ctx, { name: "정기", phone: "", isMinor: false, skillLevel: "", goal: "", memo: "" });
    const fixed = await createProduct(ctx, { name: "정기", type: "FIXED_SCHEDULE", totalCount: 2, price: 0, periodDays: 30 });
    const res = await enroll(ctx, m._id, {
      productId: id(fixed), paidAt: "2027-01-02", paymentMethod: "", memo: "",
      schedule: { slots: [{ weekday: 3, startTime: "08:00" }], startsOn: "2027-01-02", coachId },
    }, NOW);
    const me = await memberCtx(ctx, id(m));
    await expectCode(
      createLesson(me, {
        date: "2027-01-10", time: "12:00", coachId,
        participants: [{ memberId: id(m), memberProductId: id(res.memberProduct) }], memo: "",
      }, NOW),
      "FORBIDDEN",
    );
  });

  it("달력에서 남의 레슨은 시간 점유만 보인다", async () => {
    const { ctx, coachId, memberId } = await setup();
    const other = await createMember(ctx, { name: "남", phone: "", isMinor: false, skillLevel: "", goal: "", memo: "" });
    await couponFor(ctx, other._id, 3);
    await book(ctx, coachId, [memberId], "2027-01-10", "10:00");
    await book(ctx, coachId, [id(other)], "2027-01-10", "12:00");
    const me = await memberCtx(ctx, memberId);
    const list = (await listLessons(me, { from: "2027-01-10", to: "2027-01-10" })) as Record<string, unknown>[];
    expect(list).toHaveLength(2);
    expect(list[0].mine).toBe(true);
    expect((list[0].coach as { name: string }).name).toBe("김코치");
    expect(list[1]).toEqual({ _id: expect.anything(), startAt: expect.any(Date), endAt: expect.any(Date), mine: false, busy: true });
  });
});

describe("회원 삭제 (BR-14)", () => {
  it("목록에서 숨기고 기록은 남기며 사진은 지운다", async () => {
    const { ctx, coachId, member, memberId } = await setup();
    await book(ctx, coachId, [memberId], "2026-12-20", "10:00");
    const future = await book(ctx, coachId, [memberId], "2027-01-10", "10:00");
    const file = new File([new Uint8Array([0xff, 0xd8, 0xff])], "id.jpg", { type: "image/jpeg" });
    await savePhoto(ctx, member._id, file);
    const stored = (await Member.findById(member._id).lean())!.idPhotoPath!;
    const abs = path.join(config.storageDir, stored);
    await expect(fs.stat(abs)).resolves.toBeTruthy();

    await deleteMember(ctx, member._id);
    const after = (await Member.findById(member._id).lean())!;
    expect(after.status).toBe("DELETED");
    expect(after.idPhotoPath).toBeNull();
    await expect(fs.stat(abs)).rejects.toThrow();
    expect(await Lesson.countDocuments({ "participants.memberId": member._id })).toBe(2);
    expect(await MemberProduct.countDocuments({ memberId: member._id })).toBe(1);
    expect((await Lesson.findById(future._id).lean())!.participants[0].status).toBe("CANCELED");
  });

  it("미성년자는 보호자 연락처가 필수다 (BR-15)", async () => {
    const { memberCreateSchema } = await import("@/lib/services/members");
    expect(memberCreateSchema.safeParse({ name: "어린이", isMinor: true }).success).toBe(false);
    expect(memberCreateSchema.safeParse({ name: "어린이", isMinor: true, guardianPhone: "010-1" }).success).toBe(true);
  });
});
