import type { Metadata, Viewport } from "next";
import { ToastProvider } from "@/components/toast";
import { APP_DESCRIPTION, APP_NAME, BRAND_COLOR } from "@/lib/brand";
import { THEME_SCRIPT } from "@/lib/theme";
import "./globals.css";

export const metadata: Metadata = {
  title: APP_NAME,
  description: APP_DESCRIPTION,
  appleWebApp: { capable: true, title: APP_NAME, statusBarStyle: "default" },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: BRAND_COLOR,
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
