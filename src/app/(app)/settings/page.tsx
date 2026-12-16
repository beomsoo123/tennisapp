"use client";
import { useEffect, useState } from "react";
import { useSession } from "@/components/session";
import { Card, ErrorText, Input, PageHeader } from "@/components/ui";
import { api, errorMessage } from "@/lib/client";

interface Settings {
  enabled: boolean; dayBeforeEvening: boolean; beforeStart: boolean; beforeStartMinutes: number;
  changes: boolean; dailySummary: boolean; lowRemaining: boolean;
}

function Toggle({ label, desc, checked, disabled, onChange }: {
  label: string; desc?: string; checked: boolean; disabled?: boolean; onChange: (v: boolean) => void;
}) {
  return (
    <label className="flex items-center justify-between gap-3 py-3">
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
  const [s, setS] = useState<Settings | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => { api<Settings>("/api/me/notification-settings").then(setS).catch((e) => setError(errorMessage(e))); }, []);

  async function patch(p: Partial<Settings>) {
    setS((cur) => (cur ? { ...cur, ...p } : cur));
    try {
      setS(await api<Settings>("/api/me/notification-settings", { method: "PATCH", json: p }));
    } catch (e) {
      setError(errorMessage(e));
    }
  }

  if (!s) return error ? <ErrorText error={error} /> : <p className="text-sm text-zinc-500">불러오는 중…</p>;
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
            <div className="flex items-center justify-between gap-3 py-3">
              <Toggle label="레슨 시작 전" checked={s.beforeStart} disabled={off} onChange={(v) => patch({ beforeStart: v })} />
              <span className="flex items-center gap-1 text-sm">
                <Input type="number" min={5} max={1440} className="w-20" value={s.beforeStartMinutes} disabled={off || !s.beforeStart}
                  onChange={(e) => setS({ ...s, beforeStartMinutes: Number(e.target.value) })}
                  onBlur={(e) => patch({ beforeStartMinutes: Number(e.target.value) })} />분 전
              </span>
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
      <p className="mt-2 text-xs text-zinc-500">설정은 저장되지만, 푸시 발송 기능은 아직 연결되지 않았습니다.</p>
    </>
  );
}
