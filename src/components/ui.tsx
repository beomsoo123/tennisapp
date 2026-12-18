"use client";
import {
  type ButtonHTMLAttributes, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes,
  useLayoutEffect, useRef, useState,
} from "react";

export function cx(...c: (string | false | null | undefined)[]) {
  return c.filter(Boolean).join(" ");
}

/** 크기 클래스는 className으로 덮어쓰면 CSS 순서에 따라 안 먹을 수 있으므로 size로 고른다. */
const BUTTON_SIZE = {
  sm: "rounded-lg px-2.5 py-1.5 text-xs",
  md: "rounded-xl px-4 py-2.5 text-[15px]",
  lg: "w-full rounded-2xl px-4 py-4 text-[16px]",
  icon: "rounded-xl px-3 py-2.5 text-[15px]",
} as const;

export function Button({
  variant = "primary", size = "md", className, ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: "primary" | "secondary" | "danger" | "ghost"; size?: keyof typeof BUTTON_SIZE;
}) {
  const styles = {
    primary: "bg-emerald-600 text-white hover:bg-emerald-700 disabled:bg-emerald-200 disabled:text-white",
    secondary: "bg-zinc-200/70 text-zinc-700 hover:bg-zinc-200 disabled:text-zinc-400",
    danger: "bg-rose-50 text-rose-600 hover:bg-rose-100 disabled:text-rose-300",
    ghost: "text-zinc-600 hover:bg-zinc-100",
  }[variant];
  return (
    <button
      {...props}
      className={cx("inline-flex items-center justify-center font-semibold transition active:scale-[0.97] disabled:cursor-not-allowed disabled:active:scale-100", BUTTON_SIZE[size], styles, className)}
    />
  );
}

export function Field({ label, children, hint }: { label: string; children: ReactNode; hint?: string }) {
  return (
    <label className="block">
      <span className="mb-1.5 block text-[13px] font-medium text-zinc-600">{label}</span>
      {children}
      {hint && <span className="mt-1.5 block text-xs text-zinc-500">{hint}</span>}
    </label>
  );
}

const inputCls = "w-full rounded-xl border border-zinc-200 bg-white px-4 py-3 text-[16px] sm:text-[15px] text-zinc-900 outline-none transition placeholder:text-zinc-400 focus:border-emerald-500 focus:ring-4 focus:ring-emerald-500/15";

export function Input(props: InputHTMLAttributes<HTMLInputElement>) {
  return <input {...props} className={cx(inputCls, props.className)} />;
}

export function Select(props: SelectHTMLAttributes<HTMLSelectElement>) {
  return <select {...props} className={cx(inputCls, props.className)} />;
}

export function Textarea(props: React.TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return <textarea {...props} className={cx(inputCls, "min-h-20", props.className)} />;
}

/** flush: 안쪽 여백 없이 목록을 카드 끝까지 채울 때. className의 p-0은 기본 여백을 이기지 못하므로 따로 둔다. */
export function Card({ children, className, flush }: { children: ReactNode; className?: string; flush?: boolean }) {
  return <div className={cx("rounded-3xl bg-white", flush ? "overflow-hidden" : "p-5 sm:p-6", className)}>{children}</div>;
}

export function ErrorText({ error }: { error?: string | null }) {
  if (!error) return null;
  return <p role="alert" className="rounded-xl bg-rose-50 px-4 py-3 text-sm font-medium text-rose-600">{error}</p>;
}

export function Badge({ children, tone = "zinc" }: { children: ReactNode; tone?: "zinc" | "green" | "amber" | "rose" | "sky" }) {
  const t = {
    zinc: "bg-zinc-100 text-zinc-600", green: "bg-emerald-50 text-emerald-700",
    amber: "bg-amber-50 text-amber-800", rose: "bg-rose-50 text-rose-600", sky: "bg-sky-50 text-sky-800",
  }[tone];
  return <span className={cx("inline-flex shrink-0 items-center rounded-md px-2 py-0.5 text-xs font-semibold", t)}>{children}</span>;
}

export function Modal({ open, onClose, title, children }: { open: boolean; onClose: () => void; title: string; children: ReactNode }) {
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 sm:items-center sm:p-4" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className="max-h-[90dvh] w-full overflow-y-auto rounded-t-[28px] bg-white px-6 pt-3 pb-[max(1.5rem,env(safe-area-inset-bottom))] shadow-2xl sm:max-w-lg sm:rounded-[28px] sm:pt-6"
        onClick={(e) => e.stopPropagation()}
      >
        {/* 휴대폰에서는 아래에서 올라오는 시트라 손잡이를 보여 준다. */}
        <div className="mx-auto mb-4 h-1 w-10 rounded-full bg-zinc-200 sm:hidden" aria-hidden />
        <div className="mb-5 flex items-center justify-between">
          <h2 className="text-xl font-bold tracking-tight">{title}</h2>
          <button aria-label="닫기" onClick={onClose} className="-mr-2 flex h-9 w-9 items-center justify-center rounded-full text-zinc-400 hover:bg-zinc-100">✕</button>
        </div>
        {children}
      </div>
    </div>
  );
}

export function PageHeader({ title, action }: { title: string; action?: ReactNode }) {
  return (
    <div className="mb-5 flex items-center justify-between gap-2 sm:mb-6">
      <h1 className="text-[26px] font-bold tracking-tight text-zinc-900">{title}</h1>
      {action}
    </div>
  );
}

export function Empty({ children }: { children: ReactNode }) {
  return <p className="py-10 text-center text-[15px] text-zinc-400">{children}</p>;
}

/**
 * 세그먼트 컨트롤: 2~4개 중 하나를 고르는 버튼 묶음. 고른 칸 아래로 흰 알약이 미끄러져 따라간다.
 * 칸 너비는 모두 같다. 키보드 ←/→ 로도 고를 수 있다 (라디오 버튼 묶음과 같은 동작).
 */
export function SegmentedControl<T extends string>({
  options, value, onChange, label, disabled, size = "md", className,
}: {
  options: readonly { value: T; label: ReactNode }[];
  value: T;
  onChange: (v: T) => void;
  /** 화면 읽기 프로그램에 알려 줄 이름 */
  label: string;
  disabled?: boolean;
  size?: "sm" | "md";
  className?: string;
}) {
  const index = Math.max(0, options.findIndex((o) => o.value === value));
  const n = options.length;

  function onKeyDown(e: React.KeyboardEvent<HTMLDivElement>) {
    const step = e.key === "ArrowRight" || e.key === "ArrowDown" ? 1 : e.key === "ArrowLeft" || e.key === "ArrowUp" ? -1 : 0;
    if (!step || disabled) return;
    e.preventDefault();
    const next = (index + step + n) % n;
    onChange(options[next].value);
    (e.currentTarget.querySelectorAll<HTMLButtonElement>("[role=radio]")[next])?.focus();
  }

  return (
    <div role="radiogroup" aria-label={label} aria-disabled={disabled || undefined} onKeyDown={onKeyDown}
      className={cx("relative grid rounded-xl bg-zinc-200/70 p-1", disabled && "opacity-60", className)}
      style={{ gridTemplateColumns: `repeat(${n}, minmax(0, 1fr))` }}>
      <span aria-hidden
        className="absolute inset-y-1 left-1 rounded-lg bg-white shadow-sm transition-transform duration-300 ease-[cubic-bezier(.3,1.3,.5,1)] motion-reduce:transition-none"
        style={{ width: `calc((100% - 0.5rem) / ${n})`, transform: `translateX(${index * 100}%)` }} />
      {options.map((o, i) => (
        <button key={o.value} type="button" role="radio" aria-checked={i === index} tabIndex={i === index ? 0 : -1}
          disabled={disabled} onClick={() => onChange(o.value)}
          className={cx("relative z-10 truncate rounded-lg font-semibold transition-colors disabled:cursor-not-allowed",
            size === "sm" ? "px-3 py-1.5 text-sm" : "px-3 py-2 text-[15px]",
            i === index ? "text-zinc-900" : "text-zinc-500 hover:text-zinc-700")}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

/**
 * 탭 전환: 아래 내용을 바꿔 보여 주는 탭 줄. 고른 탭 아래 밑줄이 옆 탭으로 미끄러진다.
 * 탭마다 글자 길이가 달라서 밑줄 위치·너비는 실제 탭 크기를 재서 맞춘다 (창 크기가 바뀌면 다시 잰다).
 * 키보드 ←/→ 로도 옮길 수 있다.
 */
export function Tabs<T extends string>({
  tabs, value, onChange, label, className,
}: {
  tabs: readonly { value: T; label: ReactNode; count?: number }[];
  value: T;
  onChange: (v: T) => void;
  label: string;
  className?: string;
}) {
  const listRef = useRef<HTMLDivElement>(null);
  const [bar, setBar] = useState<{ left: number; width: number } | null>(null);
  const index = Math.max(0, tabs.findIndex((t) => t.value === value));

  useLayoutEffect(() => {
    const list = listRef.current;
    if (!list) return;
    const measure = () => {
      const el = list.querySelectorAll<HTMLElement>("[role=tab]")[index];
      if (el) setBar({ left: el.offsetLeft, width: el.offsetWidth });
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(list);
    return () => ro.disconnect();
  }, [index, tabs.length]);

  function onKeyDown(e: React.KeyboardEvent<HTMLDivElement>) {
    const step = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
    if (!step) return;
    e.preventDefault();
    const next = (index + step + tabs.length) % tabs.length;
    onChange(tabs[next].value);
    listRef.current?.querySelectorAll<HTMLButtonElement>("[role=tab]")[next]?.focus();
  }

  return (
    <div ref={listRef} role="tablist" aria-label={label} onKeyDown={onKeyDown}
      className={cx("relative flex gap-5 border-b border-zinc-100", className)}>
      {tabs.map((t, i) => (
        <button key={t.value} type="button" role="tab" aria-selected={i === index} tabIndex={i === index ? 0 : -1}
          onClick={() => onChange(t.value)}
          className={cx("-mb-px pb-3 pt-1 text-[16px] font-bold tracking-tight transition-colors",
            i === index ? "text-zinc-900" : "text-zinc-400 hover:text-zinc-600")}>
          {t.label}
          {t.count !== undefined && <span className={cx("ml-1.5 text-sm font-semibold tabular-nums", i === index ? "text-emerald-600" : "text-zinc-400")}>{t.count}</span>}
        </button>
      ))}
      {bar && (
        <span aria-hidden
          className="absolute -bottom-px h-0.5 rounded-full bg-zinc-900 transition-all duration-300 ease-out motion-reduce:transition-none"
          style={{ left: bar.left, width: bar.width }} />
      )}
    </div>
  );
}
