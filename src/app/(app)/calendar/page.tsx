"use client";
import { useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import { CreateLessonModal, LessonDetailModal } from "@/components/calendar/modals";
import { MonthView, rangeOf, TimeGrid, type View, weekStart } from "@/components/calendar/views";
import { useSession } from "@/components/session";
import { Button, cx, ErrorText } from "@/components/ui";
import { addDays, api, type CalLesson, errorMessage, todayKst, TONE_CLASS, TONE_LABEL, type BlockTone } from "@/lib/client";

const VIEW_LABEL: Record<View, string> = { month: "월", week: "주", day: "일" };

function shift(view: View, anchor: string, dir: number) {
  if (view === "day") return addDays(anchor, dir);
  if (view === "week") return addDays(anchor, 7 * dir);
  const [y, m] = anchor.split("-").map(Number);
  const d = new Date(Date.UTC(y, m - 1 + dir, 1));
  return d.toISOString().slice(0, 10);
}

function title(view: View, anchor: string) {
  const [y, m, d] = anchor.split("-").map(Number);
  if (view === "month") return `${y}년 ${m}월`;
  if (view === "day") return `${y}년 ${m}월 ${d}일`;
  const s = weekStart(anchor);
  const e = addDays(s, 6);
  return `${s.slice(5).replace("-", "/")} – ${e.slice(5).replace("-", "/")}`;
}

function CalendarInner() {
  const { me } = useSession();
  const params = useSearchParams();
  const [view, setView] = useState<View>((params.get("view") as View) || "week");
  const [anchor, setAnchor] = useState(todayKst());
  const [lessons, setLessons] = useState<CalLesson[]>([]);
  const [showCanceled, setShowCanceled] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [creating, setCreating] = useState<{ date: string; time: string } | null>(null);
  const [opened, setOpened] = useState<CalLesson | null>(null);
  const isAcademy = me.role === "ACADEMY";

  const [version, setVersion] = useState(0);
  const load = () => setVersion((v) => v + 1);

  useEffect(() => {
    const { from, to } = rangeOf(view, anchor);
    let alive = true;
    api<CalLesson[]>(`/api/lessons?from=${from}&to=${to}${showCanceled ? "&includeCanceled=1" : ""}`)
      .then((ls) => { if (alive) { setLessons(ls); setError(null); } })
      .catch((e) => alive && setError(errorMessage(e)));
    return () => { alive = false; };
  }, [view, anchor, showCanceled, version]);

  const tones: BlockTone[] = isAcademy ? ["reserved", "completed", "noshow", "paused", "canceled"] : ["mine", "completed", "noshow", "busy"];

  return (
    <>
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <div className="flex items-center gap-1">
          <Button variant="secondary" className="px-2.5" onClick={() => setAnchor(shift(view, anchor, -1))} aria-label="이전">‹</Button>
          <Button variant="secondary" onClick={() => setAnchor(todayKst())}>오늘</Button>
          <Button variant="secondary" className="px-2.5" onClick={() => setAnchor(shift(view, anchor, 1))} aria-label="다음">›</Button>
        </div>
        <h1 className="flex-1 text-lg font-bold">{title(view, anchor)}</h1>
        <div className="flex rounded-lg bg-zinc-200 p-1 text-sm">
          {(["month", "week", "day"] as View[]).map((v) => (
            <button key={v} onClick={() => setView(v)} className={cx("rounded-md px-3 py-1", view === v ? "bg-white font-semibold shadow-sm" : "text-zinc-600")}>
              {VIEW_LABEL[v]}
            </button>
          ))}
        </div>
        <Button onClick={() => setCreating({ date: view === "day" ? anchor : todayKst(), time: "10:00" })}>
          {isAcademy ? "+ 레슨" : "+ 예약"}
        </Button>
      </div>

      <div className="mb-3 flex flex-wrap items-center gap-2 text-xs">
        {tones.map((t) => <span key={t} className={cx("rounded border-l-4 px-2 py-0.5", TONE_CLASS[t])}>{TONE_LABEL[t]}</span>)}
        {isAcademy && (
          <label className="ml-auto flex items-center gap-1 text-zinc-600">
            <input type="checkbox" checked={showCanceled} onChange={(e) => setShowCanceled(e.target.checked)} /> 취소된 레슨 보기
          </label>
        )}
      </div>
      <ErrorText error={error} />

      {view === "month" ? (
        <MonthView anchor={anchor} lessons={lessons} onOpen={setOpened}
          onPickDay={(d) => { setAnchor(d); setView("day"); }} />
      ) : (
        <TimeGrid
          days={view === "day" ? [anchor] : Array.from({ length: 7 }, (_, i) => addDays(weekStart(anchor), i))}
          lessons={lessons}
          onOpen={setOpened}
          onPickSlot={(date, time) => setCreating({ date, time })}
        />
      )}
      <p className="mt-2 text-xs text-zinc-500">빈 시간을 누르면 해당 시각으로 {isAcademy ? "레슨 등록" : "예약"} 화면이 열립니다.</p>

      {creating && (
        <CreateLessonModal key={`${creating.date}T${creating.time}`} initial={creating}
          onClose={() => setCreating(null)} onSaved={() => { setCreating(null); load(); }} />
      )}
      {opened && <LessonDetailModal key={opened._id} lesson={opened} onClose={() => setOpened(null)} onChanged={load} />}
    </>
  );
}

export default function CalendarPage() {
  return (
    <Suspense>
      <CalendarInner />
    </Suspense>
  );
}
