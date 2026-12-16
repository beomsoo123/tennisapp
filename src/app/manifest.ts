import type { MetadataRoute } from "next";

/** 홈 화면에 추가해 앱처럼 쓰기 위한 웹 앱 매니페스트 (§9 플랫폼) */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "테니스 레슨 관리",
    short_name: "테니스 레슨",
    start_url: "/",
    display: "standalone",
    background_color: "#fafafa",
    theme_color: "#047857",
    lang: "ko",
    icons: [{ src: "/icon.svg", sizes: "any", type: "image/svg+xml" }],
  };
}
