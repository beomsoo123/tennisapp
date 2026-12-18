"use client";
import { useEffect, useRef, useState } from "react";
import { cx } from "@/components/ui";
import {
  addDays, type CalEvent, type CalLesson, EVENT_CLASS, kstDate, kstTime, lessonTitle, todayKst, TONE_CLASS, toneOf,
  weekday, WEEKDAYS,
} from "@/lib/client";
import { layoutBands, ordered, type Segment } from "./layout";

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

/** 종일 일정 띠 하나. 앞뒤 주로 이어지는 쪽은 모서리를 각지게 그려 이어짐을 보여 준다. */
function Band({ seg, column, row, onOpen }: {
  seg: Segment<CalEvent>; column: string; row: number; onOpen: (e: CalEvent) => void;
}) {
  return (
    <button type="button" title={seg.event.title}
      onPointerDown={(e) => e.stopPropagation()}
      onClick={(e) => { e.stopPropagation(); onOpen(seg.event); }}
      style={{ gridColumn: column, gridRow: row }}
      className={cx("relative z-10 mb-0.5 truncate px-1.5 text-left text-[10px] leading-[1.125rem] font-medium sm:text-xs sm:leading-5",
        EVENT_CLASS, seg.head ? "ml-0.5 rounded-l" : "-ml-px", seg.tail ? "mr-0.5 rounded-r" : "-mr-px")}>
      {!seg.head && "← "}{seg.event.title}{!seg.tail && " →"}
    </button>
  );
}

/** 월 보기에서 한 칸에 보여 줄 종일 일정 줄 수. 넘치면 칸마다 "+n"으로 알린다. */
const MAX_LANES = 3;
/** 휴대폰에서 이만큼 누르고 있어야 끌기가 시작된다. 그 전에 손가락이 움직이면 화면 스크롤로 본다. */
const LONG_PRESS_MS = 400;
const MOVE_TOLERANCE_PX = 8;

interface Drag {
  a: string; b: string; pointerId: number; touch: boolean; active: boolean;
  x: number; y: number; timer?: ReturnType<typeof setTimeout>;
}

export function MonthView({ anchor, lessons, events, onPickDay, onOpen, onOpenEvent, onCreateRange }: {
  anchor: string; lessons: CalLesson[]; events: CalEvent[];
  onPickDay: (d: string) => void; onOpen: (l: CalLesson) => void; onOpenEvent: (e: CalEvent) => void;
  /** 없으면(회원 계정) 끌어서 만들기를 끈다. */
  onCreateRange?: (startDate: string, endDate: string) => void;
}) {
  const { from } = rangeOf("month", anchor);
  const month = anchor.slice(0, 7);
  const map = byDate(lessons);
  const today = todayKst();
  const [sel, setSel] = useState<[string, string] | null>(null);
  const drag = useRef<Drag | null>(null);
  const gridRef = useRef<HTMLDivElement>(null);
  const canCreate = !!onCreateRange;

  // 끌기 중에는 휴대폰 화면이 스크롤되지 않게 막는다. React의 터치 이벤트는 passive라 직접 등록한다.
  useEffect(() => {
    const el = gridRef.current;
    if (!el) return;
    const block = (e: TouchEvent) => { if (drag.current?.active) e.preventDefault(); };
    el.addEventListener("touchmove", block, { passive: false });
    return () => el.removeEventListener("touchmove", block);
  }, []);

  /** 화면 좌표가 가리키는 날짜. 칸 위의 레슨·띠와 상관없이 주 줄의 가로 위치로 계산한다. */
  function dateAt(x: number, y: number): string | null {
    const row = document.elementFromPoint(x, y)?.closest<HTMLElement>("[data-week]");
    if (!row || !gridRef.current?.contains(row)) return null;
    const r = row.getBoundingClientRect();
    const col = Math.min(6, Math.max(0, Math.floor(((x - r.left) / r.width) * 7)));
    return addDays(from, Number(row.dataset.week) * 7 + col);
  }

  function reset() {
    if (drag.current?.timer) clearTimeout(drag.current.timer);
    drag.current = null;
    setSel(null);
  }

  function onPointerDown(e: React.PointerEvent<HTMLDivElement>) {
    if (e.button !== 0 || drag.current) return;
    const d = dateAt(e.clientX, e.clientY);
    if (!d) return;
    const touch = e.pointerType !== "mouse";
    const g: Drag = { a: d, b: d, pointerId: e.pointerId, touch, active: false, x: e.clientX, y: e.clientY };
    drag.current = g;
    if (!canCreate) return;
    if (touch) {
      g.timer = setTimeout(() => {
        g.active = true;
        setSel([g.a, g.b]);
        navigator.vibrate?.(10);
      }, LONG_PRESS_MS);
    } else {
      g.active = true;
      e.currentTarget.setPointerCapture(e.pointerId);
    }
  }

  function onPointerMove(e: React.PointerEvent<HTMLDivElement>) {
    const g = drag.current;
    if (!g || g.pointerId !== e.pointerId) return;
    if (!g.active) {
      // 길게 누르기 전에 움직였으면 스크롤이다. 끌기를 시작하지 않는다.
      if (Math.hypot(e.clientX - g.x, e.clientY - g.y) > MOVE_TOLERANCE_PX) reset();
      return;
    }
    const d = dateAt(e.clientX, e.clientY);
    if (d && d !== g.b) {
      g.b = d;
      setSel([g.a, d]);
    }
  }

  function onPointerUp(e: React.PointerEvent<HTMLDivElement>) {
    const g = drag.current;
    if (!g || g.pointerId !== e.pointerId) return;
    reset();
    if (!g.active) {
      onPickDay(g.a); // 그냥 누르기: 기존처럼 그날의 일 보기로 간다.
    } else if (g.touch || g.a !== g.b) {
      // 마우스는 다른 날까지 끌었을 때만, 휴대폰은 길게 누르기만 해도 종일 일정을 만든다.
      const [s, t] = ordered(g.a, g.b);
      onCreateRange?.(s, t);
    } else {
      onPickDay(g.a);
    }
  }

  const [selFrom, selTo] = sel ? ordered(...sel) : ["", ""];

  return (
    <div className="overflow-hidden rounded-xl border border-zinc-200 bg-white">
      <div className="grid grid-cols-7 border-b border-zinc-200 bg-zinc-50 text-center text-xs text-zinc-500">
        {WEEKDAYS.map((w, i) => (
          <div key={w} className={cx("py-2", i === 0 && "text-rose-500", i === 6 && "text-sky-600")}>{w}</div>
        ))}
      </div>
      <div ref={gridRef} className="select-none [-webkit-touch-callout:none]"
        onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={onPointerUp}
        onPointerCancel={reset} onContextMenu={(e) => canCreate && e.preventDefault()}>
        {Array.from({ length: 6 }, (_, w) => {
          const days = Array.from({ length: 7 }, (_, i) => addDays(from, w * 7 + i));
          const { segments, lanes } = layoutBands(events, days);
          const shown = Math.min(lanes, MAX_LANES);
          const hidden = days.map((_, i) => segments.filter((s) => s.lane >= MAX_LANES && s.start <= i && s.end >= i).length);
          return (
            <div key={w} data-week={w} className="grid min-h-20 grid-cols-7 sm:min-h-28"
              style={{ gridTemplateRows: `auto ${"auto ".repeat(shown)}1fr` }}>
              {days.map((d, i) => (
                <div key={`bg-${d}`} style={{ gridColumn: i + 1, gridRow: "1 / -1" }}
                  className={cx("cursor-pointer border-b border-r border-zinc-100 hover:bg-zinc-50",
                    d.slice(0, 7) !== month && "bg-zinc-50/60",
                    sel && d >= selFrom && d <= selTo && "bg-violet-100 hover:bg-violet-100")} />
              ))}
              {days.map((d, i) => (
                <div key={`n-${d}`} style={{ gridColumn: i + 1, gridRow: 1 }} className="pointer-events-none p-1 pb-0.5">
                  <div className={cx("flex h-6 w-6 items-center justify-center rounded-full text-xs",
                    d.slice(0, 7) !== month && "text-zinc-400", d === today && "bg-emerald-700 font-bold text-white")}>
                    {Number(d.slice(8))}
                  </div>
                </div>
              ))}
              {segments.filter((s) => s.lane < MAX_LANES).map((s) => (
                <Band key={s.event._id} seg={s} column={`${s.start + 1} / ${s.end + 2}`} row={s.lane + 2} onOpen={onOpenEvent} />
              ))}
              {days.map((d, i) => {
                const items = map.get(d) ?? [];
                return (
                  <div key={`l-${d}`} style={{ gridColumn: i + 1, gridRow: shown + 2 }}
                    className={cx("pointer-events-none space-y-0.5 px-1 pb-1", d.slice(0, 7) !== month && "text-zinc-400")}>
                    {hidden[i] > 0 && <p className="text-[10px] text-violet-700">종일 +{hidden[i]}</p>}
                    {items.slice(0, 3).map((l) => (
                      <button key={l._id} type="button"
                        onPointerDown={(e) => e.stopPropagation()}
                        onClick={(e) => { e.stopPropagation(); if (!l.busy) onOpen(l); }}
                        className={cx("pointer-events-auto block w-full truncate rounded border-l-2 px-1 text-left text-[10px] sm:text-xs", TONE_CLASS[toneOf(l)])}>
                        <span className="tabular-nums">{kstTime(l.startAt)}</span>{" "}
                        <span className="hidden sm:inline">{lessonTitle(l)}</span>
                      </button>
                    ))}
                    {items.length > 3 && <p className="text-[10px] text-zinc-500">+{items.length - 3}</p>}
                  </div>
                );
              })}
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

export function TimeGrid({ days, lessons, events, onPickSlot, onOpen, onOpenEvent }: {
  days: string[]; lessons: CalLesson[]; events: CalEvent[];
  onPickSlot: (date: string, time: string) => void; onOpen: (l: CalLesson) => void; onOpenEvent: (e: CalEvent) => void;
}) {
  const map = byDate(lessons);
  const today = todayKst();
  const hours = Array.from({ length: END_HOUR - START_HOUR }, (_, i) => START_HOUR + i);
  const { segments, lanes } = layoutBands(events, days);
  const columns = `3rem repeat(${days.length}, 1fr)`;

  function pick(date: string, e: React.MouseEvent<HTMLDivElement>) {
    const y = e.clientY - e.currentTarget.getBoundingClientRect().top;
    const minutes = Math.floor((y / HOUR_PX) * 6) * 10 + START_HOUR * 60;
    const hh = String(Math.floor(minutes / 60)).padStart(2, "0");
    const mm = String(minutes % 60).padStart(2, "0");
    onPickSlot(date, `${hh}:${mm}`);
  }

  return (
    <div className="overflow-hidden rounded-xl border border-zinc-200 bg-white">
      <div className="grid border-b border-zinc-200 bg-zinc-50 text-center text-xs" style={{ gridTemplateColumns: columns }}>
        <div />
        {days.map((d) => (
          <div key={d} className={cx("py-2", d === today && "font-bold text-emerald-700")}>
            {WEEKDAYS[weekday(d)]} {Number(d.slice(8))}
          </div>
        ))}
      </div>
      {lanes > 0 && (
        <div className="grid border-b border-zinc-200 pt-0.5" style={{ gridTemplateColumns: columns }}>
          <div style={{ gridColumn: 1, gridRow: `1 / ${lanes + 1}` }} className="pr-1 text-right text-[10px] leading-5 text-zinc-400">종일</div>
          {segments.map((s) => (
            <Band key={s.event._id} seg={s} column={`${s.start + 2} / ${s.end + 3}`} row={s.lane + 1} onOpen={onOpenEvent} />
          ))}
        </div>
      )}
      <div className="max-h-[70dvh] overflow-y-auto">
        <div className="relative grid" style={{ gridTemplateColumns: columns }}>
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
