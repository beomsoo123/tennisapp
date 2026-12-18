"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { Badge, Card, Empty, ErrorText, PageHeader } from "@/components/ui";
import { api, type CalLesson, errorMessage, kstTime, lessonTitle, TONE_CLASS, TONE_LABEL, toneOf } from "@/lib/client";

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
      {sub && <p className="mt-1.5 text-xs text-zinc-500">{sub}</p>}
    </Card>
  );
}

export default function DashboardPage() {
  const [data, setData] = useState<Summary | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    api<Summary>("/api/dashboard/summary").then(setData).catch((e) => setError(errorMessage(e)));
  }, []);

  if (error) return <ErrorText error={error} />;
  if (!data) return <p className="text-sm text-zinc-500">불러오는 중…</p>;
  return (
    <>
      <PageHeader title="대시보드" />
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="활성 회원" value={data.activeMembers} />
        <Stat label="정지 중 회원" value={data.pausedMembers} />
        <Stat label="오늘 레슨" value={data.todayLessonCount} sub={`참여 ${data.todayParticipantCount}명`} />
        <Stat label="이번 달 완료 레슨" value={data.monthCompletedLessons} />
      </div>
      <div className="mt-3 grid gap-3 lg:grid-cols-2">
        <Card>
          <div className="mb-4 flex items-center justify-between">
            <h2 className="text-lg font-bold tracking-tight">오늘 레슨</h2>
            <Link href="/calendar?view=day" className="text-sm font-medium text-zinc-500 hover:text-zinc-700">캘린더 ›</Link>
          </div>
          {data.todayLessons.length === 0 ? <Empty>오늘 잡힌 레슨이 없습니다.</Empty> : (
            <ul className="space-y-2">
              {data.todayLessons.map((l) => {
                const tone = toneOf(l);
                return (
                  <li key={l._id} className={`flex items-center justify-between rounded-2xl border-l-4 px-4 py-3 text-[15px] ${TONE_CLASS[tone]}`}>
                    <span className="tabular-nums">{kstTime(l.startAt)}–{kstTime(l.endAt)}</span>
                    <span className="flex-1 truncate px-3 font-medium">{lessonTitle(l)}</span>
                    <span className="text-xs">{l.coach?.name} · {TONE_LABEL[tone]}</span>
                  </li>
                );
              })}
            </ul>
          )}
        </Card>
        <Card>
          <h2 className="mb-2 text-lg font-bold tracking-tight">잔여 2회 이하 회원</h2>
          {data.lowRemaining.length === 0 ? <Empty>해당 회원이 없습니다.</Empty> : (
            <ul>
              {data.lowRemaining.map((m) => (
                <li key={m._id}>
                  <Link href={`/members/${m._id}`} className="-mx-2 flex items-center justify-between rounded-xl px-2 py-3 text-[15px] hover:bg-zinc-50">
                    <span className="font-medium">{m.name} <span className="ml-1 text-sm font-normal text-zinc-500">{m.phone}</span></span>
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
