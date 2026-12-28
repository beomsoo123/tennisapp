"use client";
import { useEffect, useState } from "react";
import { AvailabilityModal } from "@/components/calendar/availability";
import { CancelDecisionButtons, type CancelDecision, DECISION_DONE, DesiredSlot, slotLabel } from "@/components/cancelRequest";
import { useSession } from "@/components/session";
import { useToast } from "@/components/toast";
import { Badge, Button, cx, ErrorText, Field, Input, Modal, Select, Textarea } from "@/components/ui";
import {
  api, type CalEvent, type CalLesson, type CalParticipant, errorMessage, kstDate, kstTime, PARTICIPANT_LABEL, WEEKDAYS, weekday,
} from "@/lib/client";

interface MemberRow { _id: string; name: string; phone: string; remaining: number; available: number; paused: boolean }
interface Coach { _id: string; name: string; status: string }

function useCoaches() {
  const { me } = useSession();
  const [coaches, setCoaches] = useState<{ _id: string; name: string }[]>(me.coaches ?? []);
  useEffect(() => {
    if (me.role !== "ACADEMY") return;
    api<Coach[]>("/api/coaches").then((cs) => setCoaches(cs.filter((c) => c.status === "ACTIVE")));
  }, [me.role]);
  return coaches;
}

function MemberPicker({ selected, onChange, exclude = [] }: {
  selected: MemberRow[]; onChange: (m: MemberRow[]) => void; exclude?: string[];
}) {
  const [q, setQ] = useState("");
  const [rows, setRows] = useState<MemberRow[]>([]);
  useEffect(() => {
    const t = setTimeout(() => {
      api<{ items: MemberRow[] }>(`/api/members?limit=20&q=${encodeURIComponent(q)}`).then((r) => setRows(r.items));
    }, 200);
    return () => clearTimeout(t);
  }, [q]);
  const chosen = new Set(selected.map((m) => m._id));
  return (
    <div>
      {selected.length > 0 && (
        <div className="mb-2 flex flex-wrap gap-2">
          {selected.map((m) => (
            <button key={m._id} type="button" onClick={() => onChange(selected.filter((x) => x._id !== m._id))}
              className="rounded-full bg-emerald-100 px-4 py-2 text-xs text-emerald-900">{m.name} ✕</button>
          ))}
        </div>
      )}
      <Input placeholder="이름 또는 연락처 검색" value={q} onChange={(e) => setQ(e.target.value)} />
      <ul className="mt-2 max-h-40 overflow-y-auto rounded-2xl border border-zinc-100">
        {rows.filter((r) => !exclude.includes(r._id)).map((r) => (
          <li key={r._id}>
            <button type="button" disabled={chosen.has(r._id)}
              onClick={() => onChange([...selected, r])}
              className="flex w-full items-center justify-between px-4 py-2 text-left text-sm hover:bg-zinc-50 disabled:opacity-40">
              <span>{r.name} <span className="text-xs text-zinc-500">{r.phone}</span></span>
              <span className="flex gap-2">
                {r.paused && <Badge tone="amber">정지</Badge>}
                <Badge tone={r.available > 0 ? "green" : "rose"}>예약 가능 {r.available}</Badge>
              </span>
            </button>
          </li>
        ))}
        {rows.length === 0 && <li className="px-4 py-2 text-sm text-zinc-500">회원이 없습니다.</li>}
      </ul>
    </div>
  );
}

/**
 * 열 때마다 key로 새로 마운트되므로 초기값은 props에서 바로 가져온다.
 * initial.memberProductId: 회원이 "내 수강권"에서 고른 수강권으로 미리 채운다.
 */
export function CreateLessonModal({ onClose, onSaved, initial }: {
  onClose: () => void; onSaved: () => void; initial: { date: string; time: string; memberProductId?: string };
}) {
  const { me, reload } = useSession();
  const toast = useToast();
  const coaches = useCoaches();
  const [date, setDate] = useState(initial.date);
  const [time, setTime] = useState(initial.time);
  const [picked, setPicked] = useState("");
  const coachId = picked || coaches[0]?._id || "";
  const setCoachId = setPicked;
  const [members, setMembers] = useState<MemberRow[]>([]);
  const [productId, setProductId] = useState(initial.memberProductId ?? "");
  const [memo, setMemo] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const isMember = me.role === "MEMBER";
  const coupons = (me.products ?? []).filter((p) => p.type === "COUPON" && p.status === "ACTIVE" && p.available > 0);


  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const participants = isMember
        ? [{ memberId: me.member!._id, ...(productId ? { memberProductId: productId } : {}) }]
        : members.map((m) => ({ memberId: m._id }));
      await api("/api/lessons", { method: "POST", json: { date, time, coachId, participants, memo } });
      setMembers([]);
      setMemo("");
      if (isMember) await reload();
      toast(isMember ? "예약했습니다" : "레슨을 등록했습니다");
      onSaved();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal open onClose={onClose} title={isMember ? "레슨 예약" : "레슨 등록"}>
      <form onSubmit={submit} className="space-y-6">
        <div className="grid grid-cols-2 gap-6">
          <Field label="날짜"><Input type="date" required value={date} onChange={(e) => setDate(e.target.value)} /></Field>
          <Field label="시작 시각" hint={isMember
            ? `10분 단위 · ${(coupons.find((p) => p._id === productId) ?? coupons[coupons.length - 1])?.lessonMinutes ?? me.rules.lessonMinutes}분 레슨`
            : "10분 단위 · 길이는 수강권에 따라 정해집니다 (단체는 긴 쪽)"}>
            <Input type="time" step={600} required value={time} onChange={(e) => setTime(e.target.value)} />
          </Field>
        </div>
        <Field label="담당 선생님">
          <Select required value={coachId} onChange={(e) => setCoachId(e.target.value)}>
            {coaches.length === 0 && <option value="">등록된 선생님이 없습니다</option>}
            {coaches.map((c) => <option key={c._id} value={c._id}>{c.name}</option>)}
          </Select>
        </Field>
        {isMember ? (
          <Field label="사용할 수강권" hint="비워 두면 결제일이 빠른 쿠폰형부터 씁니다">
            <Select value={productId} onChange={(e) => setProductId(e.target.value)}>
              <option value="">자동 선택</option>
              {coupons.map((p) => <option key={p._id} value={p._id}>{p.productName} (예약 가능 {p.available})</option>)}
            </Select>
          </Field>
        ) : (
          <Field label="참여 회원" hint="여러 명을 고르면 단체 레슨이 됩니다. 수강권은 결제일이 빠른 것부터 씁니다.">
            <MemberPicker selected={members} onChange={setMembers} />
          </Field>
        )}
        {!isMember && <Field label="메모"><Textarea value={memo} onChange={(e) => setMemo(e.target.value)} /></Field>}
        {isMember && coupons.length === 0 && <ErrorText error="예약할 수 있는 쿠폰형 수강권이 없습니다." />}
        <ErrorText error={error} />
        <div className="flex justify-end gap-2 pt-2">
          <Button type="button" variant="secondary" onClick={onClose}>닫기</Button>
          <Button type="submit" disabled={busy || (!isMember && members.length === 0) || (isMember && coupons.length === 0)}>
            {busy ? "저장 중…" : isMember ? "예약" : "등록"}
          </Button>
        </div>
      </form>
    </Modal>
  );
}

/** 레슨마다 key로 새로 마운트된다. */
export function LessonDetailModal({ lesson, onClose, onChanged }: {
  lesson: CalLesson; onClose: () => void; onChanged: () => void;
}) {
  const { me, reload } = useSession();
  const coaches = useCoaches();
  const [data, setData] = useState<CalLesson>(lesson);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [editing, setEditing] = useState(false);
  const [edit, setEdit] = useState({
    date: kstDate(lesson.startAt), time: kstTime(lesson.startAt), coachId: lesson.coach?._id ?? "", memo: lesson.memo ?? "",
  });
  const [adding, setAdding] = useState<MemberRow[]>([]);
  const isAcademy = me.role === "ACADEMY";
  const toast = useToast();
  /** 창을 연 시각. 이미 시작한 레슨이면 취소 신청 버튼을 숨긴다 (서버도 막는다). */
  const [openedAt] = useState(() => Date.now());

  /** 요청을 보내고 결과를 반영한다. 성공하면 true. */
  async function run(fn: () => Promise<CalLesson | void>, done: string): Promise<boolean> {
    setBusy(true);
    setError(null);
    try {
      const next = await fn();
      if (next) setData(next);
      if (!isAcademy) await reload();
      onChanged();
      toast(done);
      return true;
    } catch (err) {
      setError(errorMessage(err));
      return false;
    } finally {
      setBusy(false);
    }
  }

  const STATUS_DONE: Record<string, string> = {
    COMPLETED: "완료 처리했습니다", NO_SHOW: "노쇼 처리했습니다", CANCELED: "예약을 취소했습니다",
  };
  /** 업체: 회원의 취소 신청 승인·거절 */
  const decide = (pid: string, decision: CancelDecision) =>
    run(() => api<CalLesson>(`/api/lessons/${data._id}/participants/${pid}/cancel-request`, { method: "PATCH", json: { decision } }),
      DECISION_DONE[decision]);
  const setStatus = (pid: string, status: string) =>
    run(() => api<CalLesson>(`/api/lessons/${data._id}/participants/${pid}`, { method: "PATCH", json: { status } }), STATUS_DONE[status]);

  const date = kstDate(data.startAt);
  const live = (data.participants ?? []).filter((p) => p.status !== "CANCELED");
  const canCancelLesson = isAcademy && data.status !== "CANCELED" && live.every((p) => p.status === "RESERVED");

  return (
    <Modal open onClose={onClose} title="레슨 상세">
      <div className="space-y-6">
        <div className="rounded-2xl bg-zinc-50 p-4 text-[15px]">
          <p className="font-semibold">{date} ({WEEKDAYS[weekday(date)]}) {kstTime(data.startAt)}–{kstTime(data.endAt)}</p>
          <p className="text-zinc-600">선생님: {data.coach?.name}{data.groupSize && data.groupSize > 1 ? ` · 단체 ${data.groupSize}명` : ""}</p>
          {data.memo && <p className="mt-2 whitespace-pre-wrap text-zinc-600">{data.memo}</p>}
          {data.status === "CANCELED" && <Badge tone="rose">취소된 레슨</Badge>}
        </div>

        <ul className="divide-y divide-zinc-100 rounded-2xl border border-zinc-100">
          {(data.participants ?? []).map((p) => (
            <li key={p._id} className="flex flex-wrap items-center gap-2 px-4 py-2 text-sm">
              <div className="min-w-0 flex-1">
                <p className={cx("font-medium", p.status === "CANCELED" && "text-zinc-400 line-through")}>{p.memberName}</p>
                <p className="text-xs text-zinc-500">{p.productName}{p.pausedOnDate && " · 휴회 기간"}</p>
              </div>
              <Badge tone={p.status === "COMPLETED" ? "green" : p.status === "NO_SHOW" ? "rose" : p.status === "CANCELED" ? "zinc" : "sky"}>
                {PARTICIPANT_LABEL[p.status]}
              </Badge>
              {isAcademy && p.status !== "CANCELED" && (
                <div className="flex gap-2">
                  {p.status !== "COMPLETED" && <Button variant="secondary" size="sm" disabled={busy} onClick={() => setStatus(p._id, "COMPLETED")}>완료</Button>}
                  {p.status !== "NO_SHOW" && <Button variant="secondary" size="sm" disabled={busy} onClick={() => setStatus(p._id, "NO_SHOW")}>노쇼</Button>}
                  {p.status === "RESERVED" && <Button variant="danger" size="sm" disabled={busy} onClick={() => setStatus(p._id, "CANCELED")}>취소</Button>}
                </div>
              )}
              {p.cancelRequest?.status === "PENDING" && p.status === "RESERVED" && <Badge tone="amber">{p.cancelRequest.desiredStartAt ? "변경 신청 중" : "취소 신청 중"}</Badge>}
              {isAcademy && p.status === "RESERVED" && p.cancelRequest?.status === "PENDING" && (
                <div className="flex w-full flex-col gap-2 rounded-xl bg-amber-50 p-4">
                  <p className="text-xs font-medium text-amber-800">회원 {p.cancelRequest.desiredStartAt ? "변경" : "취소"} 신청 · {formatRequestedAt(p.cancelRequest.requestedAt)}</p>
                  <p className="whitespace-pre-wrap text-[15px] text-zinc-800">{p.cancelRequest.reason}</p>
                  <DesiredSlot iso={p.cancelRequest.desiredStartAt} />
                  <CancelDecisionButtons memberName={p.memberName} desiredStartAt={p.cancelRequest.desiredStartAt} busy={busy}
                    onDecide={(d) => decide(p._id, d)} />
                </div>
              )}
              {!isAcademy && p.status === "RESERVED" && (
                <MemberCancelRequest participant={p} disabled={busy} started={new Date(data.startAt).getTime() <= openedAt}
                  minutes={Math.round((new Date(data.endAt).getTime() - new Date(data.startAt).getTime()) / 60_000)}
                  currentStartAt={data.startAt}
                  onSubmit={(body) => run(() => api<CalLesson>(`/api/lessons/${data._id}/participants/${p._id}/cancel-request`,
                    { method: "POST", json: body }), "신청을 보냈습니다. 아카데미에서 확인하면 반영됩니다.")} />
              )}
            </li>
          ))}
        </ul>
        {isAcademy && <p className="text-xs text-zinc-500">완료·노쇼는 1회 차감됩니다. 차감 후 정정은 회원 상세의 수동 조정을 사용하세요.</p>}

        {isAcademy && data.status !== "CANCELED" && (
          <>
            {editing ? (
              <div className="space-y-6 rounded-2xl bg-zinc-50 p-4">
                <div className="grid grid-cols-2 gap-6">
                  <Field label="날짜"><Input type="date" value={edit.date} onChange={(e) => setEdit({ ...edit, date: e.target.value })} /></Field>
                  <Field label="시각"><Input type="time" step={600} value={edit.time} onChange={(e) => setEdit({ ...edit, time: e.target.value })} /></Field>
                </div>
                <Field label="선생님">
                  <Select value={edit.coachId} onChange={(e) => setEdit({ ...edit, coachId: e.target.value })}>
                    {coaches.map((c) => <option key={c._id} value={c._id}>{c.name}</option>)}
                  </Select>
                </Field>
                <Field label="메모"><Textarea value={edit.memo} onChange={(e) => setEdit({ ...edit, memo: e.target.value })} /></Field>
                <Field label="회원 추가 (단체)">
                  <MemberPicker selected={adding} onChange={setAdding} exclude={live.map((p) => p.memberId)} />
                </Field>
                <div className="flex justify-end gap-2">
                  <Button variant="secondary" onClick={() => setEditing(false)}>취소</Button>
                  <Button disabled={busy} onClick={() => run(async () => {
                    const body: Record<string, unknown> = { coachId: edit.coachId, memo: edit.memo };
                    if (edit.date !== date || edit.time !== kstTime(data.startAt)) Object.assign(body, { date: edit.date, time: edit.time });
                    if (adding.length) body.addParticipants = adding.map((m) => ({ memberId: m._id }));
                    const next = await api<CalLesson>(`/api/lessons/${data._id}`, { method: "PATCH", json: body });
                    setEditing(false);
                    setAdding([]);
                    return next;
                  }, "저장했습니다")}>저장</Button>
                </div>
              </div>
            ) : (
              <div className="flex flex-wrap justify-end gap-2">
                <Button variant="secondary" onClick={() => setEditing(true)}>수정 / 회원 추가</Button>
                {canCancelLesson && (
                  <Button variant="danger" disabled={busy} onClick={() => confirm("레슨 전체를 취소할까요?") &&
                    run(() => api<CalLesson>(`/api/lessons/${data._id}`, { method: "PATCH", json: { status: "CANCELED" } }), "레슨을 취소했습니다")}>
                    레슨 취소
                  </Button>
                )}
              </div>
            )}
          </>
        )}
        <ErrorText error={error} />
      </div>
    </Modal>
  );
}

/** 신청 시각을 "1월 10일 14:05"처럼 짧게 */
function formatRequestedAt(iso: string) {
  const d = kstDate(iso);
  return `${Number(d.slice(5, 7))}월 ${Number(d.slice(8, 10))}일 ${kstTime(iso)}`;
}

/**
 * 회원: 예약 취소·변경 신청. 정기형·쿠폰형 모두 신청할 수 있고, 바로 바뀌지 않는다.
 * 사유(필수)와 바꾸고 싶은 날짜·시각(선택, 가능 시간에서 고른다)을 보내면, 업체가 보고
 * 변경 승인(그 시각으로 자동 이동) · 취소만(회원과 다시 날짜를 잡음) · 거절 중 하나로 처리한다.
 */
function MemberCancelRequest({ participant, disabled, started, minutes, currentStartAt, onSubmit }: {
  participant: CalParticipant; disabled: boolean; started: boolean; minutes: number; currentStartAt: string;
  onSubmit: (body: { reason: string; desiredDate?: string; desiredTime?: string }) => Promise<boolean>;
}) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [desired, setDesired] = useState<{ date: string; time: string } | null>(null);
  const [finding, setFinding] = useState(false);
  const req = participant.cancelRequest;

  if (req?.status === "PENDING") {
    return (
      <div className="flex w-full flex-col gap-2 rounded-xl bg-amber-50 p-4">
        <p className="text-sm font-semibold text-amber-800">{req.desiredStartAt ? "변경 신청을 보냈어요" : "취소 신청을 보냈어요"}</p>
        <p className="text-xs text-amber-800">
          {req.desiredStartAt
            ? `아카데미에서 확인하면 ${slotLabel(req.desiredStartAt)}로 바뀝니다. 그 시간이 안 되면 취소된 뒤 아카데미에서 연락드려요.`
            : "아카데미에서 확인하면 취소됩니다. 그 전까지 예약은 그대로 있어요."}
        </p>
        <p className="whitespace-pre-wrap text-sm text-zinc-700">사유: {req.reason}</p>
      </div>
    );
  }
  if (started) return null;
  if (!open) {
    return (
      <div className="flex w-full flex-col gap-2">
        {req?.status === "REJECTED" && (
          <p className="rounded-xl bg-zinc-50 p-4 text-xs text-zinc-600">지난 신청은 아카데미에서 받아들이지 않았어요. 필요하면 다시 신청할 수 있어요.</p>
        )}
        <Button variant="secondary" disabled={disabled} onClick={() => setOpen(true)}>예약 변경·취소 신청</Button>
      </div>
    );
  }
  const close = () => { setOpen(false); setReason(""); setDesired(null); };
  return (
    <>
    <form className="flex w-full flex-col gap-6 rounded-xl bg-zinc-50 p-4"
      onSubmit={(e) => {
        e.preventDefault();
        if (!reason.trim()) return;
        onSubmit({ reason: reason.trim(), ...(desired ? { desiredDate: desired.date, desiredTime: desired.time } : {}) })
          .then((ok) => ok && close());
      }}>
      <div className="flex flex-col gap-2">
        <p className="text-sm font-semibold">아카데미에 변경·취소를 신청합니다</p>
        <p className="text-xs text-zinc-500">바로 바뀌지 않고, 아카데미에서 확인한 뒤 반영됩니다.</p>
      </div>
      <Field label="취소 사유">
        <Textarea autoFocus required maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)}
          placeholder="예) 출장이 잡혀서 이날은 못 갈 것 같아요" />
      </Field>
      <div className="flex flex-col gap-2">
        <p className="text-[13px] font-medium text-zinc-600">바꾸고 싶은 날짜 <span className="font-normal text-zinc-500">(선택)</span></p>
        {desired ? (
          <div className="flex items-center gap-2 rounded-xl bg-white p-4">
            <p className="flex-1 text-[15px] font-semibold">{slotLabel(`${desired.date}T${desired.time}:00+09:00`)}</p>
            <Button type="button" variant="ghost" size="sm" onClick={() => setFinding(true)}>다시 고르기</Button>
            <Button type="button" variant="ghost" size="sm" onClick={() => setDesired(null)}>지우기</Button>
          </div>
        ) : (
          <Button type="button" variant="secondary" onClick={() => setFinding(true)}>가능한 시간에서 고르기</Button>
        )}
        <p className="text-xs text-zinc-500">
          {desired
            ? "아카데미가 확인하면 이 시간으로 자동으로 바뀝니다. 안 되면 취소된 뒤 아카데미와 다시 날짜를 잡아요."
            : "고르지 않으면 취소만 신청하고, 날짜는 아카데미와 다시 잡아요."}
        </p>
      </div>
      <div className="flex justify-end gap-2">
        <Button type="button" variant="ghost" onClick={close}>닫기</Button>
        <Button type="submit" variant={desired ? "primary" : "danger"} disabled={disabled || !reason.trim()}>
          {desired ? "변경 신청 보내기" : "취소 신청 보내기"}
        </Button>
      </div>
    </form>
      {finding && (
        <AvailabilityModal lengths={[minutes]} defaultMinutes={minutes} title="바꿀 시간 고르기"
          onClose={() => setFinding(false)}
          onPick={(date, time) => {
            setFinding(false);
            // 지금 예약과 같은 시각은 고를 필요가 없다
            if (`${date}T${time}` !== `${kstDate(currentStartAt)}T${kstTime(currentStartAt)}`) setDesired({ date, time });
          }} />
      )}
    </>
  );
}

/**
 * 종일 일정 만들기·보기·고치기. event가 있으면 기존 일정, 없으면 initial 기간으로 새로 만든다.
 * 회원 계정은 내용만 본다. 열 때마다 key로 새로 마운트된다.
 */
export function EventModal({ event, initial, onClose, onSaved }: {
  event?: CalEvent; initial?: { startDate: string; endDate: string }; onClose: () => void; onSaved: () => void;
}) {
  const { me } = useSession();
  const toast = useToast();
  const canEdit = me.role === "ACADEMY";
  const [form, setForm] = useState({
    title: event?.title ?? "",
    startDate: event?.startDate ?? initial?.startDate ?? "",
    endDate: event?.endDate ?? initial?.endDate ?? "",
    memo: event?.memo ?? "",
  });
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function run(fn: () => Promise<unknown>, done: string) {
    setBusy(true);
    setError(null);
    try {
      await fn();
      toast(done);
      onSaved();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  const range = (s: string, e: string) => {
    const days = Math.round((Date.parse(`${e}T00:00:00Z`) - Date.parse(`${s}T00:00:00Z`)) / 86_400_000) + 1;
    const label = (d: string) => `${Number(d.slice(5, 7))}월 ${Number(d.slice(8))}일 (${WEEKDAYS[weekday(d)]})`;
    return s === e ? `${label(s)} 하루 종일` : `${label(s)} – ${label(e)} · ${days}일`;
  };

  if (!canEdit && event) {
    return (
      <Modal open onClose={onClose} title="종일 일정">
        <div className="space-y-2 rounded-2xl bg-zinc-50 p-4 text-[15px]">
          <p className="font-semibold">{event.title}</p>
          <p className="text-zinc-600">{range(event.startDate, event.endDate)}</p>
          {event.memo && <p className="whitespace-pre-wrap text-zinc-600">{event.memo}</p>}
        </div>
      </Modal>
    );
  }

  const valid = form.startDate && form.endDate && form.startDate <= form.endDate;
  return (
    <Modal open onClose={onClose} title={event ? "종일 일정 수정" : "종일 일정 추가"}>
      <form className="space-y-6" onSubmit={(e) => {
        e.preventDefault();
        run(() => event
          ? api(`/api/events/${event._id}`, { method: "PATCH", json: form })
          : api("/api/events", { method: "POST", json: form }), event ? "일정을 저장했습니다" : "종일 일정을 추가했습니다");
      }}>
        <Field label="제목">
          <Input required autoFocus maxLength={100} placeholder="예: 휴무일, 동계 대회" value={form.title}
            onChange={(e) => setForm({ ...form, title: e.target.value })} />
        </Field>
        <div className="grid grid-cols-2 gap-6">
          <Field label="시작일">
            <Input type="date" required value={form.startDate}
              onChange={(e) => setForm({ ...form, startDate: e.target.value, endDate: form.endDate < e.target.value ? e.target.value : form.endDate })} />
          </Field>
          <Field label="끝나는 날">
            <Input type="date" required min={form.startDate} value={form.endDate}
              onChange={(e) => setForm({ ...form, endDate: e.target.value })} />
          </Field>
        </div>
        {valid && <p className="text-xs text-zinc-500">{range(form.startDate, form.endDate)}</p>}
        <Field label="메모"><Textarea value={form.memo} onChange={(e) => setForm({ ...form, memo: e.target.value })} /></Field>
        <ErrorText error={error} />
        <div className="flex items-center gap-2 pt-2">
          {event && (
            <Button type="button" variant="danger" disabled={busy}
              onClick={() => confirm("이 일정을 삭제할까요?") && run(() => api(`/api/events/${event._id}`, { method: "DELETE" }), "일정을 삭제했습니다")}>
              삭제
            </Button>
          )}
          <div className="flex-1" />
          <Button type="button" variant="secondary" onClick={onClose}>닫기</Button>
          <Button type="submit" disabled={busy || !valid}>{busy ? "저장 중…" : "저장"}</Button>
        </div>
      </form>
    </Modal>
  );
}
