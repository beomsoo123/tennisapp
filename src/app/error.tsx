"use client";
import { useEffect } from "react";
import { StuckScreen } from "@/components/stuck";

/** 로그인·가입처럼 메뉴가 없는 화면에서 예상하지 못한 오류가 났을 때 */
export default function RootError({ error, retry }: { error: unknown; retry: () => void }) {
  useEffect(() => { console.error(error); }, [error]);
  return (
    <main className="min-h-dvh bg-zinc-100">
      <StuckScreen icon="refresh" title="문제가 생겼어요" description="잠시 후 다시 시도해 주세요." onRetry={retry} />
    </main>
  );
}
