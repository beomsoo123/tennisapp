/**
 * 코트노트 아이콘: 마크(둥근 노트 + 체크)와 같은 말투의 선 아이콘 한 벌.
 * 24 격자, 선 굵기 2, 둥근 끝·둥근 꺾임, 채우기 없음, 색은 글자색(currentColor)을 따른다.
 * 이모티콘 대신 이것만 쓴다. 서버 화면에서도 그리므로 "use client"를 붙이지 않는다.
 */
import type { ReactNode } from "react";

const PATHS = {
  /** 마크와 같은 모양: 둥근 노트 + 체크 */
  note: <><rect x="6" y="3" width="12" height="18" rx="3" /><path d="M9.5 12.5l2 2 3.5-4" /></>,
  dashboard: <><rect x="3" y="3" width="7.5" height="7.5" rx="2" /><rect x="13.5" y="3" width="7.5" height="7.5" rx="2" /><rect x="3" y="13.5" width="7.5" height="7.5" rx="2" /><rect x="13.5" y="13.5" width="7.5" height="7.5" rx="2" /></>,
  calendar: <><rect x="3" y="5" width="18" height="16" rx="3" /><path d="M3 10h18M8 3v4M16 3v4" /></>,
  calendarCheck: <><rect x="3" y="5" width="18" height="16" rx="3" /><path d="M3 10h18M8 3v4M16 3v4M9 15l2 2 4-4" /></>,
  clock: <><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></>,
  hourglass: <><path d="M7 3h10M7 21h10M8 3c0 5 8 6 8 9s-8 4-8 9M16 3c0 5-8 6-8 9s8 4 8 9" /></>,
  users: <><circle cx="9" cy="8" r="3.5" /><path d="M2.5 20c.8-3.5 3.4-5.5 6.5-5.5s5.7 2 6.5 5.5" /><path d="M15.5 4.8a3.5 3.5 0 010 6.4M18 14.8c1.8.7 3 2.5 3.5 5.2" /></>,
  userPlus: <><circle cx="10" cy="8" r="3.5" /><path d="M3.5 20c.8-3.5 3.4-5.5 6.5-5.5 1.6 0 3 .5 4.2 1.4M18 13v6M15 16h6" /></>,
  coach: <><circle cx="12" cy="7" r="3.5" /><path d="M5 21c.8-4 3.6-6.5 7-6.5s6.2 2.5 7 6.5M12 14.5l-1.5 3L12 21l1.5-3.5z" /></>,
  ticket: <><path d="M3 8a2 2 0 012-2h14a2 2 0 012 2v2a2 2 0 000 4v2a2 2 0 01-2 2H5a2 2 0 01-2-2v-2a2 2 0 000-4z" /><path d="M14 6v12" strokeDasharray="2 2.5" /></>,
  bell: <><path d="M6 16V11a6 6 0 1112 0v5l1.5 2h-15z" /><path d="M10 20.5a2 2 0 004 0" /></>,
  repeat: <><path d="M4 11V9a3 3 0 013-3h12l-3-3M20 13v2a3 3 0 01-3 3H5l3 3" /></>,
  search: <><circle cx="11" cy="11" r="7" /><path d="M20 20l-4-4" /></>,
  link: <><path d="M10 14a4 4 0 005.7 0l3-3a4 4 0 00-5.7-5.7l-1 1" /><path d="M14 10a4 4 0 00-5.7 0l-3 3a4 4 0 005.7 5.7l1-1" /></>,
  tick: <path d="M5 12.5l4.5 4.5L19 7" />,
  check: <><circle cx="12" cy="12" r="9" /><path d="M8 12.5l2.5 2.5L16 9.5" /></>,
  alert: <><path d="M12 3.5l9.5 16.5h-19z" /><path d="M12 10v4M12 17.2v.1" /></>,
  compass: <><circle cx="12" cy="12" r="9" /><path d="M15.5 8.5l-2 5-5 2 2-5z" /></>,
  refresh: <><path d="M20 12a8 8 0 11-2.3-5.6M20 4v4h-4" /></>,
  settings: <><circle cx="12" cy="12" r="3" /><path d="M12 2.5v3M12 18.5v3M4.2 4.2l2.1 2.1M17.7 17.7l2.1 2.1M2.5 12h3M18.5 12h3M4.2 19.8l2.1-2.1M17.7 6.3l2.1-2.1" /></>,
} satisfies Record<string, ReactNode>;

export type IconName = keyof typeof PATHS;

export function Icon({ name, size = 24, className }: { name: IconName; size?: number; className?: string }) {
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} fill="none" stroke="currentColor" strokeWidth={2}
      strokeLinecap="round" strokeLinejoin="round" aria-hidden className={`shrink-0 ${className ?? ""}`}>
      {PATHS[name]}
    </svg>
  );
}

/**
 * 마크처럼 둥근 사각형 바탕 위의 아이콘. 빈 상태·오류·온보딩·권한 안내에서 쓴다.
 * tone: brand(연한 초록 바탕 + 진한 초록), danger(연한 빨강 + 빨강), neutral(연한 회색 + 회색)
 */
export function IconTile({ name, size = 48, tone = "brand" }: { name: IconName; size?: 48 | 64 | 128; tone?: "brand" | "danger" | "neutral" }) {
  const box = { 48: "h-12 w-12 rounded-2xl", 64: "h-16 w-16 rounded-3xl", 128: "h-32 w-32 rounded-[40px]" }[size];
  const color = { brand: "bg-emerald-50 text-[#1E6B47] dark:text-emerald-300", danger: "bg-rose-50 text-rose-600", neutral: "bg-zinc-100 text-zinc-500" }[tone];
  return (
    <span aria-hidden className={`flex shrink-0 items-center justify-center ${box} ${color}`}>
      <Icon name={name} size={size === 128 ? 56 : size === 64 ? 32 : 24} />
    </span>
  );
}
