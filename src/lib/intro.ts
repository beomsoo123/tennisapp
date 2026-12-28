"use client";
/**
 * 첫 화면 흐름: 스플래시(/) → 온보딩(/welcome) → 권한 요청(/permissions, 아직 묻지 않았을 때만) → 갈 곳.
 * 온보딩은 앱을 켤 때마다 보여 준다. 온보딩에서 "앞으로 이 화면 보지 않기"를 고르면 그 기기에서는 건너뛴다.
 */
const HIDE_KEY = "courtnote.introHidden";

export function isIntroHidden(): boolean {
  try { return localStorage.getItem(HIDE_KEY) === "1"; } catch { return false; }
}

export function hideIntro() {
  try { localStorage.setItem(HIDE_KEY, "1"); } catch { /* 저장 못 하면 다음에도 보여 줄 뿐이다 */ }
}

/** 알림 권한을 아직 묻지 않았는지. 이미 허용·거절했거나 지원하지 않으면 권한 화면을 건너뛴다. */
export function shouldAskPermission(): boolean {
  return typeof Notification !== "undefined" && Notification.permission === "default";
}

/** 로그인 상태에 따라 갈 곳. 401 자동 이동이 있는 api() 대신 fetch로 조용히 확인한다. */
export async function homePath(): Promise<string> {
  try {
    const res = await fetch("/api/me", { credentials: "same-origin" });
    if (res.ok) {
      const me = (await res.json()) as { role: string };
      return me.role === "ACADEMY" ? "/dashboard" : "/calendar";
    }
    const err = (await res.json().catch(() => ({})))?.error;
    if (res.status === 403 && err?.code === "NO_ACADEMY") return "/join";
  } catch { /* 네트워크 오류면 로그인 화면에서 다시 시도한다 */ }
  return "/login";
}
