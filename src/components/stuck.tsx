"use client";
import Link from "next/link";
import { Button } from "@/components/ui";

/**
 * 막혔을 때 화면: 화면을 그리다 예상하지 못한 오류가 났거나(error.tsx), 없는 주소로 왔을 때(not-found.tsx).
 * 무슨 일인지, 무엇을 하면 되는지를 짧게 알려 주고 돌아갈 길을 둔다.
 */
export function StuckScreen({ icon, title, description, onRetry }: {
  icon: string; title: string; description: string; onRetry?: () => void;
}) {
  return (
    <div className="mx-auto flex min-h-[60dvh] max-w-sm flex-col items-center justify-center gap-6 px-6 text-center">
      <div className="flex flex-col items-center gap-2">
        <span aria-hidden className="flex h-16 w-16 items-center justify-center rounded-3xl bg-zinc-200/70 text-3xl">{icon}</span>
        <h1 className="text-xl font-bold tracking-tight">{title}</h1>
        <p className="text-sm text-zinc-500">{description}</p>
      </div>
      <div className="flex w-full flex-col gap-2">
        {onRetry && <Button size="lg" onClick={onRetry}>다시 시도</Button>}
        <Link href="/" className="block"><Button size="lg" variant={onRetry ? "ghost" : "primary"}>처음 화면으로</Button></Link>
      </div>
    </div>
  );
}
