"use client";
import { createContext, type ReactNode, useCallback, useContext, useMemo, useRef, useState } from "react";
import { cx } from "@/components/ui";

/**
 * 토스트: 화면 아래쪽에 잠깐 떴다 사라지는 알림. 저장·삭제처럼 "됐다"는 것만 알리고, 사용자가 닫을 필요가 없다.
 * 루트 레이아웃에 ToastProvider를 두어 화면을 옮겨도(로그인 → 대시보드 등) 알림이 이어진다.
 * 오류처럼 읽고 고쳐야 하는 내용은 화면 안의 ErrorText로 계속 보여 준다.
 */
type Tone = "success" | "error" | "info";
interface Item { id: number; message: string; tone: Tone; leaving: boolean }
type ToastFn = ((message: string, tone?: Tone) => void) & { error: (message: string) => void };

const ToastContext = createContext<ToastFn | null>(null);
const SHOW_MS = 2600;
const LEAVE_MS = 200;
const MAX = 3;

export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<Item[]>([]);
  const seq = useRef(0);

  const dismiss = useCallback((id: number) => {
    setItems((xs) => xs.map((x) => (x.id === id ? { ...x, leaving: true } : x)));
    setTimeout(() => setItems((xs) => xs.filter((x) => x.id !== id)), LEAVE_MS);
  }, []);

  const toast = useMemo(() => {
    const show = ((message: string, tone: Tone = "success") => {
      const id = ++seq.current;
      setItems((xs) => [...xs.slice(-(MAX - 1)), { id, message, tone, leaving: false }]);
      setTimeout(() => dismiss(id), SHOW_MS);
    }) as ToastFn;
    show.error = (message) => show(message, "error");
    return show;
  }, [dismiss]);

  return (
    <ToastContext.Provider value={toast}>
      {children}
      {/* 휴대폰은 아래 메뉴 위에, 넓은 화면은 아래 가운데에 띄운다. 다크 모드는 회색 변수가 뒤집히므로 색을 직접 적는다. */}
      <div aria-live="polite" role="status"
        className="pointer-events-none fixed inset-x-0 bottom-[calc(6rem+env(safe-area-inset-bottom))] z-[60] flex flex-col items-center gap-2 px-5 sm:bottom-8">
        {items.map((t) => (
          <button key={t.id} type="button" onClick={() => dismiss(t.id)}
            className={cx("pointer-events-auto flex max-w-sm items-center gap-2.5 rounded-2xl bg-[#191f28]/95 px-4 py-3 text-left text-[15px] font-medium text-white shadow-xl backdrop-blur dark:bg-[#3a414c]/95",
              t.leaving ? "animate-toast-out" : "animate-toast-in")}>
            <span aria-hidden className={cx("flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-xs font-bold text-white",
              t.tone === "success" ? "bg-emerald-500" : t.tone === "error" ? "bg-rose-500" : "bg-sky-500")}>
              {t.tone === "success" ? "✓" : t.tone === "error" ? "!" : "i"}
            </span>
            {t.message}
          </button>
        ))}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast(): ToastFn {
  const ctx = useContext(ToastContext);
  if (!ctx) throw new Error("useToast는 ToastProvider 안에서만 쓸 수 있습니다.");
  return ctx;
}
