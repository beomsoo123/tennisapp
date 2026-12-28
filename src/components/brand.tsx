/**
 * 코트노트 로고: 초록 둥근 사각형 안의 흰 원, 그 안에 체크 표시가 있는 노트. public/icon.svg와 같은 모양이다.
 * tone="onBrand"는 브랜드 초록 배경(스플래시) 위에 쓸 때로, 바깥 사각형을 그리지 않는다.
 * 서버 레이아웃에서도 그리므로 "use client" 파일(ui.tsx)을 가져오지 않는다.
 */
export function Logo({ size = 56, tone = "brand", className }: { size?: number; tone?: "brand" | "onBrand"; className?: string }) {
  return (
    <svg viewBox="0 0 512 512" width={size} height={size} aria-hidden className={`shrink-0 ${className ?? ""}`}>
      {tone === "brand" && <rect width="512" height="512" rx="112" fill="#1E6B47" />}
      <circle cx="256" cy="256" r="164" fill="#FFFFFF" />
      <rect x="186" y="150" width="140" height="172" rx="20" fill="#1E6B47" />
      <path d="M220 244 L247 270 L294 216" fill="none" stroke="#FFFFFF" strokeWidth="18" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
