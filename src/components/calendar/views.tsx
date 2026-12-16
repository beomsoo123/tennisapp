"use client";
import { cx } from "@/components/ui";
import {
  addDays, type CalLesson, kstDate, kstTime, lessonTitle, todayKst, TONE_CLASS, toneOf, weekday, WEEKDAYS,
} from "@/lib/client";

export type View = "month" | "week" | "day";

/** 주의 시작(일요일) */
export const weekStart = (date: string) => addDays(date, -weekday(date));
export const monthStart = (date: string) => `${date.slice(0, 8)}01`;

export function rangeOf(view: View, anchor: string): { from: string; to: string } {
  if (view === "day") return { from: anchor, to: anchor };
  if (view === "week") return { from: weekStart(anchor), to: addDays(weekStart(anchor), 6) };
  const first = weekStart(monthStart(anchor));
  return { from: first, to: addDays(first, 41) };
}

export function byDate(lessons: CalLesson[]) {
  const map = new Map<string, CalLesson[]>();
  for (const l of lessons) {
    const d = kstDate(l.startAt);
    map.set(d, [...(map.get(d) ?? []), l]);
  }
  return map;
}

export function MonthView({ anchor, lessons, onPickDay, onOpen }: {
  anchor: string; lessons: CalLesson[]; onPickDay: (d: string) => void; onOpen: (l: CalLesson) => void;
}) {
  const { from } = rangeOf("month", anchor);
  const month = anchor.slice(0, 7);
  const map = byDate(lessons);
  const today = todayKst();
  return (
    <div className="overflow-hidden rounded-xl border border-zinc-200 bg-white">
      <div className="grid grid-cols-7 border-b border-zinc-200 bg-zinc-50 text-center text-xs text-zinc-500">
        {WEEKDAYS.map((w, i) => (
          <div key={w} className={cx("py-2", i === 0 && "text-rose-500", i === 6 && "text-sky-600")}>{w}</div>
        ))}
      </div>
      <div className="grid grid-cols-7">
        {Array.from({ length: 42 }, (_, i) => {
          const d = addDays(from, i);
          const items = map.get(d) ?? [];
          return (
            <div key={d} onClick={() => onPickDay(d)}
              className={cx("min-h-20 cursor-pointer border-b border-r border-zinc-100 p-1 hover:bg-zinc-50 sm:min-h-28", d.slice(0, 7) !== month && "bg-zinc-50/60 text-zinc-400")}>
              <div className={cx("mb-1 flex h-6 w-6 items-center justify-center rounded-full text-xs", d === today && "bg-emerald-700 font-bold text-white")}>
                {Number(d.slice(8))}
              </div>
              <div className="space-y-0.5">
                {items.slice(0, 3).map((l) => (
                  <button key={l._id} onClick={(e) => { e.stopPropagation(); if (!l.busy) onOpen(l); }}
                    className={cx("block w-full truncate rounded border-l-2 px-1 text-left text-[10px] sm:text-xs", TONE_CLASS[toneOf(l)])}>
                    <span className="tabular-nums">{kstTime(l.startAt)}</span>{" "}
                    <span className="hidden sm:inline">{lessonTitle(l)}</span>
                  </button>
                ))}
                {items.length > 3 && <p className="text-[10px] text-zinc-500">+{items.length - 3}</p>}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

const START_HOUR = 6;
const END_HOUR = 23;
const HOUR_PX = 60;

export function TimeGrid({ days, lessons, onPickSlot, onOpen }: {
  days: string[]; lessons: CalLesson[]; onPickSlot: (date: string, time: string) => void; onOpen: (l: CalLesson) => void;
}) {
  const map = byDate(lessons);
  const today = todayKst();
  const hours = Array.from({ length: END_HOUR - START_HOUR }, (_, i) => START_HOUR + i);

  function pick(date: string, e: React.MouseEvent<HTMLDivElement>) {
    const y = e.clientY - e.currentTarget.getBoundingClientRect().top;
    const minutes = Math.floor((y / HOUR_PX) * 6) * 10 + START_HOUR * 60;
    const hh = String(Math.floor(minutes / 60)).padStart(2, "0");
    const mm = String(minutes % 60).padStart(2, "0");
    onPickSlot(date, `${hh}:${mm}`);
  }

  return (
    <div className="overflow-hidden rounded-xl border border-zinc-200 bg-white">
      <div className="grid border-b border-zinc-200 bg-zinc-50 text-center text-xs" style={{ gridTemplateColumns: `3rem repeat(${days.length}, 1fr)` }}>
        <div />
        {days.map((d) => (
          <div key={d} className={cx("py-2", d === today && "font-bold text-emerald-700")}>
            {WEEKDAYS[weekday(d)]} {Number(d.slice(8))}
          </div>
        ))}
      </div>
      <div className="max-h-[70dvh] overflow-y-auto">
        <div className="relative grid" style={{ gridTemplateColumns: `3rem repeat(${days.length}, 1fr)` }}>
          <div>
            {hours.map((h) => (
              <div key={h} style={{ height: HOUR_PX }} className="border-b border-zinc-100 pr-1 text-right text-[10px] text-zinc-400">
                {String(h).padStart(2, "0")}:00
              </div>
            ))}
          </div>
          {days.map((d) => (
            <div key={d} className="relative cursor-cell border-l border-zinc-100" onClick={(e) => pick(d, e)}
              style={{ height: HOUR_PX * hours.length }}>
              {hours.map((h) => (
                <div key={h} style={{ top: (h - START_HOUR) * HOUR_PX, height: HOUR_PX }} className="pointer-events-none absolute inset-x-0 border-b border-zinc-100" />
              ))}
              {(map.get(d) ?? []).map((l) => {
                const [sh, sm] = kstTime(l.startAt).split(":").map(Number);
                const top = ((sh * 60 + sm - START_HOUR * 60) / 60) * HOUR_PX;
                const height = ((new Date(l.endAt).getTime() - new Date(l.startAt).getTime()) / 3_600_000) * HOUR_PX;
                if (top < 0) return null;
                return (
                  <button key={l._id}
                    onClick={(e) => { e.stopPropagation(); if (!l.busy) onOpen(l); }}
                    style={{ top, height: height - 2 }}
                    className={cx("absolute inset-x-0.5 overflow-hidden rounded-md border-l-4 px-1 text-left text-[10px] leading-tight sm:text-xs", TONE_CLASS[toneOf(l)], l.busy && "cursor-default")}>
                    <p className="font-semibold tabular-nums">{kstTime(l.startAt)}</p>
                    <p className="truncate">{lessonTitle(l)}</p>
                    {l.coach?.name && <p className="truncate opacity-80">{l.coach.name}</p>}
                  </button>
                );
              })}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
