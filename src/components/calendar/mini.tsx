"use client";
import { useState } from "react";
import { cx } from "@/components/ui";
import { addDays, todayKst, WEEKDAYS } from "@/lib/client";
import { monthStart, weekStart } from "./views";

function shiftMonth(first: string, dir: number) {
  const [y, m] = first.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1 + dir, 1)).toISOString().slice(0, 10);
}

/**
 * 작은 월 달력. 날짜를 누르면 onPick으로 알린다. 오늘은 채운 동그라미, 고른 날(selected)은 테두리.
 * 보이는 달은 따로 넘길 수 있고, 큰 달력이 다른 달로 이동하면 그 달로 따라간다.
 */
export function MiniCalendar({ selected, onPick }: { selected: string; onPick: (d: string) => void }) {
  const [shown, setShown] = useState(monthStart(selected));
  const [followed, setFollowed] = useState(selected);
  // 렌더 중 props 변화에 맞춰 상태를 고치는 React 권장 방식 (effect 없이 한 번에 반영).
  if (followed !== selected) {
    setFollowed(selected);
    if (monthStart(selected) !== shown) setShown(monthStart(selected));
  }

  const today = todayKst();
  const first = weekStart(shown);
  const [y, m] = shown.split("-").map(Number);
  const nav = "flex h-7 w-7 items-center justify-center rounded-full text-zinc-500 hover:bg-zinc-100";

  return (
    <div className="rounded-3xl bg-white p-3 text-xs">
      <div className="mb-1 flex items-center justify-between">
        <button type="button" className={nav} onClick={() => setShown(shiftMonth(shown, -1))} aria-label="이전 달">‹</button>
        <span className="text-sm font-bold text-zinc-900">{y}년 {m}월</span>
        <button type="button" className={nav} onClick={() => setShown(shiftMonth(shown, 1))} aria-label="다음 달">›</button>
      </div>
      <div className="grid grid-cols-7 text-center">
        {WEEKDAYS.map((w, i) => (
          <div key={w} className={cx("py-1 text-[10px] text-zinc-400", i === 0 && "text-rose-400", i === 6 && "text-sky-500")}>{w}</div>
        ))}
        {Array.from({ length: 42 }, (_, i) => {
          const d = addDays(first, i);
          const isToday = d === today;
          const isSelected = d === selected;
          return (
            <button key={d} type="button" onClick={() => onPick(d)}
              aria-label={`${Number(d.slice(5, 7))}월 ${Number(d.slice(8))}일`} aria-current={isSelected ? "date" : undefined}
              className="flex items-center justify-center py-0.5">
              <span className={cx("flex h-7 w-7 items-center justify-center rounded-full tabular-nums",
                d.slice(0, 7) !== shown.slice(0, 7) && "text-zinc-300",
                isToday ? "bg-emerald-600 font-bold text-white" : "hover:bg-zinc-100",
                isSelected && (isToday ? "ring-2 ring-emerald-600 ring-offset-1" : "border-2 border-emerald-600 font-semibold text-emerald-700"))}>
                {Number(d.slice(8))}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
