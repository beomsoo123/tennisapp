"use client";
import { useToast } from "@/components/toast";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { Badge, Button, Card, Empty, EmptyState, ErrorState, ErrorText, Field, Input, Modal, SegmentedControl, Select, Skeleton, SkeletonScreen, Stepper, Tabs, Textarea, WeekdayPicker, weekdaysLabel } from "@/components/ui";
import {
  api, errorMessage, kstDate, kstTime, PARTICIPANT_LABEL, PRODUCT_STATUS_LABEL, PRODUCT_TYPE_LABEL, todayKst, won, WEEKDAYS,
} from "@/lib/client";

interface Pause { _id: string; startDate: string; endDate: string; reason: string }
interface Ticket {
  _id: string; productName: string; type: string; status: string; totalCount: number; usedCount: number; reservedCount: number;
  lessonMinutes: number; remaining: number; available: number; pausedNow: boolean; paidAt: string; paymentMethod: string; pricePaid: number; startsOn: string;
  endsOn: string | null; memo: string; statusReason: string | null; pauses: Pause[];
  fixedSchedule: { slots?: { weekday: number; startTime: string }[] } | null;
}
interface Detail {
  member: Record<string, string | boolean | null> & { _id: string; name: string; hasPhoto: boolean; hasAccount: boolean };
  products: Ticket[];
  lessons: { _id: string; startAt: string; coachName: string; status: string; lessonStatus: string; groupSize: number; memberProductId: string }[];
  adjustments: { _id: string; delta: number; reason: string; createdAt: string; memberProductId: string }[];
}
interface Product { _id: string; name: string; type: string; totalCount: number; lessonMinutes: number | null; price: number; status: string; periodDays: number | null; validDays: number | null; weekdays?: number[] }
type Action = { kind: "enroll" } | { kind: "pause" | "transfer" | "refund" | "adjust"; ticket: Ticket };

export default function MemberDetailPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const toast = useToast();
  const [d, setD] = useState<Detail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [historyTab, setHistoryTab] = useState<"lessons" | "adjustments">("lessons");
  const [action, setAction] = useState<Action | null>(null);
  const [photoKey, setPhotoKey] = useState(0);
  const [showPhoto, setShowPhoto] = useState(false);

  const load = useCallback(async () => {
    try {
      setD(await api<Detail>(`/api/members/${id}`));
    } catch (e) {
      setError(errorMessage(e));
    }
  }, [id]);
  useEffect(() => {
    api<Detail>(`/api/members/${id}`).then(setD).catch((e) => setError(errorMessage(e)));
  }, [id]);

  async function act(fn: () => Promise<unknown>, done?: string) {
    setError(null);
    try {
      await fn();
      await load();
      if (done) toast(done);
    } catch (e) {
      setError(errorMessage(e));
    }
  }

  if (!d && error) return (
    <div className="flex flex-col gap-6">
      <Link href="/members" className="inline-flex min-h-12 items-center pl-4 text-sm text-zinc-500">← 회원 목록</Link>
      <ErrorState message={error} onRetry={() => { setError(null); load(); }} />
    </div>
  );
  if (!d) return <MemberDetailSkeleton />;
  const m = d.member;
  const productNames = new Map(d.products.map((p) => [p._id, p.productName]));

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center gap-2">
        <Link href="/members" className="inline-flex min-h-12 items-center text-sm text-zinc-500">← 회원 목록</Link>
        <h1 className="flex-1 text-xl font-bold">{m.name}</h1>
        <Link href={`/members/${id}/edit`}><Button variant="secondary">정보 수정</Button></Link>
        <Button variant="danger" onClick={() => confirm("회원을 삭제할까요? 목록에서 숨겨지고 예정 레슨은 취소되며, 신분확인 사진은 삭제됩니다. 수강·레슨 기록은 남습니다.")
          && act(async () => { await api(`/api/members/${id}`, { method: "DELETE" }); toast("회원을 삭제했습니다"); router.replace("/members"); })}>삭제</Button>
      </div>
      <ErrorText error={error} />

      <div className="grid gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <dl className="grid grid-cols-[6rem_1fr] gap-y-2 text-sm">
            <dt className="text-zinc-500">연락처</dt><dd>{m.phone || "-"}</dd>
            <dt className="text-zinc-500">생년월일</dt><dd>{m.birthDate || "-"}</dd>
            <dt className="text-zinc-500">미성년자</dt><dd>{m.isMinor ? `예 · 보호자 ${m.guardianPhone}` : "아니오"}</dd>
            <dt className="text-zinc-500">실력 수준</dt><dd>{m.skillLevel || "-"}</dd>
            <dt className="text-zinc-500">목표</dt><dd>{m.goal || "-"}</dd>
            <dt className="text-zinc-500">메모</dt><dd className="whitespace-pre-wrap">{m.memo || "-"}</dd>
            <dt className="text-zinc-500">개인정보 동의</dt><dd>{m.consentAt ? kstDate(String(m.consentAt)) : "미동의"}</dd>
          </dl>
        </Card>
        <Card className="space-y-2">
          <div>
            <p className="mb-2 text-sm font-semibold">회원 계정</p>
            {m.hasAccount ? <Badge tone="green">연결됨</Badge> : (
              <div className="space-y-2 text-sm">
                <Badge>계정 없음</Badge>
                <p className="text-xs text-zinc-500">
                  회원이 앱에 가입한 뒤 회원 목록 위의 <b>연결 코드</b>를 넣으면, 연락처가 같은 이 회원에 계정이 자동으로 연결됩니다.
                </p>
              </div>
            )}
          </div>
          <div>
            <p className="mb-2 text-sm font-semibold">신분확인 사진 <span className="text-xs font-normal text-zinc-500">(업체 계정만 열람)</span></p>
            {m.hasPhoto && (showPhoto
              // eslint-disable-next-line @next/next/no-img-element
              ? <img src={`/api/members/${id}/photo?v=${photoKey}`} alt="신분확인 사진" className="mb-2 max-h-48 rounded-2xl" />
              : <Button variant="ghost" size="sm" className="mb-2" onClick={() => setShowPhoto(true)}>사진 보기</Button>)}
            <div className="flex flex-wrap gap-2">
              <label className="inline-flex min-h-12 cursor-pointer items-center rounded-xl bg-zinc-200/70 px-4 text-sm font-semibold text-zinc-700 hover:bg-zinc-200">
                {m.hasPhoto ? "사진 교체" : "사진 올리기"}
                <input type="file" accept="image/jpeg,image/png,image/webp,image/heic" className="hidden"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (!file) return;
                    const fd = new FormData();
                    fd.append("file", file);
                    act(async () => { await api(`/api/members/${id}/photo`, { method: "POST", body: fd }); setPhotoKey(Date.now()); }, "사진을 올렸습니다");
                    e.target.value = "";
                  }} />
              </label>
              {m.hasPhoto && <Button variant="danger" size="sm" onClick={() => confirm("사진을 삭제할까요?") &&
                act(() => api(`/api/members/${id}/photo`, { method: "DELETE" }), "사진을 삭제했습니다")}>삭제</Button>}
            </div>
          </div>
        </Card>
      </div>

      <Card>
        <div className="mb-2 flex items-center justify-between">
          <h2 className="font-semibold">수강권</h2>
          <Button onClick={() => setAction({ kind: "enroll" })}>+ 결제 등록</Button>
        </div>
        {d.products.length === 0 ? (
          <EmptyState icon="ticket" title="수강권이 없어요" description="결제 등록을 하면 레슨을 잡을 수 있습니다."
            action={<Button size="sm" onClick={() => setAction({ kind: "enroll" })}>결제 등록</Button>} />
        ) : (
          <ul className="space-y-2">
            {d.products.map((p) => {
              const closed = p.status === "TRANSFERRED" || p.status === "REFUNDED";
              return (
                <li key={p._id} className="rounded-2xl bg-zinc-50 p-4">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="flex-1 font-medium">{p.productName}</p>
                    <Badge tone="sky">{PRODUCT_TYPE_LABEL[p.type]}</Badge>
                    <Badge tone={p.status === "ACTIVE" ? "green" : "zinc"}>{PRODUCT_STATUS_LABEL[p.status]}</Badge>
                    {p.pausedNow && <Badge tone="amber">휴회 중</Badge>}
                  </div>
                  <p className="mt-2 text-sm">
                    잔여 <b className="tabular-nums">{p.remaining}</b> / {p.totalCount}회 <span className="text-zinc-500">· {p.lessonMinutes}분 레슨</span>
                    <span className="text-zinc-500"> · 사용 {p.usedCount} · 예약 중 {p.reservedCount} · 예약 가능 {p.available}</span>
                  </p>
                  <p className="text-xs text-zinc-500">
                    결제 {p.paidAt} · {p.paymentMethod || "수단 미기록"} · {won(p.pricePaid)} · 기간 {p.startsOn} ~ {p.endsOn ?? "무기한"}
                    {p.fixedSchedule?.slots?.length
                      ? ` · 매주 ${[...p.fixedSchedule.slots].sort((a, b) => a.weekday - b.weekday)
                          .map((s) => `${WEEKDAYS[s.weekday]} ${s.startTime}`).join(", ")}`
                      : ""}
                  </p>
                  {p.statusReason && <p className="text-xs text-zinc-600">{p.statusReason}</p>}
                  {p.memo && <p className="text-xs text-zinc-600">메모: {p.memo}</p>}
                  {p.pauses.length > 0 && (
                    <ul className="mt-2 space-y-2 text-xs text-amber-800">
                      {p.pauses.map((x) => (
                        <li key={x._id}>
                          휴회 {x.startDate} ~ {x.endDate} ({x.reason}){" "}
                          {!closed && <button className="underline" onClick={() => confirm("이 휴회 기간을 삭제할까요?") &&
                            act(() => api(`/api/member-products/${p._id}`, { method: "PATCH", json: { action: "REMOVE_PAUSE", pauseId: x._id } }), "휴회를 취소했습니다")}>삭제</button>}
                        </li>
                      ))}
                    </ul>
                  )}
                  {!closed && (
                    <div className="mt-2 flex flex-wrap gap-2">
                      <Button variant="secondary" size="sm" onClick={() => setAction({ kind: "adjust", ticket: p })}>수동 차감·복구</Button>
                      <Button variant="secondary" size="sm" onClick={() => setAction({ kind: "pause", ticket: p })}>휴회</Button>
                      <Button variant="secondary" size="sm" onClick={() => setAction({ kind: "transfer", ticket: p })}>양도</Button>
                      <Button variant="danger" size="sm" onClick={() => setAction({ kind: "refund", ticket: p })}>환불</Button>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </Card>

      <Card>
        <Tabs label="이력" className="mb-2" value={historyTab} onChange={setHistoryTab}
          tabs={[
            { value: "lessons", label: "레슨 이력", count: d.lessons.length },
            { value: "adjustments", label: "수동 조정 이력", count: d.adjustments.length },
          ] as const} />
        {historyTab === "lessons" ? (
          <>
            {d.lessons.length === 0 ? <Empty>레슨 기록이 없습니다.</Empty> : (
              <ul className="divide-y divide-zinc-100 text-sm">
                {d.lessons.map((l) => (
                  <li key={l._id} className="flex items-center gap-2 py-4">
                    <span className="tabular-nums">{kstDate(l.startAt)} {kstTime(l.startAt)}</span>
                    <span className="flex-1 truncate text-zinc-500">{l.coachName}{l.groupSize > 1 && ` · 단체 ${l.groupSize}명`}</span>
                    <Badge tone={l.status === "COMPLETED" ? "green" : l.status === "NO_SHOW" ? "rose" : l.status === "CANCELED" ? "zinc" : "sky"}>
                      {PARTICIPANT_LABEL[l.status]}
                    </Badge>
                  </li>
                ))}
              </ul>
            )}
          </>
        ) : (
          <>
            {d.adjustments.length === 0 ? <Empty>조정 기록이 없습니다.</Empty> : (
              <ul className="divide-y divide-zinc-100 text-sm">
                {d.adjustments.map((a) => (
                  <li key={a._id} className="py-4">
                    <span className="tabular-nums">{kstDate(a.createdAt)}</span>{" "}
                    <b className={a.delta > 0 ? "text-rose-700" : "text-emerald-700"}>{a.delta > 0 ? `${a.delta}회 차감` : `${-a.delta}회 복구`}</b>
                    <span className="text-zinc-500"> · {productNames.get(a.memberProductId)}</span>
                    <p className="text-zinc-600">{a.reason}</p>
                  </li>
                ))}
              </ul>
            )}
          </>
        )}
      </Card>

      {action && <ActionModal action={action} memberId={id} onClose={() => setAction(null)}
        onDone={async () => { setAction(null); await load(); }} />}
    </div>
  );
}

/** 불러오는 동안: 회원 정보·계정 카드, 수강권 카드, 이력 카드 자리 */
function MemberDetailSkeleton() {
  return (
    <SkeletonScreen>
      <Skeleton className="ml-4 h-8 w-40" />
      <div className="grid gap-6 lg:grid-cols-3">
        <div className="flex flex-col gap-2 rounded-3xl bg-white p-4 lg:col-span-2">
          {Array.from({ length: 5 }, (_, i) => <Skeleton key={i} className="h-4 w-2/3" />)}
        </div>
        <div className="flex flex-col gap-2 rounded-3xl bg-white p-4"><Skeleton className="h-4 w-20" /><Skeleton className="h-12 w-32" /></div>
      </div>
      <div className="flex flex-col gap-2 rounded-3xl bg-white p-4"><Skeleton className="h-6 w-20" /><Skeleton className="h-24 w-full" /></div>
    </SkeletonScreen>
  );
}

const DONE_MESSAGE: Record<Action["kind"], string> = {
  enroll: "결제를 등록했습니다", pause: "휴회를 등록했습니다", transfer: "양도했습니다", refund: "환불 처리했습니다", adjust: "조정했습니다",
};

function ActionModal({ action, memberId, onClose, onDone }: {
  action: Action; memberId: string; onClose: () => void; onDone: () => Promise<void>;
}) {
  const toast = useToast();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [f, setF] = useState<Record<string, string>>({
    paidAt: todayKst(), startsOn: todayKst(), startDate: todayKst(), endDate: todayKst(), refundedOn: todayKst(),
    delta: "1", direction: "deduct",
  });
  /** 정기형 요일별 시각. 주 1회면 하나, 주 2회면 두 개를 고른다. */
  const [slots, setSlots] = useState<Record<number, string>>({ 2: "19:00" });
  const pickedDays = Object.keys(slots).map(Number).sort((a, b) => a - b);
  const [products, setProducts] = useState<Product[]>([]);
  const [coaches, setCoaches] = useState<{ _id: string; name: string; status: string }[]>([]);
  const [members, setMembers] = useState<{ _id: string; name: string; phone: string }[]>([]);
  const set = (k: string) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => setF({ ...f, [k]: e.target.value });

  useEffect(() => {
    if (action.kind === "enroll") {
      api<Product[]>("/api/products").then((ps) => setProducts(ps.filter((p) => p.status === "ACTIVE")));
      api<typeof coaches>("/api/coaches").then((cs) => setCoaches(cs.filter((c) => c.status === "ACTIVE")));
    }
    if (action.kind === "transfer") {
      api<{ items: typeof members }>("/api/members?limit=100").then((r) => setMembers(r.items.filter((x) => x._id !== memberId)));
    }
  }, [action.kind, memberId]);

  const product = products.find((p) => p._id === f.productId);
  /** 상품에 정해진 수업 요일 (비어 있으면 자유롭게 고른다) */
  const fixedDays = product?.type === "FIXED_SCHEDULE" ? product.weekdays ?? [] : [];
  const title = { enroll: "수강권 결제 등록", pause: "휴회 등록", transfer: "양도", refund: "환불 기록", adjust: "수동 차감·복구" }[action.kind];

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      if (action.kind === "enroll") {
        await api(`/api/members/${memberId}/products`, {
          method: "POST",
          json: {
            productId: f.productId, paidAt: f.paidAt, paymentMethod: f.paymentMethod ?? "", memo: f.memo ?? "",
            pricePaid: f.pricePaid ? Number(f.pricePaid) : undefined,
            schedule: product?.type === "FIXED_SCHEDULE"
              ? {
                  slots: pickedDays.map((w) => ({ weekday: w, startTime: slots[w] })),
                  startsOn: f.startsOn, coachId: f.coachId || coaches[0]?._id,
                }
              : undefined,
          },
        });
      } else {
        const url = `/api/member-products/${action.ticket._id}`;
        if (action.kind === "pause") await api(url, { method: "PATCH", json: { action: "PAUSE", startDate: f.startDate, endDate: f.endDate, reason: f.reason ?? "" } });
        if (action.kind === "transfer") await api(url, { method: "PATCH", json: { action: "TRANSFER", toMemberId: f.toMemberId, reason: f.reason ?? "" } });
        if (action.kind === "refund") await api(url, { method: "PATCH", json: { action: "REFUND", refundedOn: f.refundedOn, memo: f.memo ?? "" } });
        if (action.kind === "adjust") {
          const n = Number(f.delta);
          await api(`${url}/adjustments`, { method: "POST", json: { delta: f.direction === "deduct" ? n : -n, reason: f.reason ?? "" } });
        }
      }
      await onDone();
      toast(action.kind === "adjust"
        ? (f.direction === "deduct" ? `${f.delta}회 차감했습니다` : `${f.delta}회 복구했습니다`)
        : DONE_MESSAGE[action.kind]);
    } catch (err) {
      setError(errorMessage(err));
      setBusy(false);
    }
  }

  return (
    <Modal open onClose={onClose} title={title}>
      <form onSubmit={submit} className="space-y-6">
        {action.kind !== "enroll" && (
          <p className="rounded-xl bg-zinc-50 px-4 py-4 text-sm">{action.ticket.productName} · 잔여 {action.ticket.remaining}회 (예약 가능 {action.ticket.available}회)</p>
        )}
        {action.kind === "enroll" && (
          <>
            <Field label="상품">
              <Select required value={f.productId ?? ""} onChange={(e) => {
                const p = products.find((x) => x._id === e.target.value);
                setF({ ...f, productId: e.target.value, pricePaid: p ? String(p.price) : "" });
                // 요일이 정해진 정기형 상품이면 그 요일로 맞춘다 (시각은 지금 고른 것을 이어 쓴다).
                if (p?.type === "FIXED_SCHEDULE" && p.weekdays?.length) {
                  const t = Object.values(slots)[0] ?? "19:00";
                  setSlots(Object.fromEntries(p.weekdays.map((w) => [w, slots[w] ?? t])));
                }
              }}>
                <option value="">선택하세요</option>
                {products.map((p) => <option key={p._id} value={p._id}>[{PRODUCT_TYPE_LABEL[p.type]}] {p.name} · {p.totalCount}회{p.lessonMinutes ? ` · ${p.lessonMinutes}분` : ""} · {won(p.price)}</option>)}
              </Select>
            </Field>
            <div className="grid grid-cols-2 gap-6">
              <Field label="결제일"><Input type="date" required value={f.paidAt} onChange={set("paidAt")} /></Field>
              <Field label="결제 수단">
                <Select value={f.paymentMethod ?? ""} onChange={set("paymentMethod")}>
                  <option value="">선택 안 함</option>
                  {["현금", "계좌이체", "카드", "기타"].map((x) => <option key={x}>{x}</option>)}
                </Select>
              </Field>
            </div>
            <Field label="금액" hint="상품 가격이 기본값입니다. 금액 계산·정산은 하지 않습니다.">
              <Input type="number" min={0} value={f.pricePaid ?? ""} onChange={set("pricePaid")} />
            </Field>
            {product?.type === "FIXED_SCHEDULE" && (
              <div className="space-y-2 rounded-2xl bg-sky-50 p-4">
                <p className="text-sm text-sky-900">
                  정기형: 시작일부터 {product.periodDays}일 안에서 고른 요일로 {product.totalCount}회 레슨을 만듭니다.
                  {pickedDays.length > 1 && ` (주 ${pickedDays.length}회)`}
                </p>
                <div>
                  <p className="mb-2 text-sm font-medium text-zinc-700">
                    요일 <span className="font-normal text-zinc-500">
                      {fixedDays.length ? `· 이 상품은 매주 ${weekdaysLabel(fixedDays)} 수업입니다` : "· 주 2회면 두 요일을 고르세요"}
                    </span>
                  </p>
                  <WeekdayPicker label="요일" value={pickedDays} locked={fixedDays.length > 0}
                    onChange={(next) => setSlots(Object.fromEntries(next.map((w) => [w, slots[w] ?? Object.values(slots)[0] ?? "19:00"])))} />
                </div>
                {pickedDays.map((w) => (
                  <Field key={w} label={`${WEEKDAYS[w]}요일 시각`}>
                    <Input type="time" step={600} required value={slots[w]}
                      onChange={(e) => setSlots({ ...slots, [w]: e.target.value })} />
                  </Field>
                ))}
                <div className="grid grid-cols-2 gap-6">
                  <Field label="시작일"><Input type="date" value={f.startsOn} onChange={set("startsOn")} /></Field>
                  <Field label="선생님">
                    <Select value={f.coachId ?? coaches[0]?._id ?? ""} onChange={set("coachId")}>
                      {coaches.map((c) => <option key={c._id} value={c._id}>{c.name}</option>)}
                    </Select>
                  </Field>
                </div>
              </div>
            )}
            <Field label="메모"><Textarea value={f.memo ?? ""} onChange={set("memo")} /></Field>
          </>
        )}
        {action.kind === "pause" && (
          <>
            <div className="grid grid-cols-2 gap-6">
              <Field label="시작일"><Input type="date" required value={f.startDate} onChange={set("startDate")} /></Field>
              <Field label="종료일"><Input type="date" required value={f.endDate} onChange={set("endDate")} /></Field>
            </div>
            <Field label="사유 *"><Input required value={f.reason ?? ""} onChange={set("reason")} /></Field>
            <p className="text-xs text-zinc-500">휴회 기간에 잡힌 예약은 자동으로 취소됩니다. 수강 기간은 자동으로 늘어나지 않습니다.</p>
          </>
        )}
        {action.kind === "transfer" && (
          <>
            <Field label="받는 회원">
              <Select required value={f.toMemberId ?? ""} onChange={set("toMemberId")}>
                <option value="">선택하세요</option>
                {members.map((x) => <option key={x._id} value={x._id}>{x.name} {x.phone}</option>)}
              </Select>
            </Field>
            <Field label="사유"><Input value={f.reason ?? ""} onChange={set("reason")} /></Field>
            <p className="text-xs text-zinc-500">이 수강권은 종료되고 예정 레슨은 취소됩니다. 받는 회원에게 남은 {action.ticket.totalCount - action.ticket.usedCount}회짜리 새 수강권이 등록됩니다.</p>
          </>
        )}
        {action.kind === "refund" && (
          <>
            <Field label="환불일"><Input type="date" required value={f.refundedOn} onChange={set("refundedOn")} /></Field>
            <Field label="메모"><Input value={f.memo ?? ""} onChange={set("memo")} /></Field>
            <p className="text-xs text-zinc-500">날짜와 메모만 기록합니다. 금액은 계산하지 않습니다. 예정 레슨은 취소됩니다.</p>
          </>
        )}
        {action.kind === "adjust" && (
          <>
            <Field label="구분" hint={f.direction === "restore" ? "사용 횟수를 줄여 잔여를 늘립니다." : "사용 횟수를 늘려 잔여를 줄입니다."}>
              <SegmentedControl label="구분" value={f.direction === "restore" ? "restore" : "deduct"}
                onChange={(direction) => setF({ ...f, direction })}
                options={[{ value: "deduct", label: "차감" }, { value: "restore", label: "복구" }] as const} />
            </Field>
            <Field label="횟수">
              <Stepper label="횟수" unit="회" min={1} max={50} value={Number(f.delta) || 1}
                onChange={(n) => setF({ ...f, delta: String(n) })} />
            </Field>
            <Field label="사유 *"><Input required value={f.reason ?? ""} onChange={set("reason")} /></Field>
          </>
        )}
        <ErrorText error={error} />
        <div className="flex justify-end gap-2">
          <Button type="button" variant="secondary" onClick={onClose}>닫기</Button>
          <Button type="submit" disabled={busy || (product?.type === "FIXED_SCHEDULE" && pickedDays.length === 0)}>
            {busy ? "처리 중…" : "확인"}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
