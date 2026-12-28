import { StuckScreen } from "@/components/stuck";

/** 없는 주소로 왔을 때 */
export default function NotFound() {
  return (
    <main className="min-h-dvh bg-zinc-100">
      <StuckScreen icon="compass" title="페이지를 찾을 수 없어요" description="주소가 바뀌었거나 없어진 페이지입니다." />
    </main>
  );
}
