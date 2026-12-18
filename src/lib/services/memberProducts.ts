/**
 * 수강권 횟수 처리의 기본 연산.
 *
 * standalone MongoDB에서도 정합성을 지키기 위해(§5.2, §9 정합성) 트랜잭션 대신
 * "조건을 건 단일 문서 원자적 업데이트"를 쓴다. 조건이 맞지 않으면 아무것도 바뀌지 않으므로
 * 동시에 두 요청이 마지막 1회를 예약하려 해도 하나만 성공한다.
 */
import type { Types } from "mongoose";
import { AppError } from "../errors";
import { MemberProduct, type MemberProductDoc } from "../models";
import { todayKst } from "../time";

type Counts = Pick<MemberProductDoc, "totalCount" | "usedCount" | "reservedCount">;
type Paused = Pick<MemberProductDoc, "pauses">;

/** 잔여 = 총 횟수 − 사용 횟수. 예약만 하고 아직 차감되지 않은 횟수는 잔여에 포함된다. (화면 표시용) */
export function remainingCount(p: Pick<Counts, "totalCount" | "usedCount">): number {
  return p.totalCount - p.usedCount;
}

/** 예약 가능 = 잔여 − 예약 중 횟수. 새 예약을 받을 수 있는지는 이 값으로 판단한다 (BR-5, §12-Q3). */
export function availableCount(p: Counts): number {
  return p.totalCount - p.usedCount - (p.reservedCount ?? 0);
}

export function isPausedOn(p: Paused, date: string): boolean {
  return (p.pauses ?? []).some((x) => x.startDate <= date && date <= x.endDate);
}

const notPausedOn = (date: string) => ({
  pauses: { $not: { $elemMatch: { startDate: { $lte: date }, endDate: { $gte: date } } } },
});

const withinPeriod = (date: string) => ({
  startsOn: { $lte: date },
  $or: [{ endsOn: null }, { endsOn: { $gte: date } }],
});

/** 정기형 기간이 끝난 수강권을 EXPIRED로 바꾼다. 남은 횟수는 소멸한다 (§12-Q6). */
export async function refreshExpired(academyId: Types.ObjectId, today = todayKst()) {
  await MemberProduct.updateMany(
    { academyId, status: { $in: ["ACTIVE", "EXHAUSTED"] }, endsOn: { $ne: null, $lt: today } },
    { $set: { status: "EXPIRED", statusChangedAt: new Date() } },
  );
}

/** 왜 실패했는지 알려 주기 위해 조건부 업데이트가 실패한 뒤에만 다시 읽는다. */
async function explainFailure(mpId: Types.ObjectId, date: string, past = false): Promise<never> {
  const mp = await MemberProduct.findById(mpId).lean();
  if (!mp) throw new AppError("NOT_FOUND", "수강권을 찾을 수 없습니다.");
  if (isPausedOn(mp, date)) throw new AppError("PRODUCT_PAUSED");
  if (mp.status === "EXHAUSTED") throw new AppError("NO_AVAILABLE_COUNT");
  if (mp.status !== "ACTIVE" && !(past && mp.status === "EXPIRED")) {
    throw new AppError("PRODUCT_NOT_ACTIVE");
  }
  if (mp.startsOn > date || (mp.endsOn && mp.endsOn < date)) {
    throw new AppError("PRODUCT_NOT_ACTIVE", "수강권 사용 기간이 아닙니다.");
  }
  throw new AppError("NO_AVAILABLE_COUNT");
}

/**
 * BR-5, BR-9: 예약 중 횟수 +1. 잔여가 1 이상이고 휴회 기간이 아니어야 한다.
 * past=true(과거 레슨 입력, BR-13)면 그 사이 기간이 끝나 EXPIRED가 된 수강권도 쓸 수 있다.
 * 레슨 날짜가 사용 기간 안인지는 어느 경우든 확인한다.
 */
export async function reserve(
  academyId: Types.ObjectId,
  mpId: Types.ObjectId,
  memberId: Types.ObjectId,
  date: string,
  opts: { past?: boolean } = {},
): Promise<void> {
  const ok = await MemberProduct.findOneAndUpdate(
    {
      _id: mpId,
      academyId,
      memberId,
      status: opts.past ? { $in: ["ACTIVE", "EXPIRED"] } : "ACTIVE",
      ...withinPeriod(date),
      ...notPausedOn(date),
      $expr: { $gte: [{ $subtract: ["$totalCount", { $add: ["$usedCount", "$reservedCount"] }] }, 1] },
    },
    { $inc: { reservedCount: 1 } },
    { projection: { _id: 1 } },
  );
  if (!ok) {
    const owned = await MemberProduct.exists({ _id: mpId, academyId, memberId });
    if (!owned) throw new AppError("NOT_FOUND", "해당 회원의 수강권이 아닙니다.");
    await explainFailure(mpId, date, opts.past);
  }
}

/** 횟수를 바꾸지 않고 해당 날짜에 쓸 수 있는 수강권인지만 확인한다 (레슨 시간 변경용). */
export async function assertUsableOn(mpId: Types.ObjectId, date: string): Promise<void> {
  const mp = await MemberProduct.findOne({
    _id: mpId,
    status: "ACTIVE",
    ...withinPeriod(date),
    ...notPausedOn(date),
  }).lean();
  if (!mp) await explainFailure(mpId, date);
}

/** 차감을 되돌린다 (레슨 생성 실패 시 보상 처리용). */
export async function unconsume(mpId: Types.ObjectId): Promise<void> {
  await MemberProduct.updateOne({ _id: mpId, usedCount: { $gte: 1 } }, { $inc: { usedCount: -1 } });
  await syncExhausted(mpId);
}

/** 예약 취소: 예약 중 횟수 −1 (차감 없음) */
export async function release(mpId: Types.ObjectId): Promise<void> {
  await MemberProduct.updateOne(
    { _id: mpId, reservedCount: { $gte: 1 } },
    { $inc: { reservedCount: -1 } },
  );
}

/**
 * BR-4: 완료·노쇼 처리 시 예약 중 1회를 사용 1회로 옮긴다.
 * BR-9: 휴회 기간에는 차감할 수 없다.
 */
export async function consume(mpId: Types.ObjectId, date: string): Promise<void> {
  const ok = await MemberProduct.findOneAndUpdate(
    {
      _id: mpId,
      // 이미 잡혀 있던 예약의 차감이므로 상태는 묻지 않는다. 양도·환불 뒤에도
      // 그 전에 지난 레슨(미처리 예약)은 업체가 완료·노쇼로 정리할 수 있어야 한다.
      reservedCount: { $gte: 1 },
      ...notPausedOn(date),
      $expr: { $lt: ["$usedCount", "$totalCount"] },
    },
    { $inc: { reservedCount: -1, usedCount: 1 } },
    { projection: { _id: 1 } },
  );
  if (!ok) await explainFailure(mpId, date, true);
  await syncExhausted(mpId);
}

/** 잔여 0이면 EXHAUSTED, 다시 생기면 ACTIVE (§4.6) */
export async function syncExhausted(mpId: Types.ObjectId): Promise<void> {
  const now = new Date();
  await MemberProduct.updateOne(
    { _id: mpId, status: "ACTIVE", $expr: { $gte: ["$usedCount", "$totalCount"] } },
    { $set: { status: "EXHAUSTED", statusChangedAt: now } },
  );
  await MemberProduct.updateOne(
    {
      _id: mpId,
      status: "EXHAUSTED",
      $expr: { $lt: ["$usedCount", "$totalCount"] },
      $or: [{ endsOn: null }, { endsOn: { $gte: todayKst(now) } }],
    },
    { $set: { status: "ACTIVE", statusChangedAt: now } },
  );
}

/**
 * BR-8: 수강권을 지정하지 않으면 결제일이 빠른 것부터 예약을 시도한다.
 * 앞 수강권이 동시에 다른 요청으로 소진되면 다음 수강권으로 넘어간다.
 * 회원이 직접 예약할 때는 쿠폰형만 쓸 수 있다 (§3).
 */
type PickOptions = { couponOnly?: boolean; past?: boolean };

/** 수강권을 정하지 않은 예약에 쓸 후보. BR-8: 결제일이 빠른 것부터. */
function ticketCandidates(academyId: Types.ObjectId, memberId: Types.ObjectId, date: string, opts: PickOptions) {
  return MemberProduct.find({
    academyId,
    memberId,
    status: opts.past ? { $in: ["ACTIVE", "EXPIRED"] } : "ACTIVE",
    ...(opts.couponOnly ? { type: "COUPON" } : {}),
    ...withinPeriod(date),
  })
    .sort({ paidAt: 1, createdAt: 1 })
    .lean();
}

/**
 * reserveAny가 고를 수강권을 예약하지 않고 미리 본다 (레슨 길이를 먼저 정하려고).
 * 그 사이 다른 예약이 끼어들면 실제로는 다음 수강권이 쓰일 수 있다.
 */
export async function pickTicket(
  academyId: Types.ObjectId,
  memberId: Types.ObjectId,
  date: string,
  opts: PickOptions = {},
): Promise<MemberProductDoc | null> {
  const candidates = await ticketCandidates(academyId, memberId, date, opts);
  return candidates.find((c) => availableCount(c) >= 1 && !isPausedOn(c, date)) ?? null;
}

export async function reserveAny(
  academyId: Types.ObjectId,
  memberId: Types.ObjectId,
  date: string,
  opts: PickOptions = {},
): Promise<Types.ObjectId> {
  const candidates = await ticketCandidates(academyId, memberId, date, opts);
  let paused = false;
  for (const c of candidates) {
    if (availableCount(c) < 1) continue;
    if (isPausedOn(c, date)) {
      paused = true;
      continue;
    }
    try {
      await reserve(academyId, c._id, memberId, date, { past: opts.past });
      return c._id;
    } catch (err) {
      if (!(err instanceof AppError) || !["NO_AVAILABLE_COUNT", "PRODUCT_NOT_ACTIVE", "PRODUCT_PAUSED"].includes(err.code)) {
        throw err;
      }
    }
  }
  throw new AppError(paused ? "PRODUCT_PAUSED" : "NO_AVAILABLE_COUNT");
}
