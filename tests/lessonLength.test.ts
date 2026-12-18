import { describe, expect, it } from "vitest";
import type { AuthContext } from "@/lib/auth";
import { config } from "@/lib/config";
import { CourtSlot, MemberProduct } from "@/lib/models";
import { listAvailability } from "@/lib/services/availability";
import { createProduct, productCreateSchema, updateProduct } from "@/lib/services/catalog";
import { enroll } from "@/lib/services/enrollments";
import { createLesson, updateLesson } from "@/lib/services/lessons";
import { createMember } from "@/lib/services/members";
import { couponFor, id, newAcademy, NOW, seed, setupTestDb } from "./helpers";

setupTestDb();

const blank = { phone: "", isMinor: false, skillLevel: "", goal: "", memo: "" };
const minutesOf = (l: { startAt: Date; endAt: Date }) => (l.endAt.getTime() - l.startAt.getTime()) / 60_000;

/** lessonMinutes 길이의 쿠폰 상품을 만들어 회원에게 결제해 준다 */
async function couponOfLength(ctx: AuthContext, memberId: Parameters<typeof enroll>[1], lessonMinutes: number) {
  const product = await createProduct(ctx, productCreateSchema.parse({
    name: `${lessonMinutes}분 쿠폰`, type: "COUPON", totalCount: 5, price: 0, lessonMinutes,
  }));
  const res = await enroll(ctx, memberId, { productId: id(product), paidAt: "2026-10-01", paymentMethod: "", memo: "" });
  return { product, ticket: res.memberProduct };
}

describe("상품별 레슨 길이", () => {
  it("30분 쿠폰으로 잡은 레슨은 30분이고 코트도 30분을 차지한다", async () => {
    const ctx = await newAcademy();
    const s = await seed(ctx);
    const { ticket } = await couponOfLength(ctx, s.member._id, 30);
    expect(ticket.lessonMinutes).toBe(30);

    const lesson = await createLesson(ctx, {
      date: "2027-01-10", time: "10:00", coachId: id(s.coach), participants: [{ memberId: id(s.member) }], memo: "",
    }, NOW);
    expect(minutesOf(lesson)).toBe(30);
    expect(await CourtSlot.countDocuments({ lessonId: lesson._id })).toBe(30 / config.slotMinutes);
  });

  it("길이를 정하지 않은 예전 상품은 기본 길이를 쓴다", async () => {
    const ctx = await newAcademy();
    const s = await seed(ctx);
    await couponFor(ctx, s.member._id, 5);
    const lesson = await createLesson(ctx, {
      date: "2027-01-10", time: "10:00", coachId: id(s.coach), participants: [{ memberId: id(s.member) }], memo: "",
    }, NOW);
    expect(minutesOf(lesson)).toBe(config.lessonMinutes);
  });

  it("단체 레슨은 참여자 수강권 중 긴 길이로 잡는다", async () => {
    const ctx = await newAcademy();
    const s = await seed(ctx);
    const m2 = await createMember(ctx, { name: "둘", ...blank });
    await couponOfLength(ctx, s.member._id, 20);
    await couponOfLength(ctx, m2._id, 30);
    const lesson = await createLesson(ctx, {
      date: "2027-01-10", time: "10:00", coachId: id(s.coach),
      participants: [{ memberId: id(s.member) }, { memberId: id(m2) }], memo: "",
    }, NOW);
    expect(minutesOf(lesson)).toBe(30);
  });

  it("레슨을 옮겨도 길이는 그대로다", async () => {
    const ctx = await newAcademy();
    const s = await seed(ctx);
    await couponOfLength(ctx, s.member._id, 30);
    const lesson = await createLesson(ctx, {
      date: "2027-01-10", time: "10:00", coachId: id(s.coach), participants: [{ memberId: id(s.member) }], memo: "",
    }, NOW);
    const moved = await updateLesson(ctx, lesson._id, { time: "14:00" }, NOW);
    expect(minutesOf({ startAt: new Date(moved.startAt), endAt: new Date(moved.endAt) })).toBe(30);
    expect(await CourtSlot.countDocuments({ lessonId: lesson._id })).toBe(30 / config.slotMinutes);
  });

  it("상품 길이를 바꿔도 이미 결제한 수강권은 원래 길이다", async () => {
    const ctx = await newAcademy();
    const s = await seed(ctx);
    const { product, ticket } = await couponOfLength(ctx, s.member._id, 20);
    await updateProduct(ctx, product._id, { lessonMinutes: 30 });
    expect((await MemberProduct.findById(ticket._id).lean())!.lessonMinutes).toBe(20);
  });

  it("허용하지 않은 길이는 거부한다", () => {
    const r = productCreateSchema.safeParse({ name: "x", type: "COUPON", totalCount: 5, price: 0, lessonMinutes: 25 });
    expect(r.success).toBe(false);
  });

  it("가능 시간은 고른 길이로 찾는다", async () => {
    const ctx = await newAcademy();
    const res = await listAvailability(ctx, { from: "2027-01-10", days: 1, minutes: 30 }, NOW);
    expect(res.rules.lessonMinutes).toBe(30);
    expect(res.days[0].times.slice(0, 3)).toEqual(["06:00", "06:30", "07:00"]);
  });
});
