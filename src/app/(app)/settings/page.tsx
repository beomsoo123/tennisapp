"use client";
import { useEffect, useRef, useState } from "react";
import { useSession } from "@/components/session";
import { useToast } from "@/components/toast";
import { Card, ErrorState, ErrorText, PageHeader, Skeleton, SkeletonScreen, Stepper } from "@/components/ui";
import { api, errorMessage } from "@/lib/client";

interface Settings {
  enabled: boolean; dayBeforeEvening: boolean; beforeStart: boolean; beforeStartMinutes: number;
  changes: boolean; dailySummary: boolean; lowRemaining: boolean;
}

function Toggle({ label, desc, checked, disabled, onChange }: {
  label: string; desc?: string; checked: boolean; disabled?: boolean; onChange: (v: boolean) => void;
}) {
  return (
    <label className="flex items-center justify-between gap-2 py-4">
      <span>
        <span className="block text-sm font-medium">{label}</span>
        {desc && <span className="block text-xs text-zinc-500">{desc}</span>}
      </span>
      <input type="checkbox" role="switch" className="h-5 w-9 accent-emerald-700" checked={checked} disabled={disabled}
        onChange={(e) => onChange(e.target.checked)} />
    </label>
  );
}

export default function SettingsPage() {
  const { me } = useSession();
  const toast = useToast();
  const [s, setS] = useState<Settings | null>(null);
  const [error, setError] = useState<string | null>(null);
  /** 처음 불러오기에 실패했는지 (저장 실패는 error로 따로 보여 준다) */
  const [loadFailed, setLoadFailed] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    api<Settings>("/api/me/notification-settings").then((v) => { setS(v); setLoadFailed(null); }).catch((e) => setLoadFailed(errorMessage(e)));
  }, [attempt]);

  async function patch(p: Partial<Settings>) {
    setS((cur) => (cur ? { ...cur, ...p } : cur));
    try {
      setS(await api<Settings>("/api/me/notification-settings", { method: "PATCH", json: p }));
      toast("알림 설정을 저장했습니다");
    } catch (e) {
      setError(errorMessage(e));
      toast.error("저장하지 못했습니다");
    }
  }

  /** 스테퍼를 누르고 있는 동안에는 저장하지 않고, 손을 뗀 뒤 잠깐 지나서 한 번만 저장한다. */
  const soon = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => { if (soon.current) clearTimeout(soon.current); }, []);
  function patchSoon(p: Partial<Settings>) {
    if (soon.current) clearTimeout(soon.current);
    soon.current = setTimeout(() => patch(p), 700);
  }

  if (!s && loadFailed) return (<><PageHeader title="알림 설정" /><ErrorState message={loadFailed} onRetry={() => setAttempt((n) => n + 1)} /></>);
  if (!s) return <SkeletonScreen>
      <Skeleton className="ml-4 h-8 w-36" />
      <div className="flex flex-col gap-6 rounded-3xl bg-white p-4">
        {Array.from({ length: 4 }, (_, i) => (
          <div key={i} className="flex flex-col gap-2"><Skeleton className="h-4 w-16" /><Skeleton className="h-12 w-full" /></div>
        ))}
      </div>
    </SkeletonScreen>;
  const off = !s.enabled;
  return (
    <>
      <PageHeader title="알림 설정" />
      <ErrorText error={error} />
      <Card className="divide-y divide-zinc-100 py-0">
        <Toggle label="알림 받기" checked={s.enabled} onChange={(v) => patch({ enabled: v })} />
        {me.role === "MEMBER" ? (
          <>
            <Toggle label="레슨 전날 저녁" checked={s.dayBeforeEvening} disabled={off} onChange={(v) => patch({ dayBeforeEvening: v })} />
            <div className="pb-4">
              <Toggle label="레슨 시작 전" checked={s.beforeStart} disabled={off} onChange={(v) => patch({ beforeStart: v })} />
              <Stepper label="몇 분 전" unit="분 전" min={10} max={1440} step={10} className="ml-auto w-48"
                value={s.beforeStartMinutes} disabled={off || !s.beforeStart}
                onChange={(n) => { setS({ ...s, beforeStartMinutes: n }); patchSoon({ beforeStartMinutes: n }); }} />
            </div>
            <Toggle label="예약 변경·취소" checked={s.changes} disabled={off} onChange={(v) => patch({ changes: v })} />
          </>
        ) : (
          <>
            <Toggle label="오늘 레슨 요약 (아침)" checked={s.dailySummary} disabled={off} onChange={(v) => patch({ dailySummary: v })} />
            <Toggle label="잔여 2회 이하 회원 알림" checked={s.lowRemaining} disabled={off} onChange={(v) => patch({ lowRemaining: v })} />
          </>
        )}
      </Card>
      <p className="mt-2 px-4 text-xs text-zinc-500">설정은 저장되지만, 푸시 발송 기능은 아직 연결되지 않았습니다.</p>
    </>
  );
}
