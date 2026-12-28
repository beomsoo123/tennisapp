"use client";
import Link from "next/link";
import { useLoad } from "@/components/useLoad";
import { Badge, Button, Card, EmptyState, ErrorState, PageHeader, Skeleton, SkeletonScreen } from "@/components/ui";
import { api, type CalLesson, kstTime, lessonTitle, TONE_CLASS, TONE_LABEL, toneOf } from "@/lib/client";

interface Summary {
  activeMembers: number; pausedMembers: number; todayLessonCount: number; todayParticipantCount: number;
  monthCompletedLessons: number; lowRemaining: { _id: string; name: string; phone: string; remaining: number }[];
  todayLessons: CalLesson[];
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

/** 불러오는 동안: 숫자 카드 4개와 목록 카드 2개 자리 */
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
        {Array.from({ length: 2 }, (_, i) => (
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
