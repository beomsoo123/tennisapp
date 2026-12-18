"use client";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { cx } from "@/components/ui";
import {
  addDays, type CalEvent, type CalLesson, EVENT_CLASS, kstDate, kstTime, lessonTitle, todayKst, TONE_CLASS, toneOf,
  weekday, WEEKDAYS,
} from "@/lib/client";
import { layoutBands, layoutColumns, ordered, type Segment, snapMinutes } from "./layout";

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
function Band({ seg, column, row, onOpen, past }: {
  seg: Segment<CalEvent>; column: string; row: number; onOpen: (e: CalEvent) => void; past?: boolean;
}) {
  return (
    <button type="button" title={seg.event.title}
      onPointerDown={(e) => e.stopPropagation()}
      onClick={(e) => { e.stopPropagation(); onOpen(seg.event); }}
      style={{ gridColumn: column, gridRow: row }}
      className={cx("relative z-10 mb-0.5 truncate px-1.5 text-left text-[10px] leading-[1.125rem] font-medium sm:text-xs sm:leading-5",
        EVENT_CLASS, past && "opacity-50", seg.head ? "ml-0.5 rounded-l" : "-ml-px", seg.tail ? "mr-0.5 rounded-r" : "-mr-px")}>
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
  const now = useNow();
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
    <div className="overflow-hidden rounded-3xl bg-white">
      {/* 큰 달력만 봐도 몇 월인지 알 수 있게 카드 맨 위에 달 이름을 쓴다. */}
      <div className="flex items-baseline gap-2 px-4 pb-1 pt-4 sm:px-5">
        <span className="text-2xl font-bold tracking-tight text-zinc-900">{Number(month.slice(5))}월</span>
        <span className="text-sm font-medium text-zinc-400">{month.slice(0, 4)}</span>
      </div>
      <div className="grid grid-cols-7 border-b border-zinc-100 text-center text-xs font-medium text-zinc-500">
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
                <div key={`n-${d}`} style={{ gridColumn: i + 1, gridRow: 1 }} className="pointer-events-none flex items-center gap-0.5 p-1 pb-0.5">
                  {/* 1일 칸에는 달을 붙여 앞뒤 달 날짜와 헷갈리지 않게 한다. */}
                  {d.endsWith("-01") && (
                    <span className={cx("pl-0.5 text-[11px] font-semibold", d.slice(0, 7) !== month ? "text-zinc-400" : "text-zinc-700")}>
                      {Number(d.slice(5, 7))}월
                    </span>
                  )}
                  <div className={cx("flex h-6 w-6 items-center justify-center rounded-full text-xs",
                    d.slice(0, 7) !== month && "text-zinc-400", d === today && "bg-emerald-600 font-bold text-white")}>
                    {Number(d.slice(8))}
                  </div>
                </div>
              ))}
              {segments.filter((s) => s.lane < MAX_LANES).map((s) => (
                <Band key={s.event._id} seg={s} column={`${s.start + 1} / ${s.end + 2}`} row={s.lane + 2} onOpen={onOpenEvent}
                  past={s.event.endDate < today} />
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
                        className={cx("pointer-events-auto block w-full truncate rounded border-l-2 px-1 text-left text-[10px] sm:text-xs", TONE_CLASS[toneOf(l)],
                          now !== null && new Date(l.endAt).getTime() <= now && "opacity-50")}>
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
/** 한 시간 높이(px). 20분 레슨 칸에 시각과 이름 두 줄이 들어가는 높이다. */
const HOUR_PX = 108;
/** 끌어서 옮길 때 붙는 간격(분) */
const DRAG_STEP_MIN = 30;
/** 마우스는 이만큼 움직여야 끌기로 본다. 그보다 적으면 그냥 누르기(상세 열기)다. */
const DRAG_START_PX = 4;

const KST_MS = 9 * 3_600_000;
/** UTC 시각을 KST 자정부터 지난 분으로 */
const kstMinutes = (t: number) => Math.floor(((t + KST_MS) % 86_400_000) / 60_000);

/**
 * 지금 시각(분 단위로 내림한 ms). 1분이 바뀔 때마다 다시 그린다.
 * 서버 렌더링 때는 null이라 서버와 브라우저의 시각 차이로 화면이 어긋나지 않는다.
 */
function subscribeMinute(onChange: () => void) {
  const id = setInterval(onChange, 10_000);
  return () => clearInterval(id);
}
const minuteNow = () => Math.floor(Date.now() / 60_000) * 60_000;
export function useNow(): number | null {
  return useSyncExternalStore(subscribeMinute, minuteNow, () => null);
}

interface BlockDrag {
  lesson: CalLesson; pointerId: number; touch: boolean; active: boolean;
  x: number; y: number;
  /** 블록 맨 위에서 누른 지점까지의 분. 놓을 때 이만큼 빼서 블록 위쪽 시각을 구한다. */
  grabMin: number;
  timer?: ReturnType<typeof setTimeout>;
}

export function TimeGrid({ days, lessons, events, onPickSlot, onOpen, onOpenEvent, canDrag, onMove, nowLine }: {
  days: string[]; lessons: CalLesson[]; events: CalEvent[];
  onPickSlot: (date: string, time: string) => void; onOpen: (l: CalLesson) => void; onOpenEvent: (e: CalEvent) => void;
  /** 이 레슨을 끌 수 있는지. 없으면 끌기를 끈다. */
  canDrag?: (l: CalLesson) => boolean;
  onMove?: (l: CalLesson, date: string, time: string) => void;
  /** 지금 시각 빨간 선을 그릴지. 일 보기에서만 켠다. */
  nowLine?: boolean;
}) {
  const map = byDate(lessons);
  const today = todayKst();
  const now = useNow();
  const hours = Array.from({ length: END_HOUR - START_HOUR }, (_, i) => START_HOUR + i);
  const { segments, lanes } = layoutBands(events, days);
  const columns = `3rem repeat(${days.length}, 1fr)`;
  const scrollRef = useRef<HTMLDivElement>(null);
  const drag = useRef<BlockDrag | null>(null);
  /** 끌기를 마친 직후 따라오는 click을 무시하기 위한 표시 */
  const justDragged = useRef(false);
  const [preview, setPreview] = useState<{ lesson: CalLesson; date: string; minutes: number } | null>(null);

  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const block = (e: TouchEvent) => { if (drag.current?.active) e.preventDefault(); };
    el.addEventListener("touchmove", block, { passive: false });
    return () => el.removeEventListener("touchmove", block);
  }, []);

  function pick(date: string, e: React.MouseEvent<HTMLDivElement>) {
    const y = e.clientY - e.currentTarget.getBoundingClientRect().top;
    const minutes = Math.floor((y / HOUR_PX) * 6) * 10 + START_HOUR * 60;
    const hh = String(Math.floor(minutes / 60)).padStart(2, "0");
    const mm = String(minutes % 60).padStart(2, "0");
    onPickSlot(date, `${hh}:${mm}`);
  }

  const lengthMin = (l: CalLesson) => (new Date(l.endAt).getTime() - new Date(l.startAt).getTime()) / 60_000;

  /** 포인터 위치에 놓았을 때 블록이 갈 날짜와 시작 분 (30분 단위로 붙인다) */
  function targetAt(g: BlockDrag, x: number, y: number) {
    const col = document.elementFromPoint(x, y)?.closest<HTMLElement>("[data-day]");
    if (!col || !scrollRef.current?.contains(col)) return null;
    const top = col.getBoundingClientRect().top;
    const raw = START_HOUR * 60 + ((y - top) / HOUR_PX) * 60 - g.grabMin;
    const minutes = snapMinutes(raw, DRAG_STEP_MIN, START_HOUR * 60, END_HOUR * 60 - lengthMin(g.lesson));
    return { lesson: g.lesson, date: col.dataset.day!, minutes };
  }

  function endDrag() {
    if (drag.current?.timer) clearTimeout(drag.current.timer);
    drag.current = null;
    setPreview(null);
  }

  function activate(g: BlockDrag, x: number, y: number) {
    g.active = true;
    setPreview(targetAt(g, x, y));
  }

  function onBlockDown(l: CalLesson, e: React.PointerEvent<HTMLButtonElement>) {
    if (!onMove || !canDrag?.(l) || e.button !== 0 || drag.current) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const touch = e.pointerType !== "mouse";
    const g: BlockDrag = {
      lesson: l, pointerId: e.pointerId, touch, active: false, x: e.clientX, y: e.clientY,
      grabMin: ((e.clientY - rect.top) / HOUR_PX) * 60,
    };
    drag.current = g;
    e.currentTarget.setPointerCapture(e.pointerId);
    // 휴대폰은 길게 눌러야 끌기가 시작된다. 그 전에 움직이면 화면 스크롤이다.
    if (touch) g.timer = setTimeout(() => { activate(g, g.x, g.y); navigator.vibrate?.(10); }, LONG_PRESS_MS);
  }

  function onBlockMove(e: React.PointerEvent<HTMLButtonElement>) {
    const g = drag.current;
    if (!g || g.pointerId !== e.pointerId) return;
    const moved = Math.hypot(e.clientX - g.x, e.clientY - g.y);
    if (!g.active) {
      if (g.touch) { if (moved > MOVE_TOLERANCE_PX) endDrag(); return; }
      if (moved < DRAG_START_PX) return;
      activate(g, e.clientX, e.clientY);
      return;
    }
    const t = targetAt(g, e.clientX, e.clientY);
    if (t && (t.date !== preview?.date || t.minutes !== preview?.minutes)) setPreview(t);
  }

  function onBlockUp(e: React.PointerEvent<HTMLButtonElement>) {
    const g = drag.current;
    if (!g || g.pointerId !== e.pointerId) return;
    const target = g.active ? (targetAt(g, e.clientX, e.clientY) ?? preview) : null;
    endDrag();
    if (!g.active) return; // 그냥 누르기: click이 상세를 연다.
    justDragged.current = true;
    setTimeout(() => { justDragged.current = false; }, 0);
    if (!target) return;
    const time = `${String(Math.floor(target.minutes / 60)).padStart(2, "0")}:${String(target.minutes % 60).padStart(2, "0")}`;
    if (target.date !== kstDate(g.lesson.startAt) || time !== kstTime(g.lesson.startAt)) onMove?.(g.lesson, target.date, time);
  }

  const nowMin = now === null ? null : kstMinutes(now);
  const showNow = !!nowLine && now !== null && nowMin! >= START_HOUR * 60 && nowMin! <= END_HOUR * 60;
  const minToPx = (m: number) => ((m - START_HOUR * 60) / 60) * HOUR_PX;
  const dragging = preview?.lesson ?? null;

  return (
    <div className="overflow-hidden rounded-3xl bg-white">
      <div className="grid border-b border-zinc-100 text-center text-xs font-medium text-zinc-500" style={{ gridTemplateColumns: columns }}>
        {/* 왼쪽 빈칸에 이 주(또는 날)의 달을 쓴다. */}
        <div className="flex items-center justify-center text-sm font-bold text-zinc-900">{Number(days[0].slice(5, 7))}월</div>
        {days.map((d, i) => (
          <div key={d} className={cx("py-2.5", d === today && "font-bold text-emerald-600")}>
            {/* 주가 두 달에 걸치면 새 달의 1일 앞에 달을 붙인다. */}
            {i > 0 && d.endsWith("-01") && <span className="mr-0.5 font-bold text-zinc-900">{Number(d.slice(5, 7))}월</span>}
            {WEEKDAYS[weekday(d)]} {Number(d.slice(8))}
          </div>
        ))}
      </div>
      {lanes > 0 && (
        <div className="grid border-b border-zinc-100 pt-0.5" style={{ gridTemplateColumns: columns }}>
          <div style={{ gridColumn: 1, gridRow: `1 / ${lanes + 1}` }} className="pr-1 text-right text-[10px] leading-5 text-zinc-400">종일</div>
          {segments.map((s) => (
            <Band key={s.event._id} seg={s} column={`${s.start + 2} / ${s.end + 3}`} row={s.lane + 1} onOpen={onOpenEvent}
              past={s.event.endDate < today} />
          ))}
        </div>
      )}
      <div ref={scrollRef} className={cx("max-h-[70dvh] overflow-y-auto", dragging && "select-none")}>
        <div className="relative grid" style={{ gridTemplateColumns: columns }}>
          <div>
            {hours.map((h) => (
              <div key={h} style={{ height: HOUR_PX }} className="border-b border-zinc-100 pr-1 text-right text-[10px] text-zinc-400">
                {String(h).padStart(2, "0")}:00
              </div>
            ))}
          </div>
          {days.map((d) => {
            const items = (map.get(d) ?? []).filter((l) => kstMinutes(new Date(l.startAt).getTime()) >= START_HOUR * 60);
            const cols = layoutColumns(items.map((l) => ({
              id: l._id, start: new Date(l.startAt).getTime(), end: new Date(l.endAt).getTime(),
            })));
            return (
              <div key={d} data-day={d} className="relative cursor-cell border-l border-zinc-100" onClick={(e) => pick(d, e)}
                style={{ height: HOUR_PX * hours.length }}>
                {hours.map((h) => (
                  <div key={h} style={{ top: (h - START_HOUR) * HOUR_PX, height: HOUR_PX }} className="pointer-events-none absolute inset-x-0 border-b border-zinc-100" />
                ))}
                {items.map((l) => {
                  const top = minToPx(kstMinutes(new Date(l.startAt).getTime()));
                  const height = (lengthMin(l) / 60) * HOUR_PX;
                  const { col, cols: n } = cols.get(l._id) ?? { col: 0, cols: 1 };
                  const isDragged = dragging?._id === l._id;
                  const past = now !== null && new Date(l.endAt).getTime() <= now;
                  const movable = !!onMove && !!canDrag?.(l);
                  return (
                    <button key={l._id} type="button"
                      title={`${kstTime(l.startAt)} ${lessonTitle(l)}${l.coach?.name ? ` · ${l.coach.name}` : ""}`}
                      onPointerDown={(e) => onBlockDown(l, e)} onPointerMove={onBlockMove} onPointerUp={onBlockUp}
                      onPointerCancel={endDrag} onContextMenu={(e) => movable && e.preventDefault()}
                      onClick={(e) => { e.stopPropagation(); if (!justDragged.current && !l.busy) onOpen(l); }}
                      style={{ top, height: height - 2, left: `calc(${(col / n) * 100}% + 2px)`, width: `calc(${100 / n}% - 4px)` }}
                      className={cx("absolute overflow-hidden rounded-lg border-l-4 px-1.5 py-0.5 text-left text-[10px] leading-tight sm:text-xs",
                        movable && "cursor-grab touch-manipulation [-webkit-touch-callout:none]",
                        l.busy && "cursor-default",
                        isDragged
                          ? "border-2 border-dashed border-zinc-400 bg-transparent text-zinc-400"
                          : cx(TONE_CLASS[toneOf(l)], past && "opacity-50"))}>
                      <p className="font-semibold tabular-nums">{kstTime(l.startAt)}</p>
                      <p className="truncate">{lessonTitle(l)}</p>
                      {/* 짧은 레슨 칸에는 두 줄만 들어가므로 선생님 이름은 칸이 넉넉할 때만 보인다. */}
                      {l.coach?.name && height >= 56 && <p className="truncate opacity-80">{l.coach.name}</p>}
                    </button>
                  );
                })}
                {dragging && preview?.date === d && (() => {
                  const hh = String(Math.floor(preview.minutes / 60)).padStart(2, "0");
                  const mm = String(preview.minutes % 60).padStart(2, "0");
                  return (
                    <div style={{ top: minToPx(preview.minutes), height: (lengthMin(dragging) / 60) * HOUR_PX - 2 }}
                      className={cx("pointer-events-none absolute inset-x-0.5 z-30 overflow-hidden rounded-md border-l-4 px-1 text-[10px] leading-tight shadow-lg ring-2 ring-emerald-600 sm:text-xs",
                        TONE_CLASS[toneOf(dragging)])}>
                      <p className="font-semibold tabular-nums">{hh}:{mm}</p>
                      <p className="truncate">{lessonTitle(dragging)}</p>
                    </div>
                  );
                })()}
                {showNow && d === today && (
                  <div style={{ top: minToPx(nowMin!) }} className="pointer-events-none absolute inset-x-0 z-20 h-0.5 -translate-y-1/2 bg-red-500"
                    aria-label="지금 시각">
                    <div className="absolute -left-1 -top-1 h-2.5 w-2.5 rounded-full bg-red-500" />
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
