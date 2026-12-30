/** 레슨 예약과 처리 (§4.8), 캘린더 조회 (§4.10) */
import { Types } from "mongoose";
import { z } from "zod";
import type { AuthContext } from "../auth";
import { config } from "../config";
import { AppError } from "../errors";
import { CourtSlot, Lesson, type LessonDoc, Member, MemberProduct } from "../models";
import { addDays, addMinutes, isValidDate, kstDate, kstTime, kstToUtc, TIME_RE } from "../time";
import { requireActiveCoach } from "./catalog";
import { groupMinutes, ticketMinutes } from "./lessonLength";
import { notifyAcademy, notifyMember } from "./notify";
import {
  assertUsableOn,
  consume,
  isPausedOn,
  pickTicket,
  remainingCount,
  release,
  reserve,
  reserveAny,
  unconsume,
} from "./memberProducts";

const objectId = z.string().refine((v) => Types.ObjectId.isValid(v), "잘못된 ID입니다.");
const dateStr = z.string().refine(isValidDate, "날짜 형식이 올바르지 않습니다 (YYYY-MM-DD).");
const timeStr = z.string().regex(TIME_RE, "시각 형식이 올바르지 않습니다 (HH:mm).");

const participantInput = z.object({
  memberId: objectId,
  /** 생략하면 BR-8에 따라 결제일이 빠른 수강권을 쓴다. */
  memberProductId: objectId.optional(),
});

export const lessonCreateSchema = z.object({
  date: dateStr,
  time: timeStr,
  coachId: objectId,
  participants: z.array(participantInput).min(1, "참여 회원을 1명 이상 선택하세요."),
  memo: z.string().max(1000).optional().default(""),
});

export const lessonUpdateSchema = z.object({
  date: dateStr.optional(),
  time: timeStr.optional(),
  coachId: objectId.optional(),
  memo: z.string().max(1000).optional(),
  addParticipants: z.array(participantInput).optional(),
  status: z.literal("CANCELED").optional(),
});

export const participantUpdateSchema = z.object({
  status: z.enum(["COMPLETED", "NO_SHOW", "CANCELED"]),
});

export const cancelRequestSchema = z.object({
  reason: z.string().trim().min(1, "취소 사유를 적어 주세요.").max(500, "취소 사유는 500자 이내로 적어 주세요."),
  /** 바꾸고 싶은 날짜·시각 (선택). 둘 다 있거나 둘 다 없어야 한다. */
  desiredDate: dateStr.optional(),
  desiredTime: timeStr.optional(),
}).refine((v) => !v.desiredDate === !v.desiredTime, { message: "바꿀 날짜와 시각을 함께 골라 주세요.", path: ["desiredTime"] });

/** APPROVE: 취소만(횟수 되돌림), MOVE: 회원이 고른 시각으로 변경, REJECT: 거절(예약 유지) */
export const cancelDecisionSchema = z.object({
  decision: z.enum(["APPROVE", "MOVE", "REJECT"]),
});

export const lessonRangeSchema = z.object({
  from: dateStr,
  to: dateStr,
  includeCanceled: z.enum(["0", "1"]).optional(),
});

type ParticipantStatus = "RESERVED" | "COMPLETED" | "NO_SHOW" | "CANCELED";
const oid = (v: string) => new Types.ObjectId(v);

/** 알림 글에 쓰는 시각: "1월 12일 (화) 19:00" */
export function slotText(at: Date) {
  const d = kstDate(at);
  return `${Number(d.slice(5, 7))}월 ${Number(d.slice(8, 10))}일 (${"일월화수목금토"[new Date(`${d}T00:00:00Z`).getUTCDay()]}) ${kstTime(at)}`;
}

/** 다른 작업 안에서 부를 때 알림을 겹쳐 보내지 않게 끈다 (예: 변경 승인 안의 레슨 옮기기) */
interface Quiet { silent?: boolean }

async function memberName(memberId: Types.ObjectId) {
  return (await Member.findById(memberId, { name: 1 }).lean())?.name ?? "회원";
}
const ACTIVE_PARTICIPANT = ["RESERVED", "COMPLETED", "NO_SHOW"];

// ---------------------------------------------------------------------------
// 코트 점유 (BR-6): 10분 단위 슬롯마다 (academyId, slotStart) 유니크 문서를 넣는다.
// 겹치는 레슨은 같은 슬롯을 넣으려다 유니크 위반이 나므로 동시 요청에도 하나만 성공한다.
// ---------------------------------------------------------------------------

function slotsOf(startAt: Date, endAt: Date): Date[] {
  const out: Date[] = [];
  for (let t = startAt.getTime(); t < endAt.getTime(); t += config.slotMinutes * 60_000) {
    out.push(new Date(t));
  }
  return out;
}

async function occupySlots(
  academyId: Types.ObjectId,
  lessonId: Types.ObjectId,
  slots: Date[],
): Promise<void> {
  if (slots.length === 0) return;
  try {
    await CourtSlot.insertMany(
      slots.map((slotStart) => ({ academyId, slotStart, lessonId })),
      { ordered: true },
    );
  } catch (err) {
    await CourtSlot.deleteMany({ lessonId, slotStart: { $in: slots } });
    if ((err as { code?: number }).code === 11000) throw new AppError("LESSON_OVERLAP");
    throw err;
  }
}

function assertOnGrid(startAt: Date) {
  if (startAt.getTime() % (config.slotMinutes * 60_000) !== 0) {
    throw new AppError("VALIDATION_ERROR", `시작 시각은 ${config.slotMinutes}분 단위여야 합니다.`);
  }
}

// ---------------------------------------------------------------------------
// 생성
// ---------------------------------------------------------------------------

interface NewParticipant {
  memberId: Types.ObjectId;
  memberProductId?: Types.ObjectId;
}

interface CreateOptions {
  /** 회원 직접 예약: 쿠폰형만, 과거 시각 불가 */
  memberBooking?: boolean;
  now?: Date;
}

async function assertMembers(academyId: Types.ObjectId, ids: Types.ObjectId[]) {
  const found = await Member.countDocuments({ _id: { $in: ids }, academyId, status: "ACTIVE" });
  if (found !== ids.length) throw new AppError("NOT_FOUND", "회원을 찾을 수 없습니다.");
}

/**
 * 참여자마다 수강권을 예약한다. 과거 레슨이면 바로 차감한다 (BR-13).
 * 중간에 실패하면 앞에서 한 예약·차감을 되돌린 뒤 에러를 던진다.
 */
async function bookParticipants(
  academyId: Types.ObjectId,
  date: string,
  people: NewParticipant[],
  opts: { past: boolean; couponOnly: boolean },
) {
  const booked: { memberId: Types.ObjectId; memberProductId: Types.ObjectId; consumed: boolean }[] = [];
  try {
    for (const p of people) {
      let mpId: Types.ObjectId;
      if (p.memberProductId) {
        mpId = p.memberProductId;
        if (opts.couponOnly) {
          const coupon = await MemberProduct.exists({ _id: mpId, type: "COUPON" });
          if (!coupon) throw new AppError("FORBIDDEN", "정기형 레슨은 업체에서 등록합니다.");
        }
        await reserve(academyId, mpId, p.memberId, date, { past: opts.past });
      } else {
        mpId = await reserveAny(academyId, p.memberId, date, { couponOnly: opts.couponOnly, past: opts.past });
      }
      const entry = { memberId: p.memberId, memberProductId: mpId, consumed: false };
      booked.push(entry);
      if (opts.past) {
        await consume(mpId, date);
        entry.consumed = true;
      }
    }
  } catch (err) {
    for (const b of booked) {
      if (b.consumed) await unconsume(b.memberProductId);
      else await release(b.memberProductId);
    }
    throw err;
  }
  const now = new Date();
  return booked.map((b) => ({
    _id: new Types.ObjectId(),
    memberId: b.memberId,
    memberProductId: b.memberProductId,
    status: (opts.past ? "COMPLETED" : "RESERVED") as ParticipantStatus,
    statusChangedAt: now,
    createdAt: now,
  }));
}

/**
 * 레슨 길이 = 참여자들이 쓸 수강권 중 가장 긴 길이.
 * 수강권을 정하지 않은 참여자는 예약 때 고를 수강권(pickTicket)으로 미리 본다.
 * 쓸 수강권이 없으면 기본 길이로 두고, 실제 예약 단계에서 "잔여 없음"으로 거절된다.
 */
async function lessonMinutesFor(
  academyId: Types.ObjectId,
  date: string,
  people: NewParticipant[],
  opts: { past: boolean; couponOnly: boolean },
): Promise<number> {
  const lengths = await Promise.all(people.map(async (p) => {
    const ticket = p.memberProductId
      ? await MemberProduct.findOne({ _id: p.memberProductId, academyId }, { lessonMinutes: 1 }).lean()
      : await pickTicket(academyId, p.memberId, date, opts);
    return ticket ? ticketMinutes(ticket) : config.lessonMinutes;
  }));
  return groupMinutes(lengths);
}

export async function createLessonAt(
  academyId: Types.ObjectId,
  createdBy: Types.ObjectId,
  input: { startAt: Date; coachId: Types.ObjectId; participants: NewParticipant[]; memo?: string },
  opts: CreateOptions = {},
) {
  const now = opts.now ?? new Date();
  const { startAt } = input;
  assertOnGrid(startAt);
  if (opts.memberBooking && startAt.getTime() <= now.getTime()) {
    throw new AppError("VALIDATION_ERROR", "지난 시간은 예약할 수 없습니다.");
  }

  const seen = new Set<string>();
  const people = input.participants.filter((p) => {
    const k = p.memberId.toString();
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
  await requireActiveCoach(academyId, input.coachId);
  await assertMembers(academyId, people.map((p) => p.memberId));

  // 길이를 알아야 끝 시각과 "지난 레슨인지"가 정해진다. 수강권을 미리 볼 때는 가장 짧은 길이로
  // 지난 레슨일 수 있는지 판단해, 지난 레슨에 쓸 수 있는 만료 수강권도 후보에 넣는다.
  const date = kstDate(startAt);
  const couponOnly = Boolean(opts.memberBooking);
  const maybePast = addMinutes(startAt, Math.min(...config.lessonLengths)).getTime() <= now.getTime();
  const minutes = await lessonMinutesFor(academyId, date, people, { past: maybePast, couponOnly });
  const endAt = addMinutes(startAt, minutes);
  const past = endAt.getTime() <= now.getTime();

  const lessonId = new Types.ObjectId();
  const slots = slotsOf(startAt, endAt);
  await occupySlots(academyId, lessonId, slots);

  let participants;
  try {
    participants = await bookParticipants(academyId, date, people, { past, couponOnly });
  } catch (err) {
    await CourtSlot.deleteMany({ lessonId });
    throw err;
  }
  try {
    const lesson = await Lesson.create({
      _id: lessonId,
      academyId,
      coachId: input.coachId,
      startAt,
      endAt,
      memo: input.memo ?? "",
      createdBy,
      participants,
    });
    return lesson.toObject();
  } catch (err) {
    for (const p of participants) {
      if (p.status === "COMPLETED") await unconsume(p.memberProductId);
      else await release(p.memberProductId);
    }
    await CourtSlot.deleteMany({ lessonId });
    throw err;
  }
}

export async function createLesson(
  ctx: AuthContext,
  input: z.infer<typeof lessonCreateSchema>,
  now = new Date(),
) {
  const participants = input.participants.map((p) => ({
    memberId: oid(p.memberId),
    memberProductId: p.memberProductId ? oid(p.memberProductId) : undefined,
  }));
  if (ctx.role === "MEMBER") {
    // §3: 회원은 본인 쿠폰형 수강권으로 본인 예약만 만든다.
    if (participants.length !== 1 || !participants[0].memberId.equals(ctx.memberId!)) {
      throw new AppError("FORBIDDEN", "본인 예약만 만들 수 있습니다.");
    }
  }
  const lesson = await createLessonAt(
    ctx.academyId,
    ctx.userId,
    {
      startAt: kstToUtc(input.date, input.time),
      coachId: oid(input.coachId),
      participants,
      memo: input.memo,
    },
    { memberBooking: ctx.role === "MEMBER", now },
  );
  // 회원이 직접 예약하면 업체에, 업체가 잡아 주면 그 회원들에게 알린다. 지난 레슨(기록용)은 알리지 않는다.
  if (lesson.startAt.getTime() > now.getTime()) {
    const when = slotText(lesson.startAt);
    if (ctx.role === "MEMBER") {
      await notifyAcademy(ctx.academyId, {
        kind: "changes", title: `${await memberName(ctx.memberId!)} 회원이 예약했어요`, body: when, url: "/calendar?view=day",
      });
    } else {
      for (const p of lesson.participants) {
        await notifyMember(p.memberId, { kind: "changes", title: "레슨이 잡혔어요", body: when, url: "/calendar" });
      }
    }
  }
  return lesson;
}

// ---------------------------------------------------------------------------
// 참여자 상태 변경
// ---------------------------------------------------------------------------

/** 상태를 조건부로 바꾼다. 다른 요청이 먼저 바꿨으면 false. 중복 차감을 막는 장치다. */
async function flipStatus(
  lessonId: Types.ObjectId,
  pid: Types.ObjectId,
  from: ParticipantStatus[],
  to: ParticipantStatus,
): Promise<boolean> {
  const res = await Lesson.updateOne(
    { _id: lessonId, participants: { $elemMatch: { _id: pid, status: { $in: from } } } },
    { $set: { "participants.$.status": to, "participants.$.statusChangedAt": new Date() } },
  );
  return res.modifiedCount === 1;
}

/** 차감 뒤 잔여가 얼마 남지 않으면 회원에게 알린다 (잔여 2회 이하). */
async function warnLowRemaining(memberId: Types.ObjectId, mpId: Types.ObjectId) {
  const mp = await MemberProduct.findById(mpId, { totalCount: 1, usedCount: 1, productName: 1 }).lean();
  if (!mp) return;
  const left = remainingCount(mp);
  if (left > config.lowRemainingThreshold) return;
  await notifyMember(memberId, {
    kind: "lowRemaining",
    title: left === 0 ? "수강권을 다 썼어요" : `수강권이 ${left}회 남았어요`,
    body: `${mp.productName} · 아카데미에 연장을 문의해 보세요`,
    url: "/my",
  });
  const academyId = (await Member.findById(memberId, { academyId: 1 }).lean())?.academyId;
  if (academyId) {
    await notifyAcademy(academyId, {
      kind: "lowRemaining", title: `${await memberName(memberId)} 회원 잔여 ${left}회`, body: mp.productName, url: `/members/${memberId}`,
    });
  }
}

/** 남은 참여자가 없으면 레슨을 취소하고 코트를 비운다. */
async function closeIfEmpty(lessonId: Types.ObjectId) {
  const res = await Lesson.updateOne(
    {
      _id: lessonId,
      status: "ACTIVE",
      participants: { $not: { $elemMatch: { status: { $in: ACTIVE_PARTICIPANT } } } },
    },
    { $set: { status: "CANCELED" } },
  );
  if (res.modifiedCount === 1) await CourtSlot.deleteMany({ lessonId });
}

async function cancelParticipant(lesson: Pick<LessonDoc, "_id">, pid: Types.ObjectId, mpId: Types.ObjectId) {
  if (await flipStatus(lesson._id, pid, ["RESERVED"], "CANCELED")) {
    await release(mpId);
  }
  await closeIfEmpty(lesson._id);
}

export async function updateParticipant(
  ctx: AuthContext,
  lessonId: Types.ObjectId,
  pid: Types.ObjectId,
  input: z.infer<typeof participantUpdateSchema>,
  opts: Quiet = {},
) {
  const lesson = await Lesson.findOne({ _id: lessonId, academyId: ctx.academyId }).lean();
  const p = lesson?.participants.find((x) => x._id.equals(pid));
  if (!lesson || !p) throw new AppError("NOT_FOUND");

  // 회원은 바로 취소하지 못하고 사유를 적어 취소 신청을 한다 (requestCancel). 업체가 승인하면 취소된다.
  if (ctx.role === "MEMBER") {
    throw new AppError("FORBIDDEN", "예약 취소는 사유를 적어 아카데미에 신청해 주세요.");
  }
  const current = p.status as ParticipantStatus;
  const date = kstDate(lesson.startAt);

  if (input.status === "CANCELED") {
    if (current === "CANCELED") return getLesson(ctx, lessonId);
    if (current !== "RESERVED") {
      throw new AppError("INVALID_STATE", "이미 차감된 예약은 취소할 수 없습니다. 수동 조정을 사용하세요.");
    }
    if (!(await flipStatus(lessonId, pid, ["RESERVED"], "CANCELED"))) {
      throw new AppError("INVALID_STATE", "상태가 이미 바뀌었습니다. 새로고침 후 다시 시도하세요.");
    }
    await release(p.memberProductId);
    await settlePendingRequest(lessonId, pid, "APPROVED");
    await closeIfEmpty(lessonId);
    if (!opts.silent && lesson.startAt.getTime() > Date.now()) {
      await notifyMember(p.memberId, { kind: "changes", title: "레슨이 취소됐어요", body: `${slotText(lesson.startAt)} · 횟수는 돌아왔어요`, url: "/calendar" });
    }
    return getLesson(ctx, lessonId);
  }

  // COMPLETED 또는 NO_SHOW
  if (current === "CANCELED") throw new AppError("INVALID_STATE", "취소된 예약입니다.");
  if (current === input.status) return getLesson(ctx, lessonId);
  if (current === "RESERVED") {
    if (!(await flipStatus(lessonId, pid, ["RESERVED"], input.status))) {
      throw new AppError("INVALID_STATE", "상태가 이미 바뀌었습니다. 새로고침 후 다시 시도하세요.");
    }
    try {
      await consume(p.memberProductId, date);
    } catch (err) {
      await flipStatus(lessonId, pid, [input.status], "RESERVED");
      throw err;
    }
    await warnLowRemaining(p.memberId, p.memberProductId);
  } else {
    // 완료 ↔ 노쇼: 둘 다 1회 차감이므로 횟수 변화 없음
    await flipStatus(lessonId, pid, ["COMPLETED", "NO_SHOW"], input.status);
  }
  return getLesson(ctx, lessonId);
}

// ---------------------------------------------------------------------------
// 회원의 취소 신청 → 업체의 승인·거절
// ---------------------------------------------------------------------------

/** 기다리는 취소 신청이 있으면 승인·거절로 닫는다. 업체가 직접 취소했을 때도 신청을 승인(취소)으로 닫는다. */
async function settlePendingRequest(
  lessonId: Types.ObjectId,
  pid: Types.ObjectId,
  status: "APPROVED" | "REJECTED",
  moved?: Types.ObjectId,
) {
  await Lesson.updateOne(
    { _id: lessonId, participants: { $elemMatch: { _id: pid, "cancelRequest.status": "PENDING" } } },
    {
      $set: {
        "participants.$.cancelRequest.status": status,
        "participants.$.cancelRequest.outcome": status === "REJECTED" ? null : moved ? "MOVED" : "CANCELED",
        "participants.$.cancelRequest.movedToLessonId": moved ?? null,
        "participants.$.cancelRequest.decidedAt": new Date(),
      },
    },
  );
}

/**
 * 회원: 본인 예약에 취소 신청. 정기형·쿠폰형 모두 된다. 바로 취소되지 않고, 업체가 사유를 보고 승인해야 취소된다.
 * 예정(RESERVED)이고 아직 시작하지 않은 레슨만, 기다리는 신청이 없을 때만 신청할 수 있다.
 */
export async function requestCancel(
  ctx: AuthContext,
  lessonId: Types.ObjectId,
  pid: Types.ObjectId,
  input: z.infer<typeof cancelRequestSchema>,
  now = new Date(),
) {
  if (ctx.role !== "MEMBER") throw new AppError("FORBIDDEN", "취소 신청은 회원 계정에서 합니다.");
  const lesson = await Lesson.findOne({ _id: lessonId, academyId: ctx.academyId }).lean();
  const p = lesson?.participants.find((x) => x._id.equals(pid));
  if (!lesson || !p || !p.memberId.equals(ctx.memberId!)) throw new AppError("NOT_FOUND");
  if (lesson.status !== "ACTIVE" || p.status !== "RESERVED") throw new AppError("INVALID_STATE", "취소 신청할 수 있는 예약이 아닙니다.");
  if (lesson.startAt.getTime() <= now.getTime()) {
    throw new AppError("FORBIDDEN", "이미 시작한 레슨은 취소 신청할 수 없습니다. 아카데미에 직접 문의해 주세요.");
  }
  let desiredStartAt: Date | null = null;
  if (input.desiredDate && input.desiredTime) {
    desiredStartAt = kstToUtc(input.desiredDate, input.desiredTime);
    assertOnGrid(desiredStartAt);
    if (desiredStartAt.getTime() <= now.getTime()) throw new AppError("VALIDATION_ERROR", "바꿀 시각은 지금 이후여야 합니다.");
    if (desiredStartAt.getTime() === lesson.startAt.getTime()) throw new AppError("VALIDATION_ERROR", "지금 예약과 같은 시각입니다.");
  }
  const res = await Lesson.updateOne(
    {
      _id: lessonId,
      participants: { $elemMatch: { _id: pid, status: "RESERVED", "cancelRequest.status": { $ne: "PENDING" } } },
    },
    {
      $set: {
        "participants.$.cancelRequest": {
          reason: input.reason, requestedAt: now, desiredStartAt, status: "PENDING", outcome: null, movedToLessonId: null, decidedAt: null,
        },
      },
    },
  );
  if (res.modifiedCount !== 1) throw new AppError("INVALID_STATE", "이미 취소 신청을 했습니다. 아카데미의 확인을 기다려 주세요.");
  await notifyAcademy(ctx.academyId, {
    kind: "changes",
    title: `${await memberName(p.memberId)} 회원 ${desiredStartAt ? "변경" : "취소"} 신청`,
    body: `${slotText(lesson.startAt)}${desiredStartAt ? ` → ${slotText(desiredStartAt)}` : ""} · ${input.reason}`.slice(0, 180),
    url: "/dashboard",
  });
  return getLesson(ctx, lessonId);
}

/**
 * 업체: 취소 신청 처리.
 * - MOVE: 회원이 고른 시각으로 옮긴다. 혼자인 레슨은 레슨을 통째로 옮기고, 단체 레슨이면 그 회원만 빼서 새 레슨을 잡는다.
 *   그 시각에 코트가 이미 찼으면 실패하고 신청은 그대로 남는다 (그때는 "취소만" 하고 회원과 다시 날짜를 잡는다).
 * - APPROVE: 취소만 한다 (횟수 되돌림).
 * - REJECT: 거절, 예약 유지.
 */
export async function decideCancel(
  ctx: AuthContext,
  lessonId: Types.ObjectId,
  pid: Types.ObjectId,
  input: z.infer<typeof cancelDecisionSchema>,
  now = new Date(),
) {
  if (ctx.role !== "ACADEMY") throw new AppError("FORBIDDEN");
  const lesson = await Lesson.findOne({ _id: lessonId, academyId: ctx.academyId }).lean();
  const p = lesson?.participants.find((x) => x._id.equals(pid));
  if (!lesson || !p) throw new AppError("NOT_FOUND");
  if (p.cancelRequest?.status !== "PENDING") throw new AppError("INVALID_STATE", "기다리는 취소 신청이 없습니다.");

  if (input.decision === "MOVE" && p.status === "RESERVED") {
    const to = p.cancelRequest.desiredStartAt;
    if (!to) throw new AppError("VALIDATION_ERROR", "회원이 고른 변경 날짜가 없습니다. 취소만 하거나 거절하세요.");
    if (to.getTime() <= now.getTime()) {
      throw new AppError("VALIDATION_ERROR", "회원이 고른 시각이 이미 지났습니다. 취소만 하고 회원과 다시 날짜를 잡아 주세요.");
    }
    const movedTo = await moveParticipant(ctx, lesson, p, to, now);
    await settlePendingRequest(lessonId, pid, "APPROVED", movedTo);
    await notifyMember(p.memberId, { kind: "changes", title: "변경 신청이 승인됐어요", body: `${slotText(lesson.startAt)} → ${slotText(to)}`, url: "/calendar" });
    return getLesson(ctx, movedTo);
  }
  if (input.decision === "REJECT" || p.status !== "RESERVED") {
    // 이미 완료·노쇼·취소로 처리된 예약이면 신청은 거절로 닫는다.
    await settlePendingRequest(lessonId, pid, input.decision === "APPROVE" && p.status === "CANCELED" ? "APPROVED" : "REJECTED");
    if (input.decision === "REJECT") {
      await notifyMember(p.memberId, { kind: "changes", title: "취소 신청이 거절됐어요", body: `${slotText(lesson.startAt)} 예약은 그대로예요`, url: "/calendar" });
    }
    return getLesson(ctx, lessonId);
  }
  const out = await updateParticipant(ctx, lessonId, pid, { status: "CANCELED" }, { silent: true });
  await notifyMember(p.memberId, {
    kind: "changes", title: "취소 신청이 승인됐어요", body: `${slotText(lesson.startAt)} · 횟수는 돌아왔어요. 새 날짜는 아카데미와 잡아 주세요`, url: "/calendar",
  });
  return out;
}

/** 한 회원의 예약을 다른 시각으로 옮기고, 옮겨 간 레슨 id를 돌려준다. */
async function moveParticipant(
  ctx: AuthContext,
  lesson: LessonDoc,
  p: LessonDoc["participants"][number],
  to: Date,
  now: Date,
): Promise<Types.ObjectId> {
  const live = lesson.participants.filter((x) => x.status !== "CANCELED");
  if (live.length === 1) {
    // 혼자인 레슨: 레슨 자체를 옮긴다 (예약·길이 그대로, 코트 겹침은 updateLesson이 막는다).
    await updateLesson(ctx, lesson._id, { date: kstDate(to), time: kstTime(to) }, now, { silent: true });
    return lesson._id;
  }
  // 단체 레슨: 이 회원만 빼고 같은 선생님·같은 수강권으로 새 레슨을 잡는다. 실패하면 원래대로 되돌린다.
  if (!(await flipStatus(lesson._id, p._id, ["RESERVED"], "CANCELED"))) {
    throw new AppError("INVALID_STATE", "상태가 이미 바뀌었습니다. 새로고침 후 다시 시도하세요.");
  }
  await release(p.memberProductId);
  try {
    const created = await createLessonAt(ctx.academyId, ctx.userId, {
      startAt: to,
      coachId: lesson.coachId,
      participants: [{ memberId: p.memberId, memberProductId: p.memberProductId }],
      memo: lesson.memo,
    }, { now });
    return created._id;
  } catch (err) {
    await flipStatus(lesson._id, p._id, ["CANCELED"], "RESERVED");
    await reserve(ctx.academyId, p.memberProductId, p.memberId, kstDate(lesson.startAt));
    throw err;
  }
}

/** 업체: 기다리는 취소 신청 목록 (레슨 시각 순). 이미 처리된 예약의 신청은 뺀다. */
export async function listCancelRequests(ctx: AuthContext) {
  const lessons = (await Lesson.find({
    academyId: ctx.academyId,
    status: "ACTIVE",
    participants: { $elemMatch: { status: "RESERVED", "cancelRequest.status": "PENDING" } },
  })
    .sort({ startAt: 1 })
    .populate("coachId", "name")
    .lean()) as unknown as LeanLesson[];
  const decorated = await decorate(lessons);
  return decorated.flatMap((l) =>
    l.participants
      .filter((p) => p.status === "RESERVED" && p.cancelRequest?.status === "PENDING")
      .map((p) => ({
        lessonId: l._id,
        participantId: p._id,
        startAt: l.startAt,
        endAt: l.endAt,
        coachName: l.coach.name,
        memberId: p.memberId,
        memberName: p.memberName,
        productName: p.productName,
        productType: p.productType,
        reason: p.cancelRequest!.reason,
        requestedAt: p.cancelRequest!.requestedAt,
        desiredStartAt: p.cancelRequest!.desiredStartAt,
      })),
  );
}

// ---------------------------------------------------------------------------
// 레슨 수정·취소
// ---------------------------------------------------------------------------

export async function updateLesson(
  ctx: AuthContext,
  lessonId: Types.ObjectId,
  input: z.infer<typeof lessonUpdateSchema>,
  now = new Date(),
  opts: Quiet = {},
) {
  const lesson = await Lesson.findOne({ _id: lessonId, academyId: ctx.academyId });
  if (!lesson) throw new AppError("NOT_FOUND");
  if (lesson.status === "CANCELED") throw new AppError("INVALID_STATE", "취소된 레슨입니다.");
  const live = lesson.participants.filter((p) => p.status !== "CANCELED");

  if (input.status === "CANCELED") {
    if (live.some((p) => p.status !== "RESERVED")) {
      throw new AppError("INVALID_STATE", "차감된 참여자가 있는 레슨은 취소할 수 없습니다.");
    }
    for (const p of live) await cancelParticipant(lesson, p._id, p.memberProductId);
    await Lesson.updateOne({ _id: lessonId }, { $set: { status: "CANCELED" } });
    await CourtSlot.deleteMany({ lessonId });
    if (!opts.silent && lesson.startAt.getTime() > now.getTime()) {
      for (const p of live) {
        await notifyMember(p.memberId, { kind: "changes", title: "레슨이 취소됐어요", body: `${slotText(lesson.startAt)} · 횟수는 돌아왔어요`, url: "/calendar" });
      }
    }
    return getLesson(ctx, lessonId);
  }

  if (input.coachId) {
    await requireActiveCoach(ctx.academyId, oid(input.coachId));
    lesson.coachId = oid(input.coachId);
  }
  if (input.memo !== undefined) lesson.memo = input.memo;

  // 시간 이동·회원 추가 중 하나라도 실패하면 새로 잡은 슬롯과 예약을 되돌린다.
  // 이전 슬롯은 저장이 끝난 뒤에만 지운다. 그래야 실패해도 원래 시간의 코트가 비지 않는다.
  const insertedSlots: Date[] = [];
  let staleSlots: Date[] = [];
  /** 시간을 옮겼으면 원래 시작 시각 (알림용) */
  let movedFrom: Date | null = null;
  let added: Awaited<ReturnType<typeof bookParticipants>> = [];
  try {
  if (input.date || input.time) {
    const startAt = kstToUtc(input.date ?? kstDate(lesson.startAt), input.time ?? kstTime(lesson.startAt));
    if (startAt.getTime() !== lesson.startAt.getTime()) {
      if (live.some((p) => p.status !== "RESERVED")) {
        throw new AppError("INVALID_STATE", "차감된 참여자가 있는 레슨은 시간을 옮길 수 없습니다.");
      }
      assertOnGrid(startAt);
      // 옮겨도 레슨 길이는 그대로다 (수강권마다 길이가 다를 수 있다).
      const endAt = addMinutes(startAt, (lesson.endAt.getTime() - lesson.startAt.getTime()) / 60_000);
      if (endAt.getTime() <= now.getTime()) {
        throw new AppError("VALIDATION_ERROR", "예약된 레슨을 지난 시간으로 옮길 수 없습니다.");
      }
      const newDate = kstDate(startAt);
      for (const p of live) await assertUsableOn(p.memberProductId, newDate);
      const oldKeys = new Set(slotsOf(lesson.startAt, lesson.endAt).map((d) => d.getTime()));
      const next = slotsOf(startAt, endAt);
      const nextKeys = new Set(next.map((d) => d.getTime()));
      const fresh = next.filter((d) => !oldKeys.has(d.getTime()));
      await occupySlots(ctx.academyId, lessonId, fresh);
      insertedSlots.push(...fresh);
      staleSlots = [...oldKeys].filter((k) => !nextKeys.has(k)).map((k) => new Date(k));
      movedFrom = lesson.startAt;
      lesson.startAt = startAt;
      lesson.endAt = endAt;
    }
  }

  if (input.addParticipants?.length) {
    const existing = new Set(live.map((p) => p.memberId.toString()));
    const people = input.addParticipants
      .filter((p) => !existing.has(p.memberId))
      .map((p) => ({
        memberId: oid(p.memberId),
        memberProductId: p.memberProductId ? oid(p.memberProductId) : undefined,
      }));
    await assertMembers(ctx.academyId, people.map((p) => p.memberId));
    added = await bookParticipants(ctx.academyId, kstDate(lesson.startAt), people, {
      past: lesson.endAt.getTime() <= now.getTime(),
      couponOnly: false,
    });
    lesson.participants.push(...added);
  }

  await lesson.save();
  } catch (err) {
    for (const p of added) {
      if (p.status === "COMPLETED") await unconsume(p.memberProductId);
      else await release(p.memberProductId);
    }
    if (insertedSlots.length) await CourtSlot.deleteMany({ lessonId, slotStart: { $in: insertedSlots } });
    throw err;
  }
  if (staleSlots.length) await CourtSlot.deleteMany({ lessonId, slotStart: { $in: staleSlots } });
  if (!opts.silent && movedFrom) {
    for (const p of live) {
      await notifyMember(p.memberId, {
        kind: "changes", title: "레슨 시간이 바뀌었어요", body: `${slotText(movedFrom)} → ${slotText(lesson.startAt)}`, url: "/calendar",
      });
    }
  }
  for (const p of added) {
    if (!opts.silent && lesson.startAt.getTime() > now.getTime()) {
      await notifyMember(p.memberId, { kind: "changes", title: "레슨이 잡혔어요", body: slotText(lesson.startAt), url: "/calendar" });
    }
  }
  return getLesson(ctx, lessonId);
}

/** 양도·환불·휴회·회원 삭제 시 예정 레슨을 자동 취소한다 (BR-12, §12-Q4). */
export async function cancelReservations(
  academyId: Types.ObjectId,
  filter: {
    memberId?: Types.ObjectId;
    memberProductId?: Types.ObjectId;
    fromDate?: string;
    toDate?: string;
    /** 이 시각 이후에 시작하는 레슨만 (예정 레슨) */
    fromAt?: Date;
  },
): Promise<number> {
  const match: Record<string, unknown> = { status: "RESERVED" };
  if (filter.memberId) match.memberId = filter.memberId;
  if (filter.memberProductId) match.memberProductId = filter.memberProductId;
  const q: Record<string, unknown> = { academyId, participants: { $elemMatch: match } };
  if (filter.fromDate || filter.toDate) {
    q.startAt = {
      ...(filter.fromDate ? { $gte: kstToUtc(filter.fromDate) } : {}),
      ...(filter.toDate ? { $lt: kstToUtc(addDays(filter.toDate, 1)) } : {}),
    };
  }
  if (filter.fromAt) {
    const cur = (q.startAt as Record<string, Date> | undefined) ?? {};
    const gte = cur.$gte && cur.$gte > filter.fromAt ? cur.$gte : filter.fromAt;
    q.startAt = { ...cur, $gte: gte };
  }
  const lessons = await Lesson.find(q).lean();
  let count = 0;
  for (const l of lessons) {
    for (const p of l.participants) {
      const hit =
        p.status === "RESERVED" &&
        (!filter.memberId || p.memberId.equals(filter.memberId)) &&
        (!filter.memberProductId || p.memberProductId.equals(filter.memberProductId));
      if (hit) {
        await cancelParticipant(l, p._id, p.memberProductId);
        count++;
      }
    }
  }
  return count;
}

/** 회원 삭제: 예정 레슨만 취소한다. 지난 레슨의 미처리 예약은 업체가 완료·노쇼로 정리할 수 있게 남긴다. */
export const cancelReservationsForMember = (academyId: Types.ObjectId, memberId: Types.ObjectId) =>
  cancelReservations(academyId, { memberId, fromAt: new Date() });

// ---------------------------------------------------------------------------
// 조회
// ---------------------------------------------------------------------------

type LeanLesson = LessonDoc & { coachId: { _id: Types.ObjectId; name: string } | Types.ObjectId };

async function decorate(lessons: LeanLesson[]) {
  const memberIds = [...new Set(lessons.flatMap((l) => l.participants.map((p) => p.memberId.toString())))];
  const mpIds = [...new Set(lessons.flatMap((l) => l.participants.map((p) => p.memberProductId.toString())))];
  const [members, products] = await Promise.all([
    Member.find({ _id: { $in: memberIds } }, { name: 1, status: 1 }).lean(),
    MemberProduct.find({ _id: { $in: mpIds } }, { productName: 1, type: 1, pauses: 1 }).lean(),
  ]);
  const mById = new Map(members.map((m) => [m._id.toString(), m]));
  const pById = new Map(products.map((p) => [p._id.toString(), p]));
  return lessons.map((l) => {
    const date = kstDate(l.startAt);
    const coach = l.coachId as { _id: Types.ObjectId; name: string };
    const participants = l.participants.map((p) => {
      const mp = pById.get(p.memberProductId.toString());
      return {
        _id: p._id,
        memberId: p.memberId,
        memberName: mById.get(p.memberId.toString())?.name ?? "(알 수 없음)",
        memberProductId: p.memberProductId,
        productName: mp?.productName ?? "",
        productType: mp?.type ?? null,
        status: p.status,
        pausedOnDate: mp ? isPausedOn(mp, date) : false,
        cancelRequest: p.cancelRequest
          ? {
            reason: p.cancelRequest.reason, requestedAt: p.cancelRequest.requestedAt, desiredStartAt: p.cancelRequest.desiredStartAt ?? null,
            status: p.cancelRequest.status, outcome: p.cancelRequest.outcome ?? null, decidedAt: p.cancelRequest.decidedAt,
          }
          : null,
      };
    });
    return {
      _id: l._id,
      startAt: l.startAt,
      endAt: l.endAt,
      status: l.status,
      memo: l.memo,
      coach: { _id: coach?._id, name: coach?.name ?? "" },
      participants,
      hasPausedMember: participants.some((p) => p.status !== "CANCELED" && p.pausedOnDate),
    };
  });
}

export type CalendarLesson = Awaited<ReturnType<typeof decorate>>[number];

export async function getLesson(ctx: AuthContext, lessonId: Types.ObjectId) {
  const lesson = await Lesson.findOne({ _id: lessonId, academyId: ctx.academyId })
    .populate("coachId", "name")
    .lean();
  if (!lesson) throw new AppError("NOT_FOUND");
  const [out] = await decorate([lesson as unknown as LeanLesson]);
  if (ctx.role === "MEMBER") {
    const mine = out.participants.filter((p) => p.memberId.equals(ctx.memberId!));
    if (mine.length === 0) throw new AppError("NOT_FOUND");
    return { ...out, participants: mine, groupSize: countLive(out.participants) };
  }
  return out;
}

const countLive = (ps: { status: string }[]) => ps.filter((p) => p.status !== "CANCELED").length;

/**
 * 업체 계정: 전체 레슨. 회원 계정: 본인 레슨은 상세, 나머지는 시간 점유만 (§4.10).
 */
export async function listLessons(ctx: AuthContext, range: z.infer<typeof lessonRangeSchema>) {
  const from = kstToUtc(range.from);
  const to = kstToUtc(addDays(range.to, 1));
  if (to.getTime() - from.getTime() > 62 * 86_400_000) {
    throw new AppError("VALIDATION_ERROR", "조회 기간은 62일 이내여야 합니다.");
  }
  const q: Record<string, unknown> = { academyId: ctx.academyId, startAt: { $gte: from, $lt: to } };
  if (range.includeCanceled !== "1" || ctx.role === "MEMBER") q.status = "ACTIVE";
  const lessons = (await Lesson.find(q).sort({ startAt: 1 }).populate("coachId", "name").lean()) as unknown as LeanLesson[];

  if (ctx.role === "ACADEMY") return decorate(lessons);

  const mine = lessons.filter((l) => l.participants.some((p) => p.memberId.equals(ctx.memberId!)));
  const mineIds = new Set(mine.map((l) => l._id.toString()));
  const detailed = await decorate(mine);
  return [
    ...detailed.map((l) => ({
      ...l,
      mine: true,
      groupSize: countLive(l.participants),
      participants: l.participants.filter((p) => p.memberId.equals(ctx.memberId!)),
    })),
    ...lessons
      .filter((l) => !mineIds.has(l._id.toString()))
      .map((l) => ({ _id: l._id, startAt: l.startAt, endAt: l.endAt, mine: false, busy: true })),
  ].sort((a, b) => a.startAt.getTime() - b.startAt.getTime());
}

// ---------------------------------------------------------------------------
// 지난 레슨 한 번에 처리
// ---------------------------------------------------------------------------

/** 끝났는데 아직 완료·노쇼를 누르지 않은 예약 (오래된 순). 업체 대시보드에 보여 준다. */
export async function listUnprocessed(ctx: AuthContext, now = new Date(), limit = 5) {
  const lessons = await Lesson.find({
    academyId: ctx.academyId, status: "ACTIVE", endAt: { $lte: now }, "participants.status": "RESERVED",
  }).sort({ startAt: 1 }).lean();
  const rows = lessons.flatMap((l) => l.participants.filter((p) => p.status === "RESERVED").map((p) => ({ l, p })));
  const names = new Map((await Member.find({ _id: { $in: rows.slice(0, limit).map((r) => r.p.memberId) } }, { name: 1 }).lean())
    .map((m) => [m._id.toString(), m.name]));
  return {
    count: rows.length,
    items: rows.slice(0, limit).map(({ l, p }) => ({
      lessonId: l._id, participantId: p._id, startAt: l.startAt, memberName: names.get(p.memberId.toString()) ?? "회원",
    })),
  };
}

/**
 * 지난 레슨의 남은 예약을 모두 완료로 처리한다 (1회씩 차감). 노쇼인 회원은 먼저 노쇼로 바꿔 두고 부른다.
 * 휴회 기간이라 차감할 수 없는 것 등은 건너뛰고 이유를 돌려준다.
 */
export async function completePast(ctx: AuthContext, now = new Date()) {
  const lessons = await Lesson.find({
    academyId: ctx.academyId, status: "ACTIVE", endAt: { $lte: now }, "participants.status": "RESERVED",
  }).sort({ startAt: 1 }).lean();
  let completed = 0;
  const skipped: { memberName: string; when: string; reason: string }[] = [];
  for (const l of lessons) {
    for (const p of l.participants) {
      if (p.status !== "RESERVED") continue;
      try {
        await updateParticipant(ctx, l._id, p._id, { status: "COMPLETED" });
        completed++;
      } catch (err) {
        skipped.push({ memberName: await memberName(p.memberId), when: slotText(l.startAt), reason: err instanceof Error ? err.message : "처리하지 못했습니다." });
      }
    }
  }
  return { completed, skipped };
}
