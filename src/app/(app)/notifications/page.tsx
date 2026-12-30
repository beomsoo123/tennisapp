"use client";
import Link from "next/link";
import { useEffect } from "react";
import { Icon, type IconName } from "@/components/icons";
import { useLoad } from "@/components/useLoad";
import { Button, Card, cx, EmptyState, ErrorState, PageHeader, Skeleton, SkeletonScreen } from "@/components/ui";
import { NOTIFICATIONS_READ } from "@/components/shell";
import { api } from "@/lib/client";

interface Item { _id: string; kind: string; title: string; body: string; url: string; readAt: string | null; createdAt: string }

const KIND_ICON: Record<string, IconName> = {
  changes: "repeat", dayBeforeEvening: "calendar", beforeStart: "clock", lowRemaining: "ticket", dailySummary: "dashboard", announcement: "bell",
};

/** "방금", "5분 전", "3시간 전", "어제", "12월 28일" */
function ago(iso: string, now: number) {
  const diff = (now - new Date(iso).getTime()) / 60_000;
  if (diff < 1) return "방금";
  if (diff < 60) return `${Math.floor(diff)}분 전`;
  if (diff < 24 * 60) return `${Math.floor(diff / 60)}시간 전`;
  if (diff < 48 * 60) return "어제";
  const d = new Date(new Date(iso).getTime() + 9 * 3_600_000);
  return `${d.getUTCMonth() + 1}월 ${d.getUTCDate()}일`;
}

/**
 * 알림함: 앱 푸시와 같은 내용이 여기에 쌓인다 (90일 보관). 푸시를 못 받는 기기에서도 여기서 본다.
 * 화면을 열면 모두 읽음으로 바꾸고, 안 읽었던 것은 이번에만 점으로 표시해 둔다.
 */
export default function NotificationsPage() {
  const { data, error, loading, reload } = useLoad(
    () => api<{ items: Item[]; unread: number; now: number }>("/api/me/notifications").then((r) => ({ ...r, now: Date.now() })), []);
  useEffect(() => {
    if (data && data.unread > 0) {
      api("/api/me/notifications", { method: "POST" }).then(() => window.dispatchEvent(new Event(NOTIFICATIONS_READ))).catch(() => {});
    }
  }, [data]);

  const header = (
    <PageHeader title="알림" action={<Link href="/settings"><Button variant="secondary" size="sm">알림 설정</Button></Link>} />
  );
  if (!data && loading) {
    return (
      <SkeletonScreen>
        <Skeleton className="ml-4 h-8 w-20" />
        <div className="flex flex-col gap-2 rounded-3xl bg-white p-4">
          {Array.from({ length: 4 }, (_, i) => <Skeleton key={i} className="h-16 w-full" />)}
        </div>
      </SkeletonScreen>
    );
  }
  if (!data) return (<>{header}<ErrorState message={error} onRetry={reload} /></>);
  return (
    <>
      {header}
      <Card flush>
        {data.items.length === 0 ? (
          <EmptyState icon="bell" title="아직 알림이 없어요" description="레슨 알림과 예약 변경 소식이 여기에 모입니다." />
        ) : (
          <ul className="divide-y divide-zinc-100">
            {data.items.map((n) => (
              <li key={n._id}>
                <Link href={n.url || "/"} className="flex items-start gap-4 px-4 py-4 active:bg-zinc-50">
                  <span className="mt-1 flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-50 text-[#1E6B47] dark:text-emerald-300">
                    <Icon name={KIND_ICON[n.kind] ?? "bell"} size={20} />
                  </span>
                  <span className="flex min-w-0 flex-1 flex-col gap-1">
                    <span className="flex items-baseline gap-2">
                      <span className={cx("min-w-0 flex-1 text-[15px]", n.readAt ? "font-medium" : "font-bold")}>{n.title}</span>
                      <span className="shrink-0 text-xs text-zinc-400">{ago(n.createdAt, data.now)}</span>
                    </span>
                    {n.body && <span className="text-sm text-zinc-500">{n.body}</span>}
                  </span>
                  {!n.readAt && <span aria-label="새 알림" className="mt-2 h-2 w-2 shrink-0 rounded-full bg-rose-500" />}
                </Link>
              </li>
            ))}
          </ul>
        )}
      </Card>
      <p className="mt-2 px-4 text-xs text-zinc-500">알림은 90일 동안 보관됩니다.</p>
    </>
  );
}
