"use client";
import { IconTile, type IconName } from "@/components/icons";
import { useRouter } from "next/navigation";
import { useSyncExternalStore } from "react";
import { FlowTransition } from "@/components/transition";
import { Button } from "@/components/ui";
import { homePath } from "@/lib/intro";

type Permission = NotificationPermission | "unsupported";

/** 알림을 켜면 받는 것 */
const ALERTS: readonly (readonly [IconName, string])[] = [
  ["clock", "레슨 전날 저녁, 시작 전 알림"],
  ["repeat", "예약이 바뀌거나 취소될 때"],
  ["ticket", "수강권 잔여가 얼마 남지 않았을 때"],
];

/** 브라우저가 알려 주는 지금 알림 권한. 서버 렌더링 때는 모르므로 null. */
function readPermission(): Permission {
  return typeof Notification === "undefined" ? "unsupported" : Notification.permission;
}
const noop = () => () => {};

/**
 * 권한 요청: 이 앱이 쓰는 권한은 알림뿐이다 (레슨 전날·시작 전, 예약 변경).
 * 허용하든 나중에 하든 로그인(또는 앱 안)으로 넘어간다. 아직 묻지 않은 기기에서만 이 화면이 나온다.
 */
export default function PermissionsPage() {
  const router = useRouter();
  const permission = useSyncExternalStore(noop, readPermission, () => null);

  async function next() {
    router.replace(await homePath());
  }

  async function allow() {
    if (permission === "default") {
      try { await Notification.requestPermission(); } catch { /* 거절·차단돼도 그대로 진행한다 */ }
    }
    next();
  }

  const note = permission === "unsupported"
    ? "이 브라우저는 알림을 지원하지 않습니다. 휴대폰에서는 홈 화면에 추가한 뒤 켤 수 있어요."
    : permission === "denied"
      ? "알림이 꺼져 있습니다. 기기나 브라우저 설정에서 켤 수 있어요."
      : permission === "granted"
        ? "알림이 이미 켜져 있습니다."
        : null;

  return (
    <FlowTransition>
      <div className="flex flex-1 flex-col gap-6">
        <div className="flex flex-1 flex-col justify-center gap-6">
          <div className="flex flex-col gap-2 px-4">
            <h1 className="text-2xl font-bold tracking-tight">알림을 켜 주세요</h1>
            <p className="text-[15px] text-zinc-500">레슨을 놓치지 않게 필요한 때만 알려 드려요.</p>
          </div>
          <ul className="flex flex-col gap-2 rounded-3xl bg-white p-4">
            {ALERTS.map(([icon, text]) => (
              <li key={text} className="flex min-h-12 items-center gap-4">
                <IconTile name={icon} />
                <span className="text-[15px] font-medium">{text}</span>
              </li>
            ))}
          </ul>
          {note && <p className="px-4 text-sm text-zinc-500">{note}</p>}
        </div>
        <div className="flex flex-col gap-2">
          {permission === "default" ? (
            <>
              <Button size="lg" onClick={allow}>알림 허용하기</Button>
              <Button size="lg" variant="ghost" onClick={next}>나중에 하기</Button>
            </>
          ) : (
            <Button size="lg" onClick={next}>계속하기</Button>
          )}
          <p className="px-4 text-center text-xs text-zinc-400">알림 설정 화면에서 언제든 바꿀 수 있습니다.</p>
        </div>
      </div>
    </FlowTransition>
  );
}
