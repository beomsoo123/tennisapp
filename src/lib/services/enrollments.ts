/** 수강권 결제 등록 (§4.5), 상태 변경 (§4.6), 수동 차감·복구 (§4.7), 정기 레슨 (§4.9) */
import { Types } from "mongoose";
import { z } from "zod";
import type { AuthContext } from "../auth";
import { AppError } from "../errors";
import { CountAdjustment, CourtSlot, Lesson, Member, MemberProduct, Product } from "../models";
import { addDays, isValidDate, kstToUtc, kstWeekday, TIME_RE, todayKst } from "../time";
import { requireActiveCoach } from "./catalog";
import { cancelReservations, createLessonAt } from "./lessons";
import { ticketMinutes } from "./lessonLength";
import { availableCount, isPausedOn, refreshExpired, remainingCount, syncExhausted } from "./memberProducts";

const objectId = z.string().refine((v) => Types.ObjectId.isValid(v), "잘못된 ID입니다.");
const dateStr = z.string().refine(isValidDate, "날짜 형식이 올바르지 않습니다 (YYYY-MM-DD).");

export const enrollSchema = z.object({
  productId: objectId,
  paidAt: dateStr,
  paymentMethod: z.string().trim().max(30).default(""),
  /** 생략하면 상품 가격 (§4.5) */
  pricePaid: z.number().int().min(0).optional(),
  memo: z.string().max(1000).default(""),
  /** 정기형만: 요일(0=일)·시각 목록(주 1회면 1개, 주 2회면 2개), 시작일, 담당 선생님 */
  schedule: z
    .object({
      slots: z
        .array(z.object({ weekday: z.number().int().min(0).max(6), startTime: z.string().regex(TIME_RE) }))
        .min(1, "요일을 하나 이상 고르세요.")
        .max(7)
        .refine((s) => new Set(s.map((x) => x.weekday)).size === s.length, "같은 요일을 두 번 고를 수 없습니다."),
      startsOn: dateStr,
      coachId: objectId,
    })
    .optional(),
});

export const statusChangeSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("PAUSE"),
    startDate: dateStr,
    endDate: dateStr,
    reason: z.string().trim().min(1, "휴회 사유를 입력하세요.").max(500),
  }),
  z.object({ action: z.literal("REMOVE_PAUSE"), pauseId: objectId }),
  z.object({
    action: z.literal("TRANSFER"),
    toMemberId: objectId,
    reason: z.string().trim().max(500).default(""),
  }),
  z.object({
    action: z.literal("REFUND"),
    refundedOn: dateStr,
    memo: z.string().trim().max(500).default(""),
  }),
]);

export const adjustmentSchema = z.object({
  delta: z.number().int().refine((d) => d !== 0, "변화량은 0이 아니어야 합니다."),
  reason: z.string().optional(),
});

async function requireMember(academyId: Types.ObjectId, id: Types.ObjectId) {
  const m = await Member.findOne({ _id: id, academyId, status: "ACTIVE" }).lean();
  if (!m) throw new AppError("NOT_FOUND", "회원을 찾을 수 없습니다.");
  return m;
}

async function requireMemberProduct(academyId: Types.ObjectId, id: Types.ObjectId) {
  const mp = await MemberProduct.findOne({ _id: id, academyId }).lean();
  if (!mp) throw new AppError("NOT_FOUND", "수강권을 찾을 수 없습니다.");
  return mp;
}

export interface ScheduleSlot {
  weekday: number;
  startTime: string;
}

/**
 * 정기형: 시작일부터 기간 안에서 고른 요일들의 회차를 날짜순으로 횟수만큼 뽑는다.
 * 예) 화·목 주 2회, 8회권 → 화, 목, 화, 목 … 8회.
 */
export function fixedScheduleDates(startsOn: string, endsOn: string, slots: ScheduleSlot[], count: number) {
  const byWeekday = new Map(slots.map((s) => [s.weekday, s.startTime]));
  const out: { date: string; startTime: string }[] = [];
  for (let d = startsOn; d <= endsOn && out.length < count; d = addDays(d, 1)) {
    const time = byWeekday.get(kstWeekday(d));
    if (time) out.push({ date: d, startTime: time });
  }
  return out;
}

export async function enroll(
  ctx: AuthContext,
  memberId: Types.ObjectId,
  input: z.infer<typeof enrollSchema>,
  now = new Date(),
) {
  await requireMember(ctx.academyId, memberId);
  const product = await Product.findOne({ _id: input.productId, academyId: ctx.academyId }).lean();
  if (!product) throw new AppError("NOT_FOUND", "상품을 찾을 수 없습니다.");
  if (product.status !== "ACTIVE") {
    throw new AppError("VALIDATION_ERROR", "비활성 상품은 결제할 수 없습니다.");
  }
  const isFixed = product.type === "FIXED_SCHEDULE";
  if (isFixed && !input.schedule) {
    throw new AppError("VALIDATION_ERROR", "정기형은 요일, 시간, 시작일, 선생님이 필요합니다.");
  }
  if (isFixed && product.weekdays?.length) {
    // 상품에 수업 요일이 정해져 있으면 정확히 그 요일들로만 등록한다 (예: 화·목 고정반).
    const want = [...product.weekdays].sort((a, b) => a - b).join(",");
    const got = input.schedule!.slots.map((s) => s.weekday).sort((a, b) => a - b).join(",");
    if (want !== got) {
      const names = product.weekdays.map((w) => "일월화수목금토"[w]).join("·");
      throw new AppError("VALIDATION_ERROR", `이 상품은 ${names} 수업입니다. ${names}요일 시각을 정해 주세요.`);
    }
  }
  if (isFixed) await requireActiveCoach(ctx.academyId, new Types.ObjectId(input.schedule!.coachId));

  const startsOn = isFixed ? input.schedule!.startsOn : input.paidAt;
  const days = isFixed ? product.periodDays : product.validDays;
  const endsOn = days ? addDays(startsOn, days - 1) : null;

  let sessions: { date: string; startTime: string }[] = [];
  if (isFixed) {
    sessions = fixedScheduleDates(startsOn, endsOn!, input.schedule!.slots, product.totalCount);
    if (sessions.length === 0) throw new AppError("VALIDATION_ERROR", "기간 안에 해당 요일이 없습니다.");
  }

  // 상품 정보는 스냅샷으로 복사한다 (§4.4).
  const mp = await MemberProduct.create({
    academyId: ctx.academyId,
    memberId,
    productId: product._id,
    productName: product.name,
    type: product.type,
    totalCount: product.totalCount,
    lessonMinutes: ticketMinutes(product),
    paidAt: input.paidAt,
    paymentMethod: input.paymentMethod,
    pricePaid: input.pricePaid ?? product.price,
    startsOn,
    endsOn,
    memo: input.memo,
    fixedSchedule: isFixed
      ? { ...input.schedule!, coachId: new Types.ObjectId(input.schedule!.coachId) }
      : null,
  });

  if (!isFixed) return { memberProduct: mp.toObject(), lessons: [] };

  // §4.9: 정기 레슨을 만든다. 한 회차라도 코트가 겹치면 전체를 되돌리고 겹친 날짜를 알려 준다.
  const created: Types.ObjectId[] = [];
  const conflicts: string[] = [];
  for (const { date, startTime } of sessions) {
    try {
      const lesson = await createLessonAt(
        ctx.academyId,
        ctx.userId,
        {
          startAt: kstToUtc(date, startTime),
          coachId: new Types.ObjectId(input.schedule!.coachId),
          participants: [{ memberId, memberProductId: mp._id }],
          memo: `정기: ${product.name}`,
        },
        { now },
      );
      created.push(lesson._id);
    } catch (err) {
      if (err instanceof AppError && err.code === "LESSON_OVERLAP") conflicts.push(date);
      else {
        await rollbackEnrollment(ctx, mp._id, created);
        throw err;
      }
    }
  }
  if (conflicts.length > 0) {
    await rollbackEnrollment(ctx, mp._id, created);
    throw new AppError("LESSON_OVERLAP", `코트가 겹치는 날짜가 있습니다: ${conflicts.join(", ")}`, {
      dates: conflicts,
    });
  }
  return { memberProduct: (await MemberProduct.findById(mp._id).lean())!, lessons: created };
}

async function rollbackEnrollment(ctx: AuthContext, mpId: Types.ObjectId, lessonIds: Types.ObjectId[]) {
  await CourtSlot.deleteMany({ lessonId: { $in: lessonIds } });
  await Lesson.deleteMany({ _id: { $in: lessonIds }, academyId: ctx.academyId });
  await MemberProduct.deleteOne({ _id: mpId });
}

export async function changeStatus(
  ctx: AuthContext,
  mpId: Types.ObjectId,
  input: z.infer<typeof statusChangeSchema>,
) {
  const mp = await requireMemberProduct(ctx.academyId, mpId);
  const now = new Date();

  switch (input.action) {
    case "PAUSE": {
      if (input.endDate < input.startDate) {
        throw new AppError("VALIDATION_ERROR", "종료일이 시작일보다 빠릅니다.");
      }
      const paused = await MemberProduct.updateOne(
        { _id: mpId, status: { $nin: ["TRANSFERRED", "REFUNDED"] } },
        { $push: { pauses: { startDate: input.startDate, endDate: input.endDate, reason: input.reason } } },
      );
      if (paused.matchedCount === 0) throw new AppError("PRODUCT_NOT_ACTIVE");
      // §12-Q4 기본안: 휴회 기간에 이미 잡힌 예약은 자동 취소, 기간 연장은 수동.
      const canceled = await cancelReservations(ctx.academyId, {
        memberProductId: mpId,
        fromDate: input.startDate,
        toDate: input.endDate,
      });
      return { memberProduct: await MemberProduct.findById(mpId).lean(), canceledReservations: canceled };
    }
    case "REMOVE_PAUSE": {
      await MemberProduct.updateOne({ _id: mpId }, { $pull: { pauses: { _id: input.pauseId } } });
      return { memberProduct: await MemberProduct.findById(mpId).lean(), canceledReservations: 0 };
    }
    case "TRANSFER": {
      const to = new Types.ObjectId(input.toMemberId);
      if (to.equals(mp.memberId)) throw new AppError("VALIDATION_ERROR", "같은 회원에게 양도할 수 없습니다.");
      const target = await requireMember(ctx.academyId, to);
      const from = await requireMember(ctx.academyId, mp.memberId);
      // 상태를 먼저 닫아 새 예약이 들어오지 못하게 한 뒤 예정 레슨을 취소한다 (BR-12).
      // §12-Q6: 기간이 끝난 수강권의 남은 횟수는 소멸하므로 양도할 수 없다.
      if (mp.status === "EXPIRED") throw new AppError("PRODUCT_NOT_ACTIVE", "기간이 끝난 수강권은 양도할 수 없습니다.");
      const closed = await MemberProduct.findOneAndUpdate(
        { _id: mpId, status: { $in: ["ACTIVE", "EXHAUSTED"] } },
        {
          $set: {
            status: "TRANSFERRED",
            statusChangedAt: now,
            statusReason: `${target.name}에게 양도${input.reason ? ` (${input.reason})` : ""}`,
            transferredToMemberId: to,
          },
        },
      );
      if (!closed) throw new AppError("PRODUCT_NOT_ACTIVE");
      const canceled = await cancelReservations(ctx.academyId, { memberProductId: mpId, fromAt: now });
      const fresh = (await MemberProduct.findById(mpId).lean())!;
      // 지난 레슨의 미처리 예약(reservedCount)은 원래 회원 몫으로 남긴다.
      const remaining = fresh.totalCount - fresh.usedCount - fresh.reservedCount;
      let created = null;
      if (remaining > 0) {
        created = await MemberProduct.create({
          academyId: ctx.academyId,
          memberId: to,
          productId: fresh.productId,
          productName: fresh.productName,
          type: fresh.type,
          totalCount: remaining,
          lessonMinutes: ticketMinutes(fresh),
          paidAt: todayKst(now),
          paymentMethod: "양도",
          pricePaid: 0,
          startsOn: todayKst(now),
          endsOn: fresh.endsOn,
          memo: `${from.name}에게서 양도받음${input.reason ? ` (${input.reason})` : ""}`,
          transferredFromId: fresh._id,
        });
      }
      return { memberProduct: fresh, newMemberProduct: created?.toObject() ?? null, canceledReservations: canceled };
    }
    case "REFUND": {
      const closed = await MemberProduct.findOneAndUpdate(
        { _id: mpId, status: { $in: ["ACTIVE", "EXHAUSTED", "EXPIRED"] } },
        {
          $set: {
            status: "REFUNDED",
            statusChangedAt: now,
            statusReason: `${input.refundedOn} 환불${input.memo ? ` (${input.memo})` : ""}`,
          },
        },
      );
      if (!closed) throw new AppError("PRODUCT_NOT_ACTIVE");
      const canceled = await cancelReservations(ctx.academyId, { memberProductId: mpId, fromAt: now });
      return { memberProduct: await MemberProduct.findById(mpId).lean(), canceledReservations: canceled };
    }
  }
}

/**
 * §4.7, BR-10: 사용 횟수를 직접 늘리거나(차감) 줄인다(복구). 사유는 필수이며 이력을 남긴다.
 * delta > 0 이면 차감, delta < 0 이면 복구.
 */
export async function adjust(ctx: AuthContext, mpId: Types.ObjectId, input: z.infer<typeof adjustmentSchema>) {
  const reason = input.reason?.trim();
  if (!reason) throw new AppError("ADJUSTMENT_REASON_REQUIRED");
  const mp = await requireMemberProduct(ctx.academyId, mpId);
  if (["TRANSFERRED", "REFUNDED"].includes(mp.status)) throw new AppError("PRODUCT_NOT_ACTIVE");

  const ok = await MemberProduct.findOneAndUpdate(
    {
      _id: mpId,
      status: { $nin: ["TRANSFERRED", "REFUNDED"] },
      $expr: {
        $and: [
          { $gte: [{ $add: ["$usedCount", input.delta] }, 0] },
          { $lte: [{ $add: ["$usedCount", "$reservedCount", input.delta] }, "$totalCount"] },
        ],
      },
    },
    { $inc: { usedCount: input.delta } },
  );
  if (!ok) {
    throw new AppError(
      "VALIDATION_ERROR",
      input.delta > 0 ? "차감할 잔여 횟수가 부족합니다 (예약 중 포함)." : "복구할 사용 횟수가 없습니다.",
    );
  }
  await syncExhausted(mpId);
  const record = await CountAdjustment.create({
    academyId: ctx.academyId,
    memberProductId: mpId,
    memberId: mp.memberId,
    delta: input.delta,
    reason,
    createdBy: ctx.userId,
  });
  return { memberProduct: await MemberProduct.findById(mpId).lean(), adjustment: record.toObject() };
}

/** 회원 본인의 수강권과 잔여 (§3 "본인 잔여 횟수 조회") */
export async function myProducts(ctx: AuthContext) {
  await refreshExpired(ctx.academyId);
  const today = todayKst();
  const list = await MemberProduct.find({ academyId: ctx.academyId, memberId: ctx.memberId })
    .sort({ paidAt: -1 })
    .lean();
  return list.map((p) => ({
    _id: p._id,
    productName: p.productName,
    type: p.type,
    status: p.status,
    totalCount: p.totalCount,
    lessonMinutes: ticketMinutes(p),
    usedCount: p.usedCount,
    reservedCount: p.reservedCount,
    remaining: remainingCount(p),
    available: availableCount(p),
    startsOn: p.startsOn,
    endsOn: p.endsOn,
    pausedNow: isPausedOn(p, today),
    pauses: p.pauses.map((x) => ({ startDate: x.startDate, endDate: x.endDate })),
  }));
}
