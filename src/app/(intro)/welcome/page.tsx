"use client";
import { Icon } from "@/components/icons";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { FlowTransition } from "@/components/transition";
import { Button, cx } from "@/components/ui";
import { APP_NAME } from "@/lib/brand";
import { hideIntro, homePath, shouldAskPermission } from "@/lib/intro";

/**
 * 온보딩 소개 장면. 앱을 켤 때마다 나오고, 손가락으로 옆으로 넘기거나 [다음]을 누른다.
 * 그림은 public/onboarding/의 마크 모양 타일(초록 둥근 사각형 + 흰 원 + 그림)이다.
 */
const SLIDES = [
  { image: "/onboarding/welcome.svg", title: `${APP_NAME}에 오신 걸 환영해요`, body: "수강권 잔여 횟수와 레슨 일정을\n한 권의 노트처럼 한곳에서 봅니다." },
  { image: "/onboarding/clock.svg", title: "비어 있는 시간을 바로 찾아요", body: "가능 시간에서 날짜와 시각을 고르면\n그 시간으로 바로 예약됩니다." },
  { image: "/onboarding/link.svg", title: "코드 하나로 아카데미에 연결", body: "가입한 뒤 아카데미에서 받은 6자리 코드를 넣으면\n내 수강권이 바로 보입니다." },
] as const;

export default function WelcomePage() {
  const router = useRouter();
  const trackRef = useRef<HTMLDivElement>(null);
  const [index, setIndex] = useState(0);
  const [dontShow, setDontShow] = useState(false);
  const last = index === SLIDES.length - 1;

  /** 옆으로 넘기면 지금 장면 번호를 맞춘다 */
  function onScroll() {
    const el = trackRef.current;
    if (el) setIndex(Math.round(el.scrollLeft / el.clientWidth));
  }
  function goTo(i: number) {
    const el = trackRef.current;
    el?.scrollTo({ left: i * el.clientWidth, behavior: "smooth" });
  }
  /** 건너뛰기·시작하기: 고른 경우 다음부터 안 보이게 하고, 알림을 아직 안 물었으면 권한 화면으로 */
  async function finish() {
    if (dontShow) hideIntro();
    router.replace(shouldAskPermission() ? "/permissions" : await homePath());
  }

  return (
    <FlowTransition>
      <div className="flex flex-1 flex-col gap-6">
        <div className="flex justify-end">
          <Button variant="ghost" size="sm" onClick={finish}>건너뛰기</Button>
        </div>

        <div ref={trackRef} onScroll={onScroll}
          className="-mx-6 flex flex-1 snap-x snap-mandatory overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
          aria-roledescription="소개 장면" aria-live="polite">
          {SLIDES.map((s, i) => (
            <section key={s.title} aria-hidden={i !== index}
              className="flex w-full shrink-0 snap-center flex-col items-center justify-center gap-6 px-6 text-center">
              {/* eslint-disable-next-line @next/next/no-img-element -- 작은 SVG라 최적화할 것이 없다 */}
              <img src={s.image} alt="" width={128} height={128} className="h-32 w-32 drop-shadow-[0_8px_16px_rgba(30,107,71,0.18)]" />
              <div className="flex flex-col gap-2">
                <h1 className="text-2xl font-bold tracking-tight">{s.title}</h1>
                <p className="whitespace-pre-line text-[15px] text-zinc-500">{s.body}</p>
              </div>
            </section>
          ))}
        </div>

        <div className="flex flex-col gap-6">
          <div className="flex justify-center gap-2" role="tablist" aria-label="소개 장면">
            {SLIDES.map((s, i) => (
              <button key={s.title} type="button" role="tab" aria-selected={i === index} aria-label={`${i + 1}번째 장면`}
                onClick={() => goTo(i)} className="flex h-12 w-12 items-center justify-center">
                <span className={cx("h-2 rounded-full transition-all", i === index ? "w-6 bg-emerald-600" : "w-2 bg-zinc-300")} />
              </button>
            ))}
          </div>
          <div className="flex flex-col gap-2">
            <Button size="lg" onClick={() => (last ? finish() : goTo(index + 1))}>{last ? "시작하기" : "다음"}</Button>
            <label className="flex min-h-12 cursor-pointer items-center justify-center gap-2 text-sm font-medium text-zinc-500">
              <input type="checkbox" className="peer sr-only" checked={dontShow} onChange={(e) => setDontShow(e.target.checked)} />
              <span aria-hidden className={cx("flex h-6 w-6 items-center justify-center rounded-lg border-2 transition peer-focus-visible:ring-2 peer-focus-visible:ring-emerald-500",
                dontShow ? "border-[#1E6B47] bg-[#1E6B47] text-white" : "border-zinc-300 text-transparent")}>
                <Icon name="tick" size={16} />
              </span>
              앞으로 이 화면 보지 않기
            </label>
          </div>
        </div>
      </div>
    </FlowTransition>
  );
}

