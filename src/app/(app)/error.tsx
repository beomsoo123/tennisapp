"use client";
import { useEffect } from "react";
import { StuckScreen } from "@/components/stuck";

/** 로그인 후 화면에서 예상하지 못한 오류가 나면 메뉴는 그대로 두고 이 화면을 보여 준다. */
export default function AppError({ error, retry }: { error: unknown; retry: () => void }) {
  useEffect(() => { console.error(error); }, [error]);
  return (
    <StuckScreen icon="refresh" title="화면을 불러오다 문제가 생겼어요"
      description="잠시 후 다시 시도해 주세요. 계속되면 앱을 껐다 켜 주세요." onRetry={retry} />
  );
}
