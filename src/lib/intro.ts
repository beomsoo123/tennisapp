"use client";
/**
 * 첫 실행 흐름: 스플래시(/) → 온보딩(/welcome) → 권한 요청(/permissions) → 로그인(/login) → 회원가입(/signup).
 * 온보딩과 권한 요청은 기기마다 한 번만 보여 준다. 다 보면 이 표시를 남긴다.
 */
const INTRO_KEY = "courtnote.introDone";

export function isIntroDone(): boolean {
  try { return localStorage.getItem(INTRO_KEY) === "1"; } catch { return true; }
}

export function markIntroDone() {
  try { localStorage.setItem(INTRO_KEY, "1"); } catch { /* 저장 못 해도 다음에 한 번 더 보여 줄 뿐이다 */ }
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
  return isIntroDone() ? "/login" : "/welcome";
}
