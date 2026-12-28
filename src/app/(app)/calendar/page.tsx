"use client";
import { Icon } from "@/components/icons";
import { useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import { CreateLessonModal, EventModal, LessonDetailModal } from "@/components/calendar/modals";
import { AvailabilityModal } from "@/components/calendar/availability";
import { MiniCalendar } from "@/components/calendar/mini";
import { MonthView, rangeOf, TimeGrid, type View, WeekAgenda, weekStart } from "@/components/calendar/views";
import { useSession } from "@/components/session";
import { useToast } from "@/components/toast";
import { Button, cx, EmptyState, ErrorState, ErrorText, SegmentedControl, Skeleton } from "@/components/ui";
import { addDays, api, type CalEvent, type CalLesson, EVENT_CLASS, errorMessage, todayKst, TONE_CLASS, TONE_LABEL, type BlockTone } from "@/lib/client";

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

/** 휴대폰 맨 위 기간 글자: 짧고 한눈에 읽히게 */
function mobileTitle(view: View, anchor: string) {
  const [y, m, d] = anchor.split("-").map(Number);
  if (view === "month") return `${y}년 ${m}월`;
  if (view === "day") return `${m}월 ${d}일 (${"일월화수목금토"[new Date(Date.UTC(y, m - 1, d)).getUTCDay()]})`;
  const s = weekStart(anchor);
  const e = addDays(s, 6);
  const md = (x: string) => `${Number(x.slice(5, 7))}/${Number(x.slice(8))}`;
  return `${md(s)} – ${md(e)}`;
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
  const [miniOpen, setMiniOpen] = useState(false);
  /** 휴대폰 "⋯" 메뉴 (색 안내, 종일 일정, 취소된 레슨 보기) */
  const [moreOpen, setMoreOpen] = useState(false);
  /** 레슨 가능 시간 찾기 창 */
  const [finding, setFinding] = useState(false);
  const [events, setEvents] = useState<CalEvent[]>([]);
  /** 새 종일 일정(기간만 있음) 또는 열어 본 기존 일정 */
  const [eventOpen, setEventOpen] = useState<{ event?: CalEvent; startDate: string; endDate: string } | null>(null);
  const isAcademy = me.role === "ACADEMY";
  const toast = useToast();

  const [version, setVersion] = useState(0);
  /** 마지막으로 다 불러온 보기·날짜. 처음 불러오기 전에는 null이라 스켈레톤을 그린다. */
  const [loaded, setLoaded] = useState<string | null>(null);
  const load = () => setVersion((v) => v + 1);

  useEffect(() => {
    const { from, to } = rangeOf(view, anchor);
    let alive = true;
    Promise.all([
      api<CalLesson[]>(`/api/lessons?from=${from}&to=${to}${showCanceled ? "&includeCanceled=1" : ""}`),
      api<CalEvent[]>(`/api/events?from=${from}&to=${to}`),
    ])
      .then(([ls, es]) => { if (alive) { setLessons(ls); setEvents(es); setError(null); setLoaded(`${view}:${anchor}`); } })
      .catch((e) => alive && setError(errorMessage(e)));
    return () => { alive = false; };
  }, [view, anchor, showCanceled, version]);

  /** 업체 계정은 아직 아무도 완료·노쇼 처리되지 않은 레슨만 끌어서 옮길 수 있다 (서버도 같은 규칙으로 막는다). */
  const canDrag = (l: CalLesson) => isAcademy && !l.busy && l.status !== "CANCELED"
    && (l.participants ?? []).every((p) => p.status === "RESERVED" || p.status === "CANCELED");

  /** 놓자마자 새 자리에 그리고, 서버가 거절하면 원래 자리로 되돌린 뒤 이유를 보여 준다. */
  async function moveLesson(l: CalLesson, date: string, time: string) {
    const startAt = new Date(`${date}T${time}:00+09:00`);
    const endAt = new Date(startAt.getTime() + (new Date(l.endAt).getTime() - new Date(l.startAt).getTime()));
    setLessons((ls) => ls.map((x) => (x._id === l._id ? { ...x, startAt: startAt.toISOString(), endAt: endAt.toISOString() } : x)));
    try {
      await api(`/api/lessons/${l._id}`, { method: "PATCH", json: { date, time } });
      setError(null);
      toast(`${Number(date.slice(5, 7))}월 ${Number(date.slice(8))}일 ${time}으로 옮겼습니다`);
    } catch (e) {
      setError(`옮기지 못했습니다: ${errorMessage(e)}`);
      toast.error("옮기지 못했습니다");
    } finally {
      load();
    }
  }

  /**
   * 가능 시간을 찾을 레슨 길이. 업체는 모든 길이 중에서 고르고, 회원은 자기 쿠폰 길이만 고른다.
   * 회원 기본값은 예약 때 먼저 쓰일 쿠폰(결제일이 가장 빠른 것)의 길이다. me.products는 결제일 최신순이다.
   */
  const myCoupons = (me.products ?? []).filter((p) => p.type === "COUPON" && p.status === "ACTIVE" && p.available > 0);
  const availabilityLengths = isAcademy || myCoupons.length === 0
    ? { lengths: me.rules.lessonLengths, defaultMinutes: me.rules.lessonMinutes }
    : {
      lengths: [...new Set(myCoupons.map((p) => p.lessonMinutes))].sort((a, b) => a - b),
      defaultMinutes: myCoupons[myCoupons.length - 1].lessonMinutes,
    };

  const openEvent = (event: CalEvent) => setEventOpen({ event, startDate: event.startDate, endDate: event.endDate });

  const tones: BlockTone[] = isAcademy ? ["reserved", "completed", "noshow", "paused", "canceled"] : ["mine", "completed", "noshow", "busy"];

  return (
    <div className="lg:grid lg:grid-cols-[15rem_minmax(0,1fr)] lg:items-start lg:gap-6">
      {/* 넓은 화면은 왼쪽에 늘 두고, 좁은 화면은 제목 옆 버튼으로 펼친다. */}
      <aside className="hidden lg:sticky lg:top-4 lg:block">
        <MiniCalendar selected={anchor} onPick={setAnchor} />
      </aside>
      <div className="min-w-0">
      {/*
        휴대폰 조작 줄: 두 줄로 줄인다.
        1줄 기간(누르면 미니 달력) · ‹ › · ⋯ / 2줄 월·주·일 · 오늘 · 가능 시간 · +
      */}
      <div className="mb-6 flex flex-col gap-2 sm:hidden">
        <div className="flex items-center gap-2">
          <button type="button" onClick={() => setMiniOpen(!miniOpen)} aria-expanded={miniOpen} aria-label="미니 달력 열기"
            className="flex min-h-12 min-w-0 flex-1 items-center gap-1 pl-4 text-left text-[18px] font-bold tracking-tight">
            <span className="truncate">{mobileTitle(view, anchor)}</span>
            <span aria-hidden className={cx("text-sm text-zinc-400 transition", miniOpen && "rotate-180")}>▾</span>
          </button>
          <Button variant="secondary" size="icon" className="px-0" onClick={() => setAnchor(shift(view, anchor, -1))} aria-label="이전">‹</Button>
          <Button variant="secondary" size="icon" className="px-0" onClick={() => setAnchor(shift(view, anchor, 1))} aria-label="다음">›</Button>
          <Button variant="ghost" size="icon" className="px-0" aria-label="더보기" aria-expanded={moreOpen} onClick={() => setMoreOpen(!moreOpen)}>⋯</Button>
        </div>
        <div className="flex items-center gap-2">
          <SegmentedControl label="보기" size="sm" className="min-w-0 flex-1" value={view} onChange={setView}
            options={(["month", "week", "day"] as View[]).map((v) => ({ value: v, label: VIEW_LABEL[v] }))} />
          <Button variant="secondary" size="sm" className="px-2" onClick={() => setAnchor(todayKst())}>오늘</Button>
          <Button variant="secondary" size="sm" className="px-2" onClick={() => setFinding(true)}>가능 시간</Button>
          <Button size="icon" className="px-0 text-xl" aria-label={isAcademy ? "레슨 등록" : "예약"}
            onClick={() => setCreating({ date: view === "month" ? todayKst() : anchor, time: "10:00" })}>+</Button>
        </div>
        {moreOpen && (
          <div className="flex flex-col gap-4 rounded-3xl bg-white p-4">
            <div className="flex flex-wrap gap-2 text-xs">
              {tones.map((t) => <span key={t} className={cx("flex h-6 items-center rounded border-l-4 px-2", TONE_CLASS[t])}>{TONE_LABEL[t]}</span>)}
              <span className={cx("flex h-6 items-center rounded px-2", EVENT_CLASS)}>종일 일정</span>
            </div>
            {isAcademy && (
              <div className="flex items-center justify-between gap-2">
                <label className="flex min-h-12 items-center gap-2 text-sm text-zinc-600">
                  <input type="checkbox" checked={showCanceled} onChange={(e) => setShowCanceled(e.target.checked)} /> 취소된 레슨 보기
                </label>
                <Button variant="secondary" size="sm" onClick={() => { const d = view === "month" ? todayKst() : anchor; setEventOpen({ startDate: d, endDate: d }); setMoreOpen(false); }}>
                  + 종일 일정
                </Button>
              </div>
            )}
          </div>
        )}
      </div>

      {/* 조작 버튼 줄과 달력(색 안내 + 달력)은 다른 묶음이라 24를 띄운다. */}
      <div className="mb-6 hidden flex-wrap items-center gap-2 sm:flex">
        <div className="flex items-center gap-2">
          <Button variant="secondary" size="icon" onClick={() => setAnchor(shift(view, anchor, -1))} aria-label="이전">‹</Button>
          <Button variant="secondary" onClick={() => setAnchor(todayKst())}>오늘</Button>
          <Button variant="secondary" size="icon" onClick={() => setAnchor(shift(view, anchor, 1))} aria-label="다음">›</Button>
        </div>
        <h1 className="flex flex-1 items-center gap-2 text-[22px] font-bold tracking-tight">
          {/* 좁은 화면에서는 기간 글자 대신 미니 달력 버튼만 둔다. */}
          <span className="hidden lg:inline">{title(view, anchor)}</span>
          <button type="button" onClick={() => setMiniOpen(!miniOpen)} aria-expanded={miniOpen}
            aria-label={`미니 달력 열기 (${title(view, anchor)})`}
            className={cx("inline-flex h-12 shrink-0 items-center whitespace-nowrap rounded-full border px-4 text-sm font-medium lg:hidden",
              miniOpen ? "border-emerald-600 bg-emerald-600 text-white" : "border-zinc-200 bg-white text-zinc-700")}>
            <Icon name="calendar" size={18} className="mr-2" />미니달력
          </button>
          <button type="button" onClick={() => setFinding(true)}
            className="inline-flex h-12 shrink-0 items-center whitespace-nowrap rounded-full border border-emerald-600 bg-white px-4 text-sm font-semibold tracking-normal text-emerald-700 lg:hidden">
            가능 시간
          </button>
        </h1>
        <SegmentedControl label="보기" size="sm" className="w-40" value={view} onChange={setView}
          options={(["month", "week", "day"] as View[]).map((v) => ({ value: v, label: VIEW_LABEL[v] }))} />
        <Button onClick={() => setCreating({ date: view === "day" ? anchor : todayKst(), time: "10:00" })}>
          {isAcademy ? "+ 레슨" : "+ 예약"}
        </Button>
        {/* 넓은 화면은 버튼 줄에, 휴대폰은 제목 옆 작은 버튼으로 둔다 (휴대폰 버튼 줄이 넘치지 않게). */}
        <span className="hidden lg:contents">
          <Button variant="secondary" onClick={() => setFinding(true)}>가능 시간</Button>
        </span>
        {isAcademy && (
          <Button variant="secondary" onClick={() => { const d = view === "day" ? anchor : todayKst(); setEventOpen({ startDate: d, endDate: d }); }}>
            + 종일
          </Button>
        )}
      </div>

      {miniOpen && (
        <div className="mb-2 max-w-xs lg:hidden">
          <MiniCalendar selected={anchor} onPick={(d) => { setAnchor(d); setMiniOpen(false); }} />
        </div>
      )}

      <div className="mb-2 hidden flex-wrap items-center gap-2 text-xs sm:flex">
        {/* 색 안내는 버튼이 아니라 이름표다. 높이는 패딩 대신 h-6으로 정한다. */}
        {tones.map((t) => <span key={t} className={cx("flex h-6 items-center rounded border-l-4 px-2", TONE_CLASS[t])}>{TONE_LABEL[t]}</span>)}
        <span className={cx("flex h-6 items-center rounded px-2", EVENT_CLASS)}>종일 일정</span>
        {isAcademy && (
          <label className="ml-auto flex min-h-12 items-center gap-2 text-zinc-600">
            <input type="checkbox" checked={showCanceled} onChange={(e) => setShowCanceled(e.target.checked)} /> 취소된 레슨 보기
          </label>
        )}
      </div>
      {loaded === null && error ? (
        <ErrorState message={error} onRetry={load} />
      ) : loaded === null ? (
        <CalendarSkeleton />
      ) : view === "month" ? (
        <MonthView anchor={anchor} lessons={lessons} events={events} onOpen={setOpened} onOpenEvent={openEvent}
          onPickDay={(d) => { setAnchor(d); setView("day"); }}
          onCreateRange={isAcademy ? (startDate, endDate) => setEventOpen({ startDate, endDate }) : undefined} />
      ) : view === "week" ? (
        <>
          {/* 휴대폰은 날짜별 목록, 넓은 화면은 7칸 시간표 */}
          <div className="sm:hidden">
            <WeekAgenda days={Array.from({ length: 7 }, (_, i) => addDays(weekStart(anchor), i))}
              lessons={lessons} events={events} onOpen={setOpened} onOpenEvent={openEvent}
              onPickDay={(d) => { setAnchor(d); setView("day"); }}
              onCreate={isAcademy ? (d) => setCreating({ date: d, time: "10:00" }) : undefined} />
          </div>
          <div className="hidden sm:block">
            <TimeGrid days={Array.from({ length: 7 }, (_, i) => addDays(weekStart(anchor), i))}
              lessons={lessons} events={events} onOpen={setOpened} onOpenEvent={openEvent}
              canDrag={canDrag} onMove={moveLesson} nowLine={false}
              onPickSlot={(date, time) => setCreating({ date, time })} />
          </div>
        </>
      ) : (
        <TimeGrid
          days={[anchor]}
          lessons={lessons}
          events={events}
          onOpen={setOpened}
          onOpenEvent={openEvent}
          canDrag={canDrag}
          onMove={moveLesson}
          nowLine
          onPickSlot={(date, time) => setCreating({ date, time })}
        />
      )}
      {loaded !== null && <ErrorText error={error} />}
      {loaded === `${view}:${anchor}` && lessons.length === 0 && events.length === 0 && (
        <EmptyState icon="calendar" title="이 기간에는 잡힌 일정이 없어요"
          description={isAcademy ? "빈 시간을 누르거나 [가능 시간]에서 레슨을 잡으세요." : "[가능 시간]에서 비어 있는 시간을 찾아 예약하세요."}
          action={<Button variant="secondary" size="sm" onClick={() => setFinding(true)}>가능 시간 보기</Button>} />
      )}
      <p className={cx("mt-2 px-4 text-xs text-zinc-500", view === "week" && "hidden sm:block")}>
        {view === "month"
          ? <>날짜를 누르면 그날 일정으로 이동합니다.{isAcademy && " 날짜를 누른 채 끝날까지 끌면 종일 일정이 만들어집니다 (휴대폰은 길게 누른 뒤 끌기)."}</>
          : <>빈 시간을 누르면 해당 시각으로 {isAcademy ? "레슨 등록" : "예약"} 화면이 열립니다.
            {isAcademy && " 레슨 블록을 끌어 다른 날·시간에 놓으면 옮겨집니다 (30분 단위, 휴대폰은 길게 누른 뒤 끌기)."}</>}
      </p>

      {creating && (
        <CreateLessonModal key={`${creating.date}T${creating.time}`} initial={creating}
          onClose={() => setCreating(null)} onSaved={() => { setCreating(null); load(); }} />
      )}
      {finding && (
        <AvailabilityModal {...availabilityLengths} onClose={() => setFinding(false)}
          onPick={(date, time) => { setFinding(false); setCreating({ date, time }); }} />
      )}
      {eventOpen && (
        <EventModal key={eventOpen.event?._id ?? `${eventOpen.startDate}~${eventOpen.endDate}`}
          event={eventOpen.event} initial={eventOpen}
          onClose={() => setEventOpen(null)} onSaved={() => { setEventOpen(null); load(); }} />
      )}
      {opened && <LessonDetailModal key={opened._id} lesson={opened} onClose={() => setOpened(null)} onChanged={load} />}
      </div>
    </div>
  );
}

/** 처음 불러오는 동안: 달력 카드 자리 (머리 줄 + 칸 6줄) */
function CalendarSkeleton() {
  return (
    <div role="status" aria-label="불러오는 중" className="flex flex-col gap-2 rounded-3xl bg-white p-4">
      <Skeleton className="h-8 w-24" />
      <Skeleton className="h-6 w-full" />
      {Array.from({ length: 6 }, (_, i) => <Skeleton key={i} className="h-16 w-full" />)}
    </div>
  );
}

export default function CalendarPage() {
  return (
    <Suspense>
      <CalendarInner />
    </Suspense>
  );
}
