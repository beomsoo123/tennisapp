import type { Metadata, Viewport } from "next";
import { ToastProvider } from "@/components/toast";
import { THEME_SCRIPT } from "@/lib/theme";
import "./globals.css";

export const metadata: Metadata = {
  title: "테니스 레슨 관리",
  description: "테니스 아카데미 수강권·레슨 일정 관리",
  appleWebApp: { capable: true, title: "테니스 레슨", statusBarStyle: "default" },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#047857",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    // 테마 스크립트가 그리기 전에 data-theme을 넣으므로 서버 HTML과 다를 수 있다.
    <html lang="ko" className="h-full antialiased" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} />
      </head>
      <body className="min-h-full bg-zinc-100 text-zinc-900">
        <ToastProvider>{children}</ToastProvider>
      </body>
    </html>
  );
}
