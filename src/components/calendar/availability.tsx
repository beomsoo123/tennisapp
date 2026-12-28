"use client";
/**
 * 레슨 가능 시간 찾기: 날짜를 고르면 그날 비어 있는 시작 시각이 나오고, 시각을 고르면 예약(등록) 화면으로 넘어간다.
 *
 *   AvailabilityModal ── 데이터 불러오기와 단계(날짜 → 시각) 관리
 *     ├ DayList      날짜 목록: 요일, 가능한 시각 수, 그날 종일 일정
 *     └ TimePicker   고른 날의 시각: 오전·오후·저녁으로 묶어 보여 줌
 */
import { useEffect, useState } from "react";
import { Button, cx, EmptyState, ErrorState, Modal, SegmentedControl, Skeleton } from "@/components/ui";
import { addDays, api, errorMessage, todayKst, WEEKDAYS } from "@/lib/client";

interface DayAvailability { date: string; weekday: number; times: string[]; events: string[] }
interface AvailabilityResponse { rules: { lessonMinutes: number; openTime: string; closeTime: string }; days: DayAvailability[] }

/** 한 화면에 보여 줄 날짜 수 */
const PAGE_DAYS = 14;

const dateLabel = (d: DayAvailability) => `${Number(d.date.slice(5, 7))}월 ${Number(d.date.slice(8))}일 (${WEEKDAYS[d.weekday]})`;

/** 시각을 하루 중 때로 묶는다. 순서를 지키려고 배열로 돌려준다. */
const PERIODS = [
  { label: "오전", until: "12:00" },
  { label: "오후", until: "18:00" },
  { label: "저녁", until: "24:00" },
] as const;
function groupByPeriod(times: string[]) {
  let from = "00:00";
  return PERIODS.map((p) => {
    const group = { label: p.label, times: times.filter((t) => t >= from && t < p.until) };
    from = p.until;
    return group;
  }).filter((g) => g.times.length > 0);
}

export function AvailabilityModal({ lengths, defaultMinutes, title = "레슨 가능 시간", onClose, onPick }: {
  /** 고를 수 있는 레슨 길이(분). 하나뿐이면 고르는 칸을 숨긴다. */
  lengths: number[];
  defaultMinutes: number;
  /** 날짜 목록 화면의 제목 (시각 화면은 날짜가 제목이 된다) */
  title?: string;
  onClose: () => void;
  /** 시각을 고르면 부른다. 부모가 예약 화면을 연다. */
  onPick: (date: string, time: string) => void;
}) {
  const [from, setFrom] = useState(todayKst());
  const [attempt, setAttempt] = useState(0);
  const [minutes, setMinutes] = useState(defaultMinutes);
  const [data, setData] = useState<AvailabilityResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [picked, setPicked] = useState<DayAvailability | null>(null);

  useEffect(() => {
    let alive = true;
    api<AvailabilityResponse>(`/api/availability?from=${from}&days=${PAGE_DAYS}&minutes=${minutes}`)
      .then((r) => { if (alive) { setData(r); setError(null); } })
      .catch((e) => alive && setError(errorMessage(e)));
    return () => { alive = false; };
  }, [from, minutes, attempt]);

  const loading = !data || data.days[0]?.date !== from || data.rules.lessonMinutes !== minutes;
  return (
    <Modal open onClose={onClose} title={picked ? dateLabel(picked) : title}>
      {picked ? (
        <TimePicker day={picked} onBack={() => setPicked(null)} onPick={(t) => onPick(picked.date, t)} />
      ) : (
        <>
          {lengths.length > 1 && (
            <SegmentedControl label="레슨 길이" size="sm" className="mb-2" value={String(minutes)}
              onChange={(v) => { setMinutes(Number(v)); setPicked(null); }}
              options={lengths.map((n) => ({ value: String(n), label: `${n}분 레슨` }))} />
          )}
          {data && (
            <p className="mb-2 text-sm text-zinc-500">
              {data.rules.openTime}–{data.rules.closeTime} 사이, {data.rules.lessonMinutes}분 단위로 비어 있는 시간입니다.
            </p>
          )}
          {error && loading ? (
            <ErrorState message={error} onRetry={() => { setError(null); setAttempt((n) => n + 1); }} />
          ) : loading || !data ? (
            <div role="status" aria-label="불러오는 중" className="flex flex-col gap-2">
              {Array.from({ length: 6 }, (_, i) => <Skeleton key={i} className="h-12 w-full" />)}
            </div>
          ) : data.days.every((d) => d.times.length === 0) ? (
            <EmptyState icon="hourglass" title="이 기간에는 빈 시간이 없어요" description="다음 2주를 보거나 다른 레슨 길이를 골라 보세요." />
          ) : (
            <DayList days={data.days} onPick={setPicked} />
          )}
          <div className="mt-6 flex justify-between gap-2">
            <Button variant="secondary" size="sm" disabled={from <= todayKst()} onClick={() => setFrom(addDays(from, -PAGE_DAYS))}>‹ 이전 2주</Button>
            <Button variant="secondary" size="sm" onClick={() => setFrom(addDays(from, PAGE_DAYS))}>다음 2주 ›</Button>
          </div>
        </>
      )}
    </Modal>
  );
}

function DayList({ days, onPick }: { days: DayAvailability[]; onPick: (d: DayAvailability) => void }) {
  return (
    <ul className="-mx-2">
      {days.map((d) => {
        const full = d.times.length === 0;
        return (
          <li key={d.date}>
            <button type="button" disabled={full} onClick={() => onPick(d)}
              className="flex w-full items-center gap-2 rounded-2xl px-2 py-4 text-left transition hover:bg-zinc-50 active:bg-zinc-100 disabled:cursor-default disabled:hover:bg-transparent">
              <span className={cx("min-w-0 flex-1", full && "text-zinc-400")}>
                <span className={cx("block text-[16px] font-semibold",
                  !full && d.weekday === 0 && "text-rose-500", !full && d.weekday === 6 && "text-sky-600")}>
                  {dateLabel(d)}
                </span>
                {d.events.length > 0 && <span className="mt-2 block truncate text-xs text-violet-700">{d.events.join(" · ")}</span>}
              </span>
              {full ? (
                <span className="text-sm font-medium text-zinc-400">마감</span>
              ) : (
                <span className="flex items-center gap-2 text-sm font-semibold text-emerald-700">
                  {d.times.length}개 가능 <span aria-hidden className="text-zinc-300">›</span>
                </span>
              )}
            </button>
          </li>
        );
      })}
    </ul>
  );
}

function TimePicker({ day, onBack, onPick }: { day: DayAvailability; onBack: () => void; onPick: (time: string) => void }) {
  return (
    <div>
      {day.events.length > 0 && (
        <p className="mb-2 rounded-xl bg-violet-50 px-4 py-2 text-sm text-violet-800">이날 일정: {day.events.join(" · ")}</p>
      )}
      <div className="space-y-6">
        {groupByPeriod(day.times).map((g) => (
          <section key={g.label}>
            <h3 className="mb-2 text-[13px] font-semibold text-zinc-500">{g.label} <span className="text-zinc-400">{g.times.length}</span></h3>
            <div className="grid grid-cols-4 gap-2 sm:grid-cols-5">
              {g.times.map((t) => (
                <button key={t} type="button" onClick={() => onPick(t)}
                  className="rounded-xl bg-zinc-100 py-4 text-[15px] font-semibold tabular-nums text-zinc-800 transition hover:bg-emerald-50 hover:text-emerald-700 active:scale-95">
                  {t}
                </button>
              ))}
            </div>
          </section>
        ))}
      </div>
      <p className="mt-6 text-xs text-zinc-500">시간을 누르면 그 시간으로 예약 화면이 열립니다.</p>
      <div className="mt-2">
        <Button variant="secondary" size="sm" onClick={onBack}>‹ 날짜 다시 고르기</Button>
      </div>
    </div>
  );
}
