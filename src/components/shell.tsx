"use client";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useSession } from "@/components/session";
import { ThemeToggle } from "@/components/theme";
import { cx } from "@/components/ui";
import { api } from "@/lib/client";

const ACADEMY_NAV = [
  { href: "/dashboard", label: "대시보드", icon: "▦" },
  { href: "/calendar", label: "캘린더", icon: "◷" },
  { href: "/members", label: "회원", icon: "☺" },
  { href: "/products", label: "상품", icon: "▤" },
  { href: "/coaches", label: "선생님", icon: "✦" },
];
const MEMBER_NAV = [
  { href: "/calendar", label: "캘린더", icon: "◷" },
  { href: "/my", label: "내 수강권", icon: "▤" },
  { href: "/settings", label: "알림", icon: "◔" },
];

export function Shell({ children }: { children: React.ReactNode }) {
  const { me } = useSession();
  const pathname = usePathname();
  const router = useRouter();
  const nav = me.role === "ACADEMY" ? ACADEMY_NAV : MEMBER_NAV;

  async function logout() {
    await api("/api/auth/logout", { method: "POST" });
    router.replace("/login");
  }

  return (
    <div className="min-h-dvh pb-24 sm:pb-0 sm:pl-56">
      <aside className="fixed inset-y-0 left-0 hidden w-56 flex-col bg-white px-3 py-5 sm:flex">
        <div className="mb-6 flex items-start gap-1 px-2">
          <div className="min-w-0 flex-1">
            <p className="mb-0.5 text-xs font-medium text-zinc-500">{me.role === "ACADEMY" ? "업체 계정" : "회원"}</p>
            <p className="truncate text-lg font-bold tracking-tight">{me.academy.name}</p>
          </div>
          <ThemeToggle className="-mr-1 -mt-1" />
        </div>
        <nav className="flex flex-1 flex-col gap-1">
          {nav.map((n) => (
            <Link key={n.href} href={n.href}
              className={cx("flex items-center gap-3 rounded-xl px-3 py-2.5 text-[15px] transition", pathname.startsWith(n.href) ? "bg-zinc-100 font-bold text-zinc-900" : "font-medium text-zinc-600 hover:bg-zinc-50")}>
              <span className={cx("w-5 text-center text-base", pathname.startsWith(n.href) ? "text-emerald-600" : "text-zinc-400")} aria-hidden>{n.icon}</span>{n.label}
            </Link>
          ))}
          {me.role === "ACADEMY" && (
            <Link href="/settings" className={cx("flex items-center gap-3 rounded-xl px-3 py-2.5 text-[15px] transition", pathname.startsWith("/settings") ? "bg-zinc-100 font-bold text-zinc-900" : "font-medium text-zinc-600 hover:bg-zinc-50")}>
              <span className={cx("w-5 text-center text-base", pathname.startsWith("/settings") ? "text-emerald-600" : "text-zinc-400")} aria-hidden>◔</span>알림 설정
            </Link>
          )}
        </nav>
        <p className="truncate px-3 text-xs text-zinc-400">{me.member?.name ?? me.email}</p>
        <button onClick={logout} className="mt-1 rounded-xl px-3 py-2.5 text-left text-[15px] font-medium text-zinc-500 hover:bg-zinc-50">로그아웃</button>
      </aside>

      <header className="sticky top-0 z-30 flex items-center justify-between bg-zinc-100/85 px-5 py-3 backdrop-blur-md sm:hidden">
        <p className="truncate text-lg font-bold tracking-tight">{me.academy.name}</p>
        <div className="flex items-center gap-3 text-sm font-medium">
          <ThemeToggle className="-my-1" />
          {me.role === "ACADEMY" && <Link href="/settings" className="text-zinc-500">알림</Link>}
          <button onClick={logout} className="text-zinc-500">로그아웃</button>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-5 pb-6 pt-2 sm:p-8">{children}</main>

      <nav className="pb-safe fixed inset-x-0 bottom-0 z-30 flex rounded-t-3xl bg-white/95 px-2 pt-1 shadow-[0_-4px_20px_rgba(0,0,0,0.06)] backdrop-blur-md sm:hidden">
        {nav.map((n) => (
          <Link key={n.href} href={n.href}
            className={cx("flex flex-1 flex-col items-center gap-1 py-2.5 text-[11px] transition active:scale-95", pathname.startsWith(n.href) ? "font-bold text-zinc-900" : "font-medium text-zinc-400")}>
            <span className={cx("text-xl leading-none", pathname.startsWith(n.href) && "text-emerald-600")} aria-hidden>{n.icon}</span>{n.label}
          </Link>
        ))}
      </nav>
    </div>
  );
}
