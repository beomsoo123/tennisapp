"use client";
import Link from "next/link";
import { useState } from "react";
import { useToast } from "@/components/toast";
import { useLoad } from "@/components/useLoad";
import { Badge, Button, Card, EmptyState, ErrorState, PageHeader, Skeleton, SkeletonScreen } from "@/components/ui";
import {
  api, type CalLesson, errorMessage, kstDate, kstTime, lessonTitle, PRODUCT_TYPE_LABEL, TONE_CLASS, TONE_LABEL, toneOf, WEEKDAYS, weekday,
} from "@/lib/client";

/** 회원이 보낸 예약 취소 신청 (업체가 승인해야 취소된다) */
interface CancelRequestRow {
  lessonId: string; participantId: string; startAt: string; endAt: string; coachName: string;
  memberId: string; memberName: string; productName: string; productType: string | null; reason: string; requestedAt: string;
}

interface Summary {
  activeMembers: number; pausedMembers: number; todayLessonCount: number; todayParticipantCount: number;
  monthCompletedLessons: number; lowRemaining: { _id: string; name: string; phone: string; remaining: number }[];
  todayLessons: CalLesson[]; cancelRequests: CancelRequestRow[];
}

function Stat({ label, value, sub }: { label: string; value: number; sub?: string }) {
  return (
    <Card>
      <p className="text-sm font-medium text-zinc-500">{label}</p>
      <p className="mt-2 text-[28px] font-bold leading-none tracking-tight tabular-nums">{value.toLocaleString("ko-KR")}</p>
      {sub && <p className="mt-2 text-xs text-zinc-500">{sub}</p>}
    </Card>
  );
}

export default function DashboardPage() {
  const { data, error, loading, reload } = useLoad(() => api<Summary>("/api/dashboard/summary"), []);

  if (!data && loading) return <DashboardSkeleton />;
  if (!data) return (<><PageHeader title="대시보드" /><ErrorState message={error} onRetry={reload} /></>);
  return (
    <>
      <PageHeader title="대시보드" />
      <div className="grid grid-cols-2 gap-2 lg:grid-cols-4">
        <Stat label="활성 회원" value={data.activeMembers} />
        <Stat label="정지 중 회원" value={data.pausedMembers} />
        <Stat label="오늘 레슨" value={data.todayLessonCount} sub={`참여 ${data.todayParticipantCount}명`} />
        <Stat label="이번 달 완료 레슨" value={data.monthCompletedLessons} />
      </div>
      {/* 숫자 카드 묶음(8)과 아래 목록 카드들은 다른 묶음이라 24를 띄운다. */}
      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <CancelRequestsCard rows={data.cancelRequests} onChanged={reload} />
        <Card>
          <div className="mb-2 flex items-center justify-between">
            <h2 className="text-lg font-bold tracking-tight">오늘 레슨</h2>
            <Link href="/calendar?view=day" className="inline-flex min-h-12 items-center text-sm font-medium text-zinc-500 hover:text-zinc-700">캘린더 ›</Link>
          </div>
          {data.todayLessons.length === 0 ? (
            <EmptyState icon="calendar" title="오늘 잡힌 레슨이 없어요"
              action={<Link href="/calendar"><Button variant="secondary" size="sm">캘린더에서 레슨 잡기</Button></Link>} />
          ) : (
            <ul className="space-y-2">
              {data.todayLessons.map((l) => {
                const tone = toneOf(l);
                return (
                  <li key={l._id} className={`flex items-center justify-between rounded-2xl border-l-4 px-4 py-4 text-[15px] ${TONE_CLASS[tone]}`}>
                    <span className="tabular-nums">{kstTime(l.startAt)}–{kstTime(l.endAt)}</span>
                    <span className="flex-1 truncate px-4 font-medium">{lessonTitle(l)}</span>
                    <span className="text-xs">{l.coach?.name} · {TONE_LABEL[tone]}</span>
                  </li>
                );
              })}
            </ul>
          )}
        </Card>
        <Card>
          <h2 className="mb-2 text-lg font-bold tracking-tight">잔여 2회 이하 회원</h2>
          {data.lowRemaining.length === 0 ? (
            <EmptyState icon="check" title="잔여가 넉넉해요" description="잔여 2회 이하인 회원이 생기면 여기에 보입니다." />
          ) : (
            <ul>
              {data.lowRemaining.map((m) => (
                <li key={m._id}>
                  <Link href={`/members/${m._id}`} className="-mx-2 flex items-center justify-between rounded-xl px-2 py-4 text-[15px] hover:bg-zinc-50">
                    <span className="font-medium">{m.name} <span className="ml-2 text-sm font-normal text-zinc-500">{m.phone}</span></span>
                    <Badge tone={m.remaining === 0 ? "rose" : "amber"}>잔여 {m.remaining}회</Badge>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
    </>
  );
}

/**
 * 회원 취소 신청: 회원이 적은 사유를 보고 승인(예약 취소, 횟수 되돌림)하거나 거절(예약 유지)한다.
 * 기다리는 신청이 없으면 빈 상태를 보여 준다.
 */
function CancelRequestsCard({ rows, onChanged }: { rows: CancelRequestRow[]; onChanged: () => void }) {
  const toast = useToast();
  const [busy, setBusy] = useState<string | null>(null);

  async function decide(r: CancelRequestRow, decision: "APPROVE" | "REJECT") {
    if (decision === "APPROVE" && !confirm(`${r.memberName} 회원의 예약을 취소할까요? 횟수는 되돌아갑니다.`)) return;
    setBusy(r.participantId);
    try {
      await api(`/api/lessons/${r.lessonId}/participants/${r.participantId}/cancel-request`, { method: "PATCH", json: { decision } });
      toast(decision === "APPROVE" ? "예약을 취소했습니다" : "취소 신청을 거절했습니다");
      onChanged();
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setBusy(null);
    }
  }

  return (
    <Card>
      <div className="mb-2 flex items-center gap-2">
        <h2 className="text-lg font-bold tracking-tight">취소 신청</h2>
        {rows.length > 0 && <Badge tone="amber">{rows.length}건</Badge>}
      </div>
      {rows.length === 0 ? (
        <EmptyState icon="check" title="기다리는 취소 신청이 없어요" description="회원이 예약 취소를 신청하면 사유와 함께 여기에 보입니다." />
      ) : (
        <ul className="divide-y divide-zinc-100">
          {rows.map((r) => {
            const d = kstDate(r.startAt);
            return (
              <li key={r.participantId} className="flex flex-col gap-2 py-4">
                <div className="flex flex-wrap items-baseline gap-2">
                  <Link href={`/members/${r.memberId}`} className="text-[16px] font-semibold hover:underline">{r.memberName}</Link>
                  <span className="text-sm text-zinc-500">
                    {Number(d.slice(5, 7))}/{Number(d.slice(8, 10))} ({WEEKDAYS[weekday(d)]}) {kstTime(r.startAt)} · {r.coachName}
                    {r.productType && ` · ${PRODUCT_TYPE_LABEL[r.productType] ?? ""}`}
                  </span>
                </div>
                <p className="whitespace-pre-wrap rounded-xl bg-zinc-50 p-4 text-[15px] text-zinc-800">{r.reason}</p>
                <div className="flex justify-end gap-2">
                  <Button variant="secondary" size="sm" disabled={busy === r.participantId} onClick={() => decide(r, "REJECT")}>거절</Button>
                  <Button variant="danger" size="sm" disabled={busy === r.participantId} onClick={() => decide(r, "APPROVE")}>취소 승인</Button>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </Card>
  );
}

/** 불러오는 동안: 숫자 카드 4개와 목록 카드 3개 자리 */
function DashboardSkeleton() {
  return (
    <SkeletonScreen>
      <Skeleton className="ml-4 h-8 w-28" />
      <div className="grid grid-cols-2 gap-2 lg:grid-cols-4">
        {Array.from({ length: 4 }, (_, i) => (
          <div key={i} className="flex flex-col gap-2 rounded-3xl bg-white p-4">
            <Skeleton className="h-4 w-20" />
            <Skeleton className="h-8 w-12" />
          </div>
        ))}
      </div>
      <div className="grid gap-6 lg:grid-cols-2">
        {Array.from({ length: 3 }, (_, i) => (
          <div key={i} className="flex flex-col gap-2 rounded-3xl bg-white p-4">
            <Skeleton className="h-6 w-28" />
            <Skeleton className="h-12 w-full" />
            <Skeleton className="h-12 w-full" />
          </div>
        ))}
      </div>
    </SkeletonScreen>
  );
}
