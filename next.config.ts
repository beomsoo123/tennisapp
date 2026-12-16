import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // cacheComponents / partialPrefetching은 끔: 모든 화면이 로그인 쿠키에 따라 달라지는 동적 화면이라
  // 정적 셸 캐시 이점이 없고, 켜 두면 개발 중 instant navigation 점검이 로그인 리다이렉트를 오류로 보고한다.
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
