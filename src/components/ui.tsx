"use client";
import { IconTile, type IconName } from "@/components/icons";
import {
  type ButtonHTMLAttributes, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes,
  useCallback, useEffect, useId, useLayoutEffect, useRef, useState,
} from "react";

export function cx(...c: (string | false | null | undefined)[]) {
  return c.filter(Boolean).join(" ");
}

/** 크기 클래스는 className으로 덮어쓰면 CSS 순서에 따라 안 먹을 수 있으므로 size로 고른다. */
/**
 * 모든 버튼은 터치 영역이 48px(min-h-12) 이상이다. 높이는 패딩이 아니라 min-h로 정해 여백 규칙(8·16·24)을 지킨다.
 * sm은 글자만 작고 높이는 같다.
 */
const BUTTON_SIZE = {
  sm: "min-h-12 rounded-xl px-4 text-sm",
  md: "min-h-12 rounded-xl px-4 text-[15px]",
  lg: "min-h-14 w-full rounded-2xl px-4 text-[16px]",
  icon: "min-h-12 min-w-12 rounded-xl px-4 text-[15px]",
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
      <span className="mb-2 block text-[13px] font-medium text-zinc-600">{label}</span>
      {children}
      {hint && <span className="mt-2 block text-xs text-zinc-500">{hint}</span>}
    </label>
  );
}

const inputCls = "min-h-12 w-full rounded-xl border border-zinc-200 bg-white px-4 py-2 text-[16px] sm:text-[15px] text-zinc-900 outline-none transition placeholder:text-zinc-400 focus:border-emerald-500 focus:ring-4 focus:ring-emerald-500/15";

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
  return <div className={cx("rounded-3xl bg-white", flush ? "overflow-hidden" : "p-4", className)}>{children}</div>;
}

export function ErrorText({ error }: { error?: string | null }) {
  if (!error) return null;
  return <p role="alert" className="rounded-xl bg-rose-50 p-4 text-sm font-medium text-rose-600">{error}</p>;
}

export function Badge({ children, tone = "zinc" }: { children: ReactNode; tone?: "zinc" | "green" | "amber" | "rose" | "sky" }) {
  const t = {
    zinc: "bg-zinc-100 text-zinc-600", green: "bg-emerald-50 text-emerald-700",
    amber: "bg-amber-50 text-amber-800", rose: "bg-rose-50 text-rose-600", sky: "bg-sky-50 text-sky-800",
  }[tone];
  return <span className={cx("inline-flex h-6 shrink-0 items-center rounded-md px-2 text-xs font-semibold", t)}>{children}</span>;
}

export function Modal({ open, onClose, title, children }: { open: boolean; onClose: () => void; title: string; children: ReactNode }) {
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 sm:items-center sm:p-6" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className="max-h-[90dvh] w-full overflow-y-auto rounded-t-[28px] bg-white px-4 pt-2 pb-[max(1.5rem,env(safe-area-inset-bottom))] shadow-2xl sm:max-w-lg sm:rounded-[28px] sm:pt-6"
        onClick={(e) => e.stopPropagation()}
      >
        {/* 휴대폰에서는 아래에서 올라오는 시트라 손잡이를 보여 준다. */}
        <div className="mx-auto mb-2 h-1 w-10 rounded-full bg-zinc-200 sm:hidden" aria-hidden />
        <div className="mb-6 flex items-center justify-between">
          <h2 className="text-xl font-bold tracking-tight">{title}</h2>
          <button aria-label="닫기" onClick={onClose} className="-mr-4 flex h-12 w-12 items-center justify-center rounded-full text-zinc-400 hover:bg-zinc-100">✕</button>
        </div>
        {children}
      </div>
    </div>
  );
}

export function PageHeader({ title, action }: { title: string; action?: ReactNode }) {
  return (
    <div className="mb-6 flex items-center justify-between gap-2 pl-4">
      <h1 className="text-[26px] font-bold tracking-tight text-zinc-900">{title}</h1>
      {action}
    </div>
  );
}

/** 빈 상태 (설명만 있는 짧은 버전). 제목·버튼이 필요하면 EmptyState를 쓴다. */
export function Empty({ children }: { children: ReactNode }) {
  return <EmptyState description={children} />;
}

/**
 * 빈 상태: 보여 줄 것이 없을 때 이유와 다음 할 일을 알려 준다.
 * 그림·제목·설명은 한 묶음(8), 버튼은 다른 묶음(24)이다.
 */
export function EmptyState({ icon = "note", title, description, action }: {
  icon?: IconName; title?: string; description?: ReactNode; action?: ReactNode;
}) {
  return (
    <div className="flex flex-col items-center gap-6 px-4 py-6 text-center">
      <div className="flex flex-col items-center gap-2">
        <IconTile name={icon} />
        {title && <p className="text-[16px] font-bold tracking-tight text-zinc-800">{title}</p>}
        {description && <p className="text-sm text-zinc-500">{description}</p>}
      </div>
      {action}
    </div>
  );
}

/** 오류 상태: 불러오지 못했을 때 이유와 [다시 시도]를 보여 준다. */
export function ErrorState({ message, onRetry, title = "불러오지 못했어요" }: {
  message?: string | null; onRetry?: () => void; title?: string;
}) {
  return (
    <div role="alert" className="flex flex-col items-center gap-6 rounded-3xl bg-white px-4 py-6 text-center">
      <div className="flex flex-col items-center gap-2">
        <IconTile name="alert" tone="danger" />
        <p className="text-[16px] font-bold tracking-tight text-zinc-800">{title}</p>
        <p className="text-sm text-zinc-500">{message ?? "잠시 후 다시 시도해 주세요."}<br />인터넷 연결을 확인해 주세요.</p>
      </div>
      {onRetry && <Button variant="secondary" onClick={onRetry}>다시 시도</Button>}
    </div>
  );
}

/** 스켈레톤: 내용이 들어올 자리를 회색 막대로 먼저 그린다. */
export function Skeleton({ className }: { className?: string }) {
  return <div aria-hidden className={cx("animate-shimmer rounded-lg bg-zinc-200", className)} />;
}

/** 불러오는 동안 화면 읽기 프로그램에 알려 주는 틀 */
export function SkeletonScreen({ children, label = "불러오는 중" }: { children: ReactNode; label?: string }) {
  return (
    <div role="status" aria-label={label} className="flex flex-col gap-6">
      {children}
      <span className="sr-only">{label}</span>
    </div>
  );
}

/** 자주 쓰는 모양: 제목 줄 + 카드 안 목록 */
export function SkeletonList({ rows = 4, withHeader = true }: { rows?: number; withHeader?: boolean }) {
  return (
    <SkeletonScreen>
      {withHeader && <Skeleton className="ml-4 h-8 w-32" />}
      <div className="flex flex-col rounded-3xl bg-white">
        {Array.from({ length: rows }, (_, i) => (
          <div key={i} className="flex items-center gap-4 border-b border-zinc-100 p-4 last:border-b-0">
            <div className="flex flex-1 flex-col gap-2">
              <Skeleton className="h-4 w-24" />
              <Skeleton className="h-4 w-40" />
            </div>
            <Skeleton className="h-6 w-16" />
          </div>
        ))}
      </div>
    </SkeletonScreen>
  );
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
      className={cx("relative grid rounded-xl bg-zinc-200/70", disabled && "opacity-60", className)}
      style={{ gridTemplateColumns: `repeat(${n}, minmax(0, 1fr))` }}>
      <span aria-hidden
        className="absolute inset-y-1 left-1 rounded-lg bg-white shadow-sm transition-transform duration-300 ease-[cubic-bezier(.3,1.3,.5,1)] motion-reduce:transition-none"
        style={{ width: `calc(100% / ${n} - 0.5rem)`, transform: `translateX(calc(${index * 100}% + ${index * 0.5}rem))` }} />
      {options.map((o, i) => (
        <button key={o.value} type="button" role="radio" aria-checked={i === index} tabIndex={i === index ? 0 : -1}
          disabled={disabled} onClick={() => onChange(o.value)}
          className={cx("relative z-10 truncate rounded-lg font-semibold transition-colors disabled:cursor-not-allowed",
            size === "sm" ? "h-12 px-2 text-sm" : "h-12 px-2 text-[15px]",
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
      className={cx("relative flex gap-6 border-b border-zinc-100", className)}>
      {tabs.map((t, i) => (
        <button key={t.value} type="button" role="tab" aria-selected={i === index} tabIndex={i === index ? 0 : -1}
          onClick={() => onChange(t.value)}
          className={cx("-mb-px flex h-12 items-center text-[16px] font-bold tracking-tight transition-colors",
            i === index ? "text-zinc-900" : "text-zinc-400 hover:text-zinc-600")}>
          {t.label}
          {t.count !== undefined && <span className={cx("ml-2 text-sm font-semibold tabular-nums", i === index ? "text-emerald-600" : "text-zinc-400")}>{t.count}</span>}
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

/** 칸을 좌우로 흔든다. 같은 칸을 연달아 틀려도 다시 흔들리게 애니메이션을 지웠다가 붙인다. */
function shakeElement(el: HTMLElement | null) {
  if (!el) return;
  el.classList.remove("animate-shake");
  void el.offsetWidth; // 브라우저가 지운 상태를 한 번 그리게 해야 애니메이션이 처음부터 다시 돈다.
  el.classList.add("animate-shake");
  navigator.vibrate?.(30);
}

/**
 * 플로팅 라벨 입력창: 비어 있으면 이름표가 칸 안에 있다가, 누르거나 입력하면 위로 작게 올라간다.
 * - invalid: 빨간 테두리로 틀린 칸을 표시한다.
 * - shake: 값이 바뀔 때마다 칸을 흔든다 (서버가 틀렸다고 답했을 때 부모가 숫자를 올린다).
 *   브라우저 기본 검사(필수 칸 비움, 이메일 형식 등)에 걸려도 흔든다.
 * - type="password"면 오른쪽에 눈 아이콘이 생겨 비밀번호를 보였다 숨길 수 있다.
 */
export function FloatingInput({
  label, hint, invalid, shake, type = "text", id, className, onInvalid, ...props
}: InputHTMLAttributes<HTMLInputElement> & { label: string; hint?: string; invalid?: boolean; shake?: number }) {
  const auto = useId();
  const inputId = id ?? auto;
  const boxRef = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(false);
  const [nativeInvalid, setNativeInvalid] = useState(false);
  const isPassword = type === "password";
  const bad = invalid || nativeInvalid;

  const doShake = useCallback(() => shakeElement(boxRef.current), []);
  useEffect(() => { if (shake) doShake(); }, [shake, doShake]);

  return (
    <div>
      <div ref={boxRef} className="relative">
        <input {...props} id={inputId} type={isPassword && visible ? "text" : type} placeholder=" "
          aria-invalid={bad || undefined} aria-describedby={hint ? `${inputId}-hint` : undefined}
          onInvalid={(e) => { setNativeInvalid(true); doShake(); onInvalid?.(e); }}
          onInput={() => nativeInvalid && setNativeInvalid(false)}
          className={cx("peer h-14 w-full rounded-xl border bg-white px-4 pb-2 pt-6 text-[16px] text-zinc-900 outline-none transition",
            "focus:ring-4", isPassword && "pr-12",
            bad ? "border-rose-400 focus:border-rose-500 focus:ring-rose-500/15" : "border-zinc-200 focus:border-emerald-500 focus:ring-emerald-500/15",
            className)} />
        <label htmlFor={inputId}
          className={cx("pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-[16px] text-zinc-400 transition-all duration-150",
            "peer-focus:top-4 peer-focus:text-xs peer-focus:font-medium",
            "peer-[:not(:placeholder-shown)]:top-4 peer-[:not(:placeholder-shown)]:text-xs peer-[:not(:placeholder-shown)]:font-medium",
            "peer-autofill:top-4 peer-autofill:text-xs",
            bad ? "peer-focus:text-rose-500" : "peer-focus:text-emerald-600")}>
          {label}
        </label>
        {isPassword && (
          <button type="button" onClick={() => setVisible((v) => !v)}
            aria-label={visible ? "비밀번호 숨기기" : "비밀번호 보기"} aria-pressed={visible}
            className="absolute right-1 top-1/2 flex h-12 w-12 -translate-y-1/2 items-center justify-center rounded-full text-zinc-400 hover:bg-zinc-100 hover:text-zinc-600">
            <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
              <path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12Z" />
              <circle cx="12" cy="12" r="3" />
              {!visible && <path d="M4 4l16 16" />}
            </svg>
          </button>
        )}
      </div>
      {hint && <p id={`${inputId}-hint`} className={cx("mt-2 px-4 text-xs", bad ? "text-rose-500" : "text-zinc-500")}>{hint}</p>}
    </div>
  );
}

/**
 * 스테퍼: − / + 버튼으로 숫자를 하나씩 바꾼다. 버튼을 누르고 있으면 점점 빠르게 계속 바뀐다.
 * 가운데 숫자는 직접 입력할 수도 있고, 칸을 벗어나면 [min, max] 안으로 맞춘다.
 */
export function Stepper({
  value, onChange, min = 0, max = Number.MAX_SAFE_INTEGER, step = 1, unit, label, disabled, className,
}: {
  value: number; onChange: (v: number) => void; min?: number; max?: number; step?: number;
  unit?: string; label: string; disabled?: boolean; className?: string;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  const valueRef = useRef(value);
  useLayoutEffect(() => { valueRef.current = value; }, [value]);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const clamp = (n: number) => Math.min(max, Math.max(min, n));

  const stop = useCallback(() => { if (timer.current) clearTimeout(timer.current); timer.current = null; }, []);
  useEffect(() => stop, [stop]);

  function bump(dir: 1 | -1) {
    const next = clamp(valueRef.current + dir * step);
    // 누르고 있는 동안에는 다시 그려지기 전에 다음 반복이 올 수 있으므로 바로 기억해 둔다.
    if (next !== valueRef.current) { valueRef.current = next; onChange(next); }
    // 끝에 닿으면 버튼이 꺼져 손을 떼는 이벤트가 안 올 수 있으므로 반복을 여기서 멈춘다.
    else stop();
  }
  /** 누르고 있으면 0.4초 뒤부터 반복하고, 반복할수록 간격을 줄인다. */
  function hold(dir: 1 | -1) {
    bump(dir);
    let delay = 400;
    const tick = () => {
      bump(dir);
      delay = Math.max(50, delay * 0.8);
      timer.current = setTimeout(tick, delay);
    };
    timer.current = setTimeout(tick, delay);
  }


  return (
    <div role="group" aria-label={label} className={cx("flex items-center gap-2 rounded-2xl border border-zinc-200 bg-white p-2", disabled && "opacity-60", className)}>
      <StepButton label={`${label} 줄이기`} disabled={disabled || value <= min} onHold={() => hold(-1)} onStop={stop} onStep={() => bump(-1)}>−</StepButton>
      <label className="flex min-w-0 flex-1 items-baseline justify-center gap-2">
        <input inputMode="numeric" aria-label={label} disabled={disabled}
          value={draft ?? String(value)}
          onChange={(e) => setDraft(e.target.value.replace(/[^0-9]/g, ""))}
          onBlur={() => { if (draft !== null) { onChange(clamp(Number(draft) || min)); setDraft(null); } }}
          onKeyDown={(e) => {
            if (e.key === "ArrowUp") { e.preventDefault(); bump(1); }
            if (e.key === "ArrowDown") { e.preventDefault(); bump(-1); }
            if (e.key === "Enter") (e.target as HTMLInputElement).blur();
          }}
          className="w-full min-w-0 bg-transparent text-center text-xl font-bold tabular-nums text-zinc-900 outline-none"
          style={{ width: `${Math.max(2, (draft ?? String(value)).length) + 1}ch` }} />
        {unit && <span className="shrink-0 text-sm font-medium text-zinc-500">{unit}</span>}
      </label>
      <StepButton label={`${label} 늘리기`} disabled={disabled || value >= max} onHold={() => hold(1)} onStop={stop} onStep={() => bump(1)}>+</StepButton>
    </div>
  );
}

function StepButton({ label, disabled, onHold, onStop, onStep, children }: {
  label: string; disabled?: boolean; onHold: () => void; onStop: () => void; onStep: () => void; children: ReactNode;
}) {
  return (
    <button type="button" aria-label={label} disabled={disabled}
      onPointerDown={(e) => { if (e.button === 0) { e.preventDefault(); onHold(); } }}
      onPointerUp={onStop} onPointerLeave={onStop} onPointerCancel={onStop}
      // 키보드(Enter/Space)로 누를 때는 pointer 이벤트가 없으므로 click으로 한 번만 바꾼다.
      onClick={(e) => { if (e.detail === 0) onStep(); }}
      onContextMenu={(e) => e.preventDefault()}
      className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-zinc-100 text-xl font-semibold text-zinc-700 transition hover:bg-zinc-200 active:scale-95 disabled:opacity-35 disabled:active:scale-100">
      {children}
    </button>
  );
}

/**
 * 레인지 슬라이더: 손잡이를 끌어 값을 고른다. 브라우저 기본 range 입력에 모양만 입혀
 * 키보드(←/→, PageUp/Down)와 화면 읽기 프로그램을 그대로 쓴다.
 * marks를 주면 아래에 자주 쓰는 값 바로가기가 생긴다.
 */
export function RangeSlider({
  value, onChange, min, max, step = 1, label, format, marks, disabled,
}: {
  value: number; onChange: (v: number) => void; min: number; max: number; step?: number;
  label: string; format: (v: number) => string; marks?: { value: number; label: string }[]; disabled?: boolean;
}) {
  const pct = ((Math.min(max, Math.max(min, value)) - min) / (max - min)) * 100;
  return (
    <div className={cx(disabled && "opacity-60")}>
      <div className="mb-2 flex items-baseline justify-between">
        <span className="text-[22px] font-bold tracking-tight tabular-nums text-zinc-900">{format(value)}</span>
      </div>
      <input type="range" className="range-slider w-full" aria-label={label} aria-valuetext={format(value)}
        min={min} max={max} step={step} value={value} disabled={disabled}
        onChange={(e) => onChange(Number(e.target.value))}
        style={{ "--fill": `${pct}%` } as React.CSSProperties} />
      {marks && (
        <div className="mt-2 flex flex-wrap gap-2">
          {marks.map((m) => (
            <button key={m.value} type="button" disabled={disabled} onClick={() => onChange(m.value)}
              className={cx("h-12 rounded-full px-4 text-sm font-semibold transition active:scale-95",
                m.value === value ? "bg-emerald-600 text-white" : "bg-zinc-100 text-zinc-600 hover:bg-zinc-200")}>
              {m.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}


const WEEKDAY_NAMES = ["일", "월", "화", "수", "목", "금", "토"];

/**
 * 요일 고르기: 월~일 7개 버튼을 눌러 켜고 끈다 (0=일 ~ 6=토, 화면에는 월요일부터).
 * locked면 바꿀 수 없고 고른 요일만 보여 준다 (상품에 요일이 정해진 정기형 결제 등록).
 */
export function WeekdayPicker({ value, onChange, label, locked = false }: {
  value: number[]; onChange?: (next: number[]) => void; label: string; locked?: boolean;
}) {
  const toggle = (w: number) =>
    onChange?.(value.includes(w) ? value.filter((x) => x !== w) : [...value, w].sort((a, b) => a - b));
  return (
    <div role="group" aria-label={label} className="flex gap-2">
      {[1, 2, 3, 4, 5, 6, 0].map((w) => {
        const on = value.includes(w);
        return (
          <button key={w} type="button" aria-pressed={on} disabled={locked} onClick={() => toggle(w)}
            className={cx("h-12 min-w-0 flex-1 rounded-xl border text-[15px] transition active:scale-95 disabled:active:scale-100",
              on ? "border-emerald-600 bg-emerald-600 font-semibold text-white" : "border-zinc-200 bg-white text-zinc-700",
              locked && !on && "opacity-40")}>
            {WEEKDAY_NAMES[w]}
          </button>
        );
      })}
    </div>
  );
}

/** "화·목"처럼 요일 이름을 이어 붙인다 (월요일부터) */
export const weekdaysLabel = (days: number[]) =>
  [...days].sort((a, b) => ((a + 6) % 7) - ((b + 6) % 7)).map((w) => WEEKDAY_NAMES[w]).join("·");
