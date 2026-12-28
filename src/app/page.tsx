"use client";
import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { Logo } from "@/components/brand";
import { FlowTransition } from "@/components/transition";
import { APP_NAME, APP_TAGLINE } from "@/lib/brand";
import { homePath, isIntroHidden } from "@/lib/intro";

/** 스플래시를 적어도 이만큼은 보여 준다 (너무 빨리 사라지면 깜빡임처럼 보인다). */
const SPLASH_MS = 1200;

/**
 * 스플래시: 앱을 켜면(시작 주소 /) 가장 먼저 보이는 화면. 그동안 로그인 상태를 확인해
 * 온보딩으로 보낸다. 온보딩을 끈 기기면 앱 안, 아카데미 연결, 로그인 중 알맞은 곳으로 바로 간다 (lib/intro.ts).
 */
export default function Splash() {
  const router = useRouter();
  useEffect(() => {
    let alive = true;
    const wait = new Promise((r) => setTimeout(r, SPLASH_MS));
    const next = isIntroHidden() ? homePath() : Promise.resolve("/welcome");
    Promise.all([next, wait]).then(([path]) => { if (alive) router.replace(path); });
    return () => { alive = false; };
  }, [router]);

  return (
    <FlowTransition exit="splash-out">
      <main className="fixed inset-0 flex flex-col items-center justify-center gap-6 bg-[#1E6B47] text-white">
        <div className="animate-splash-in flex flex-col items-center gap-4">
          <Logo size={120} tone="onBrand" />
          <div className="flex flex-col items-center gap-2 text-center">
            <h1 className="text-[32px] font-bold tracking-tight">{APP_NAME}</h1>
            <p className="text-[15px] font-medium text-[#ffffffcc]">{APP_TAGLINE}</p>
          </div>
        </div>
        <span className="sr-only" role="status">불러오는 중</span>
      </main>
    </FlowTransition>
  );
}
