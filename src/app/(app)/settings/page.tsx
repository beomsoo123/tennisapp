"use client";
import { useEffect, useRef, useState } from "react";
import { useSession } from "@/components/session";
import { useToast } from "@/components/toast";
import { WithdrawButton } from "@/components/withdraw";
import { Button, Card, ErrorState, ErrorText, PageHeader, Skeleton, SkeletonScreen, Stepper } from "@/components/ui";
import { api, errorMessage } from "@/lib/client";
import { disablePush, enablePush, pushState, type PushState } from "@/lib/push";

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

/** 이 기기(브라우저)에서 앱 푸시를 받을지. 계정 설정과 따로, 기기마다 켠다. */
function DevicePush({ publicKey }: { publicKey?: string }) {
  const toast = useToast();
  const [state, setState] = useState<PushState | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => { pushState().then(setState); }, []);

  async function toggle() {
    setBusy(true);
    try {
      if (state === "on") {
        await disablePush();
        toast("이 기기 알림을 껐습니다");
      } else if (await enablePush(publicKey ?? "")) {
        toast("이 기기에서 알림을 받습니다");
      } else {
        toast.error("알림이 허용되지 않았습니다");
      }
      setState(await pushState());
    } catch {
      toast.error("알림을 켜지 못했습니다. 잠시 뒤 다시 시도해 주세요.");
    } finally {
      setBusy(false);
    }
  }

  const note: Record<PushState, string> = {
    on: "이 기기로 알림이 옵니다.",
    off: "켜면 레슨 알림과 예약 변경 소식이 이 기기로 옵니다.",
    denied: "이 브라우저에서 알림이 차단되어 있어요. 브라우저(또는 휴대폰) 설정에서 이 사이트 알림을 허용해 주세요.",
    "needs-install": "아이폰은 사파리 공유 버튼 → [홈 화면에 추가]로 앱을 설치한 뒤, 그 앱에서 알림을 켤 수 있어요.",
    unsupported: "이 브라우저는 앱 푸시를 지원하지 않아요. 알림은 앱 안 알림함에서 볼 수 있어요.",
  };
  const ready = Boolean(publicKey);
  return (
    <Card className="mb-6 flex flex-col gap-2">
      <div className="flex items-center gap-2">
        <p className="flex-1 text-[16px] font-semibold">이 기기 알림</p>
        {state && (state === "on" || state === "off") && ready && (
          <Button size="sm" variant={state === "on" ? "secondary" : "primary"} disabled={busy} onClick={toggle}>
            {state === "on" ? "끄기" : "알림 켜기"}
          </Button>
        )}
      </div>
      <p className="text-sm text-zinc-500">
        {!ready ? "앱 푸시가 아직 준비되지 않았어요. 알림은 앱 안 알림함에서 볼 수 있어요." : state ? note[state] : "확인하는 중…"}
      </p>
    </Card>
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
      <DevicePush publicKey={me.pushPublicKey} />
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
            <Toggle label="예약 변경·취소" desc="레슨이 잡히거나 바뀔 때, 취소·변경 신청 결과" checked={s.changes} disabled={off} onChange={(v) => patch({ changes: v })} />
            <Toggle label="수강권 잔여 부족" desc="잔여 2회 이하가 되면" checked={s.lowRemaining} disabled={off} onChange={(v) => patch({ lowRemaining: v })} />
          </>
        ) : (
          <>
            <Toggle label="회원 예약·취소 신청" desc="회원이 예약하거나 취소·변경을 신청하면" checked={s.changes} disabled={off} onChange={(v) => patch({ changes: v })} />
            <Toggle label="오늘 레슨 요약 (아침 7시 무렵)" checked={s.dailySummary} disabled={off} onChange={(v) => patch({ dailySummary: v })} />
            <Toggle label="잔여 2회 이하 회원 알림" checked={s.lowRemaining} disabled={off} onChange={(v) => patch({ lowRemaining: v })} />
          </>
        )}
      </Card>
      <p className="mt-2 px-4 text-xs text-zinc-500">
        끈 항목은 이 기기로 푸시가 오지 않습니다. 예약 변경 소식과 아카데미 공지는 끄더라도 앱 안 알림함에는 남습니다.
      </p>
      {me.role === "MEMBER" && <div className="mt-6 flex justify-end"><WithdrawButton hasAcademy /></div>}
    </>
  );
}
