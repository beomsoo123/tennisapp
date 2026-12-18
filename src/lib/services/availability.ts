/**
 * 레슨 가능 시간 조회.
 *
 * "가능"의 기준은 레슨 예약과 똑같다: 코트 점유 슬롯(court_slots, BR-6)이 비어 있으면 잡을 수 있다.
 * 그래서 여기서 가능하다고 보여 준 시각은 예약할 때도 코트 겹침으로 거절되지 않는다
 * (그 사이 다른 사람이 먼저 잡은 경우만 빼고).
 *
 * 구성
 * - freeStartTimes: 하루 안에서 비어 있는 시작 시각을 찾는 순수 함수. DB 없이 테스트한다.
 * - occupiedSlots:  기간 안의 코트 점유 슬롯을 읽는다.
 * - listAvailability: 둘을 합쳐 날짜별 가능 시각과 그날의 종일 일정을 돌려준다.
 */
import type { Types } from "mongoose";
import { z } from "zod";
import type { AuthContext } from "../auth";
import { config } from "../config";
import { CourtSlot } from "../models";
import { addDays, addMinutes, isValidDate, kstToUtc, kstWeekday, todayKst } from "../time";
import { listEvents } from "./events";
import { lessonLengthSchema } from "./lessonLength";

/** 한 번에 찾을 수 있는 최대 일수. 너무 길면 응답이 커진다. */
const MAX_DAYS = 31;

export const availabilityQuerySchema = z.object({
  from: z.string().refine(isValidDate, "날짜 형식이 올바르지 않습니다 (YYYY-MM-DD).").optional(),
  days: z.coerce.number().int().min(1).max(MAX_DAYS).default(14),
  /** 찾을 레슨 길이(분). 생략하면 기본 길이 */
  minutes: z.coerce.number().pipe(lessonLengthSchema).optional(),
});

export interface DayAvailability {
  date: string;
  /** 0=일 ~ 6=토 */
  weekday: number;
  /** 레슨을 시작할 수 있는 시각 "HH:mm", 이른 순 */
  times: string[];
  /** 그날 걸친 종일 일정 제목 (휴무·대회 등을 보고 판단하게 알려만 준다) */
  events: string[];
}

export interface Rules {
  openTime: string;
  closeTime: string;
  /** 후보 시각 간격(분). 레슨 길이와 같게 둔다. */
  stepMinutes: number;
  lessonMinutes: number;
  /** 코트 점유 슬롯 단위(분) */
  slotMinutes: number;
}

/** 운영 설정으로 만든 규칙. 후보 시각 간격은 레슨 길이와 같게 둔다 (20분 레슨 → 20분 간격). */
export const defaultRules = (lessonMinutes = config.lessonMinutes): Rules => ({
  openTime: config.openTime,
  closeTime: config.closeTime,
  stepMinutes: lessonMinutes,
  lessonMinutes,
  slotMinutes: config.slotMinutes,
});

const toMinutes = (hhmm: string) => {
  const [h, m] = hhmm.split(":").map(Number);
  return h * 60 + m;
};
const toHhmm = (minutes: number) =>
  `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;

/**
 * 하루(date, KST) 안에서 레슨을 시작할 수 있는 시각.
 * - 운영 시간 [openTime, closeTime] 안에서 레슨이 시작부터 끝까지 들어가야 한다.
 * - 레슨이 차지하는 슬롯이 하나라도 점유돼 있으면 안 된다.
 * - notBefore보다 이른 시각(이미 지난 시각)은 빼고 본다.
 */
export function freeStartTimes(date: string, occupied: ReadonlySet<number>, rules: Rules, notBefore: Date): string[] {
  const open = toMinutes(rules.openTime);
  const lastStart = toMinutes(rules.closeTime) - rules.lessonMinutes;
  const out: string[] = [];
  for (let m = open; m <= lastStart; m += rules.stepMinutes) {
    const time = toHhmm(m);
    const startAt = kstToUtc(date, time);
    if (startAt.getTime() < notBefore.getTime()) continue;
    if (isCourtFree(startAt, occupied, rules)) out.push(time);
  }
  return out;
}

function isCourtFree(startAt: Date, occupied: ReadonlySet<number>, rules: Rules): boolean {
  const end = addMinutes(startAt, rules.lessonMinutes).getTime();
  for (let t = startAt.getTime(); t < end; t += rules.slotMinutes * 60_000) {
    if (occupied.has(t)) return false;
  }
  return true;
}

/** [from, to) 사이 점유된 슬롯 시작 시각(ms). 취소된 레슨은 슬롯을 지우므로 자동으로 빠진다. */
export async function occupiedSlots(academyId: Types.ObjectId, from: Date, to: Date): Promise<Set<number>> {
  const rows = await CourtSlot.find({ academyId, slotStart: { $gte: from, $lt: to } }, { slotStart: 1, _id: 0 }).lean();
  return new Set(rows.map((r) => r.slotStart.getTime()));
}

/** from(기본: 오늘)부터 days일 동안 날짜별 레슨 가능 시각 */
export async function listAvailability(
  ctx: AuthContext,
  query: z.infer<typeof availabilityQuerySchema>,
  now = new Date(),
  rules: Rules = defaultRules(query.minutes),
): Promise<{ rules: Rules; days: DayAvailability[] }> {
  const from = query.from ?? todayKst(now);
  const dates = Array.from({ length: query.days }, (_, i) => addDays(from, i));
  const last = dates[dates.length - 1];

  const [occupied, events] = await Promise.all([
    occupiedSlots(ctx.academyId, kstToUtc(from), kstToUtc(addDays(last, 1))),
    listEvents(ctx, { from, to: last }),
  ]);

  const days = dates.map((date) => ({
    date,
    weekday: kstWeekday(date),
    times: freeStartTimes(date, occupied, rules, now),
    events: events.filter((e) => e.startDate <= date && e.endDate >= date).map((e) => e.title),
  }));
  return { rules, days };
}

