/**
 * 코트노트 로고: 초록 둥근 사각형 안의 테니스공. public/icon.svg와 같은 모양이다.
 * tone="light"는 초록 배경(스플래시) 위에 쓰는 흰 바탕 버전.
 * 서버 레이아웃에서도 그리므로 "use client" 파일(ui.tsx)을 가져오지 않는다.
 */
export function Logo({ size = 56, tone = "brand", className }: { size?: number; tone?: "brand" | "light"; className?: string }) {
  return (
    <svg viewBox="0 0 64 64" width={size} height={size} aria-hidden className={`shrink-0 ${className ?? ""}`}>
      <rect width="64" height="64" rx="18" fill={tone === "brand" ? "#059669" : "#ffffff"} />
      <circle cx="32" cy="32" r="17" fill="#bef264" />
      <path d="M17 26c8 2 13 8 14 21M47 38c-8-2-13-8-14-21" stroke={tone === "brand" ? "#059669" : "#047857"} strokeWidth="3" fill="none" strokeLinecap="round" />
    </svg>
  );
}
