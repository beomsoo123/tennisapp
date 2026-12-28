"use client";
/** 브라우저용 API 호출과 표시 도우미. 토큰은 httpOnly 쿠키로 오간다. */

export class ApiError extends Error {
  constructor(readonly status: number, readonly code: string, message: string, readonly details?: unknown) {
    super(message);
  }
}

export async function api<T = unknown>(path: string, init: RequestInit & { json?: unknown } = {}): Promise<T> {
  const { json, headers, ...rest } = init;
  let res: Response;
  try {
    res = await fetch(path, {
      ...rest,
      credentials: "same-origin",
      headers: { ...(json !== undefined ? { "Content-Type": "application/json" } : {}), ...headers },
      body: json !== undefined ? JSON.stringify(json) : rest.body,
    });
  } catch {
    // 서버에 닿지 못했다 (오프라인, 서버 꺼짐). 브라우저의 영어 메시지 대신 한국어로 알린다.
    throw new ApiError(0, "NETWORK", "서버에 연결할 수 없습니다.");
  }
  if (res.status === 204) return undefined as T;
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const e = data?.error ?? {};
    if (res.status === 401 && e.code === "UNAUTHORIZED" && typeof window !== "undefined"
      && !window.location.pathname.startsWith("/login")) {
      // 컴포넌트 밖 공용 함수라 라우터를 쓸 수 없다. 세션 만료 시 전체 새로고침으로 로그인 화면에 보낸다.
      // eslint-disable-next-line @next/next/no-location-assign-relative-destination
      window.location.href = "/login";
    }
    if (res.status === 403 && e.code === "NO_ACADEMY" && typeof window !== "undefined"
      && !window.location.pathname.startsWith("/join")) {
      // 아카데미에 연결되지 않은 개인회원은 연결 코드 화면으로 보낸다.
      // eslint-disable-next-line @next/next/no-location-assign-relative-destination
      window.location.href = "/join";
    }
    throw new ApiError(res.status, e.code ?? "UNKNOWN", e.message ?? "요청을 처리하지 못했습니다.", e.details);
  }
  return data as T;
}

export const errorMessage = (e: unknown) => (e instanceof Error ? e.message : "오류가 발생했습니다.");

/**
 * 서버 오류가 어느 입력칸 때문인지. 입력 검사 오류는 서버가 칸 이름(details.path)을 알려 주고,
 * 그 밖의 오류 코드는 화면마다 byCode로 칸을 정한다. 알 수 없으면 fallback 칸들을 돌려준다.
 */
export function errorFields(e: unknown, byCode: Record<string, string[]>, fallback: string[]): string[] {
  if (e instanceof ApiError) {
    if (Array.isArray(e.details)) {
      const paths = e.details.map((d: { path?: string }) => d?.path?.split(".")[0]).filter((p): p is string => !!p);
      if (paths.length) return paths;
    }
    if (byCode[e.code]) return byCode[e.code];
  }
  return fallback;
}

const KST = 9 * 60 * 60 * 1000;
export const kstDate = (iso: string | Date) => new Date(new Date(iso).getTime() + KST).toISOString().slice(0, 10);
export const kstTime = (iso: string | Date) => new Date(new Date(iso).getTime() + KST).toISOString().slice(11, 16);
export const todayKst = () => kstDate(new Date());
export function addDays(date: string, n: number) {
  return new Date(new Date(`${date}T00:00:00Z`).getTime() + n * 86_400_000).toISOString().slice(0, 10);
}
export const weekday = (date: string) => new Date(`${date}T00:00:00Z`).getUTCDay();
export const WEEKDAYS = ["일", "월", "화", "수", "목", "금", "토"];
export const won = (n: number) => `${n.toLocaleString("ko-KR")}원`;

export const PARTICIPANT_LABEL: Record<string, string> = {
  RESERVED: "예정", COMPLETED: "완료", NO_SHOW: "노쇼", CANCELED: "취소",
};
export const PRODUCT_STATUS_LABEL: Record<string, string> = {
  ACTIVE: "사용 중", TRANSFERRED: "양도됨", REFUNDED: "환불됨", EXHAUSTED: "소진", EXPIRED: "기간 만료",
};
export const PRODUCT_TYPE_LABEL: Record<string, string> = { COUPON: "쿠폰형", FIXED_SCHEDULE: "정기형" };

/** 캘린더 블록 상태 (§4.10 상태별 색상) */
export type BlockTone = "reserved" | "completed" | "noshow" | "canceled" | "paused" | "busy" | "mine";
export const TONE_CLASS: Record<BlockTone, string> = {
  reserved: "bg-sky-100 border-sky-400 text-sky-900",
  completed: "bg-emerald-100 border-emerald-500 text-emerald-900",
  noshow: "bg-rose-100 border-rose-400 text-rose-900",
  canceled: "bg-zinc-100 border-zinc-300 text-zinc-500 line-through",
  paused: "bg-amber-100 border-amber-400 text-amber-900",
  busy: "bg-zinc-200 border-zinc-300 text-zinc-500",
  mine: "bg-lime-100 border-lime-500 text-lime-900",
};
export const TONE_LABEL: Record<BlockTone, string> = {
  reserved: "예정", completed: "완료", noshow: "노쇼", canceled: "취소", paused: "정지 회원",
  busy: "다른 예약", mine: "내 예약",
};

export interface CalParticipant {
  _id: string; memberId: string; memberName: string; memberProductId: string;
  productName: string; productType: string | null; status: string; pausedOnDate: boolean;
  /** 회원의 취소 신청. 업체가 승인해야 취소된다. */
  cancelRequest?: CancelRequest | null;
}
export interface CancelRequest {
  reason: string; requestedAt: string; status: "PENDING" | "APPROVED" | "REJECTED"; decidedAt: string | null;
  /** 회원이 고른 바꿀 시각 */
  desiredStartAt: string | null;
  /** 승인 결과: 취소만(CANCELED) 또는 그 시각으로 변경(MOVED) */
  outcome: "CANCELED" | "MOVED" | null;
}
export interface CalLesson {
  _id: string; startAt: string; endAt: string; status?: string; memo?: string;
  coach?: { _id: string; name: string }; participants?: CalParticipant[];
  hasPausedMember?: boolean; mine?: boolean; busy?: boolean; groupSize?: number;
}

export function toneOf(l: CalLesson): BlockTone {
  if (l.busy) return "busy";
  if (l.status === "CANCELED") return "canceled";
  const live = (l.participants ?? []).filter((p) => p.status !== "CANCELED");
  if (l.mine) {
    const s = live[0]?.status;
    return s === "COMPLETED" ? "completed" : s === "NO_SHOW" ? "noshow" : "mine";
  }
  if (l.hasPausedMember) return "paused";
  if (live.length === 0) return "canceled";
  if (live.some((p) => p.status === "RESERVED")) return "reserved";
  if (live.every((p) => p.status === "NO_SHOW")) return "noshow";
  return "completed";
}

export function lessonTitle(l: CalLesson): string {
  if (l.busy) return "예약됨";
  const live = (l.participants ?? []).filter((p) => p.status !== "CANCELED");
  if (l.mine) return `내 레슨${(l.groupSize ?? 1) > 1 ? ` (${l.groupSize}명)` : ""}`;
  if (live.length === 0) return "(참여자 없음)";
  return live.length === 1 ? live[0].memberName : `단체 ${live.length}명`;
}

/** 종일 일정. 날짜는 KST "YYYY-MM-DD", endDate는 마지막 날을 포함한다. */
export interface CalEvent { _id: string; title: string; startDate: string; endDate: string; memo?: string }
export const EVENT_CLASS = "bg-violet-500 text-white hover:bg-violet-600";

/**
 * 전화번호에 하이픈을 자동으로 넣는다. 숫자만 남겨 자리 수에 맞게 나눈다.
 * - 휴대폰·지역번호: 010-1234-5678, 031-123-4567 (입력 중에는 010-123 → 010-123-4 …)
 * - 서울(02): 02-123-4567, 02-1234-5678
 * 지운 글자가 하이픈뿐이면(백스페이스로 하이픈을 지운 경우) 그 앞 숫자를 함께 지워 커서가 멈춰 보이지 않게 한다.
 */
export function formatPhone(next: string, prev = ""): string {
  const onlyDigits = (v: string) => v.replace(/\D/g, "");
  let d = onlyDigits(next);
  if (next.length < prev.length && d === onlyDigits(prev)) {
    // 처음 달라지는 위치 바로 앞의 숫자를 지운다
    let i = 0;
    while (i < next.length && next[i] === prev[i]) i++;
    const before = onlyDigits(prev.slice(0, i));
    d = before.slice(0, -1) + onlyDigits(prev.slice(i));
  }
  if (d.startsWith("02")) {
    d = d.slice(0, 10);
    if (d.length <= 2) return d;
    if (d.length <= 5) return `${d.slice(0, 2)}-${d.slice(2)}`;
    if (d.length <= 9) return `${d.slice(0, 2)}-${d.slice(2, 5)}-${d.slice(5)}`;
    return `${d.slice(0, 2)}-${d.slice(2, 6)}-${d.slice(6)}`;
  }
  d = d.slice(0, 11);
  if (d.length <= 3) return d;
  if (d.length <= 6) return `${d.slice(0, 3)}-${d.slice(3)}`;
  if (d.length <= 10) return `${d.slice(0, 3)}-${d.slice(3, 6)}-${d.slice(6)}`;
  return `${d.slice(0, 3)}-${d.slice(3, 7)}-${d.slice(7)}`;
}
