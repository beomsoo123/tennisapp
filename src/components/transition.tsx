import { ViewTransition } from "react";

/**
 * 첫 화면 흐름(스플래시 → 온보딩 → 권한 → 로그인)에서 화면이 바뀔 때 미끄러지듯 넘어가게 한다.
 * 브라우저 View Transitions를 쓴다: 이전 화면은 왼쪽으로 빠지며 사라지고, 다음 화면은 오른쪽에서 들어온다.
 * 바뀌는 쪽의 화면(page 또는 처음 들어가는 layout)을 감싼다. 지원하지 않는 브라우저에서는 그냥 바로 바뀐다.
 * 애니메이션 모양은 globals.css의 .flow-in / .flow-out / .splash-out.
 */
export function FlowTransition({ children, exit = "flow-out" }: { children: React.ReactNode; exit?: "flow-out" | "splash-out" }) {
  return <ViewTransition enter="flow-in" exit={exit} default="none">{children}</ViewTransition>;
}
