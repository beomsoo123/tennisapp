/**
 * 시간 규칙 (명세 §5.2): DB에는 UTC Date로 저장하고 화면에는 KST로 표시한다.
 * 날짜만 의미가 있는 값(생년월일, 결제일, 휴회 기간 등)은 KST 기준 "YYYY-MM-DD" 문자열로 저장한다.
 * 한국은 서머타임이 없으므로 고정 +9시간 오프셋을 쓴다.
 */
const KST_OFFSET_MS = 9 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

export const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
export const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;

/** KST 날짜와 시각을 UTC Date로 바꾼다. */
export function kstToUtc(date: string, time = "00:00"): Date {
  const [y, m, d] = date.split("-").map(Number);
  const [hh, mm] = time.split(":").map(Number);
  return new Date(Date.UTC(y, m - 1, d, hh, mm) - KST_OFFSET_MS);
}

/** UTC Date의 KST 날짜 문자열 */
export function kstDate(at: Date): string {
  return new Date(at.getTime() + KST_OFFSET_MS).toISOString().slice(0, 10);
}

/** UTC Date의 KST 시각 문자열 HH:mm */
export function kstTime(at: Date): string {
  return new Date(at.getTime() + KST_OFFSET_MS).toISOString().slice(11, 16);
}

/** KST 기준 요일 (0=일 ~ 6=토) */
export function kstWeekday(date: string): number {
  return new Date(`${date}T00:00:00Z`).getUTCDay();
}

export function todayKst(now = new Date()): string {
  return kstDate(now);
}

export function addDays(date: string, days: number): string {
  return new Date(new Date(`${date}T00:00:00Z`).getTime() + days * DAY_MS)
    .toISOString()
    .slice(0, 10);
}

export function addMinutes(at: Date, minutes: number): Date {
  return new Date(at.getTime() + minutes * 60_000);
}

/** KST 기준 해당 월의 [시작, 다음 달 시작) UTC 범위 */
export function kstMonthRange(date: string): { from: Date; to: Date } {
  const [y, m] = date.split("-").map(Number);
  const first = `${y}-${String(m).padStart(2, "0")}-01`;
  const next = m === 12 ? `${y + 1}-01-01` : `${y}-${String(m + 1).padStart(2, "0")}-01`;
  return { from: kstToUtc(first), to: kstToUtc(next) };
}

export function isValidDate(date: string): boolean {
  if (!DATE_RE.test(date)) return false;
  const d = new Date(`${date}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === date;
}

/** today(KST "YYYY-MM-DD") 기준 만 나이. 생일이 지나야 한 살 더한다. */
export function ageOn(birthDate: string, today: string): number {
  const [by, bm, bd] = birthDate.split("-").map(Number);
  const [ty, tm, td] = today.split("-").map(Number);
  return ty - by - (tm < bm || (tm === bm && td < bd) ? 1 : 0);
}
