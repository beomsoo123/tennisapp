import type { MetadataRoute } from "next";
import { APP_DESCRIPTION, APP_NAME, BRAND_COLOR } from "@/lib/brand";

/** 홈 화면에 추가해 앱처럼 쓰기 위한 웹 앱 매니페스트 (§9 플랫폼) */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: APP_NAME,
    short_name: APP_NAME,
    description: APP_DESCRIPTION,
    start_url: "/",
    display: "standalone",
    // 홈 화면에서 켤 때 휴대폰이 그리는 첫 화면 색. 이어지는 웹 스플래시와 같은 초록이라 끊김 없이 이어진다.
    background_color: BRAND_COLOR,
    theme_color: BRAND_COLOR,
    lang: "ko",
    icons: [
      { src: "/icon.svg", sizes: "any", type: "image/svg+xml" },
      // SVG 아이콘을 못 쓰는 기기(안드로이드 일부)를 위한 PNG
      { src: "/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png" },
    ],
  };
}
