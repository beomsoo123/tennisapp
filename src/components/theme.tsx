"use client";
import { useSyncExternalStore } from "react";
import { cx } from "@/components/ui";
import { THEME_KEY } from "@/lib/theme";

/**
 * 다크 모드. <html data-theme="light|dark">로 켜고 끄며, 고른 값은 localStorage에 남긴다.
 * 한 번도 고른 적 없으면 기기 설정(prefers-color-scheme)을 따른다.
 * 첫 화면이 번쩍이지 않게 루트 레이아웃의 THEME_SCRIPT(src/lib/theme.ts)가 그리기 전에 값을 먼저 넣는다.
 */

type Theme = "light" | "dark";
const listeners = new Set<() => void>();
const read = (): Theme => (document.documentElement.dataset.theme === "dark" ? "dark" : "light");

function subscribe(fn: () => void) {
  listeners.add(fn);
  return () => { listeners.delete(fn); };
}

function setTheme(t: Theme) {
  document.documentElement.dataset.theme = t;
  try { localStorage.setItem(THEME_KEY, t); } catch { /* 저장 못 해도 이번 화면에는 적용된다 */ }
  listeners.forEach((fn) => fn());
}

/** 해·달 토글. 누르면 해와 달이 돌며 자리를 바꾼다. 서버 렌더링 때는 어떤 테마인지 모르므로 빈 버튼을 그린다. */
export function ThemeToggle({ className }: { className?: string }) {
  const theme = useSyncExternalStore(subscribe, read, () => null);
  const dark = theme === "dark";
  const icon = "absolute inset-0 m-auto h-5 w-5 transition-all duration-500 ease-out";
  return (
    <button type="button" onClick={() => setTheme(dark ? "light" : "dark")}
      aria-label={dark ? "밝은 화면으로" : "어두운 화면으로"} title={dark ? "밝은 화면으로" : "어두운 화면으로"}
      className={cx("relative h-12 w-12 shrink-0 overflow-hidden rounded-full text-zinc-600 hover:bg-zinc-100", className)}>
      {theme !== null && (
        <>
          {/* 해 */}
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" aria-hidden
            className={cx(icon, "text-amber-500", dark ? "translate-y-6 rotate-90 opacity-0" : "translate-y-0 rotate-0 opacity-100")}>
            <circle cx="12" cy="12" r="4" />
            <path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M4.93 19.07l1.41-1.41M17.66 6.34l1.41-1.41" />
          </svg>
          {/* 달 */}
          <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden
            className={cx(icon, "text-violet-300", dark ? "translate-y-0 rotate-0 opacity-100" : "-translate-y-6 -rotate-90 opacity-0")}>
            <path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8Z" />
          </svg>
        </>
      )}
    </button>
  );
}
