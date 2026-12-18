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
    <div className="min-h-dvh pb-20 sm:pb-0 sm:pl-52">
      <aside className="fixed inset-y-0 left-0 hidden w-52 flex-col border-r border-zinc-200 bg-white p-4 sm:flex">
        <div className="mb-6 flex items-start gap-1">
          <div className="min-w-0 flex-1">
            <p className="mb-1 text-xs text-zinc-500">{me.role === "ACADEMY" ? "업체 계정" : "회원"}</p>
            <p className="truncate font-bold">{me.academy.name}</p>
          </div>
          <ThemeToggle className="-mr-1 -mt-1" />
        </div>
        <nav className="flex flex-1 flex-col gap-1">
          {nav.map((n) => (
            <Link key={n.href} href={n.href}
              className={cx("rounded-lg px-3 py-2 text-sm", pathname.startsWith(n.href) ? "bg-emerald-50 font-semibold text-emerald-800" : "text-zinc-700 hover:bg-zinc-100")}>
              <span className="mr-2" aria-hidden>{n.icon}</span>{n.label}
            </Link>
          ))}
          {me.role === "ACADEMY" && (
            <Link href="/settings" className={cx("rounded-lg px-3 py-2 text-sm", pathname.startsWith("/settings") ? "bg-emerald-50 font-semibold text-emerald-800" : "text-zinc-700 hover:bg-zinc-100")}>
              <span className="mr-2" aria-hidden>◔</span>알림 설정
            </Link>
          )}
        </nav>
        <p className="truncate text-xs text-zinc-500">{me.member?.name ?? me.email}</p>
        <button onClick={logout} className="mt-2 rounded-lg px-3 py-2 text-left text-sm text-zinc-600 hover:bg-zinc-100">로그아웃</button>
      </aside>

      <header className="sticky top-0 z-30 flex items-center justify-between border-b border-zinc-200 bg-white/90 px-4 py-3 backdrop-blur sm:hidden">
        <p className="truncate font-bold">{me.academy.name}</p>
        <div className="flex items-center gap-3 text-sm">
          <ThemeToggle className="-my-1" />
          {me.role === "ACADEMY" && <Link href="/settings" className="text-zinc-600">알림</Link>}
          <button onClick={logout} className="text-zinc-600">로그아웃</button>
        </div>
      </header>

      <main className="mx-auto max-w-6xl p-4 sm:p-6">{children}</main>

      <nav className="pb-safe fixed inset-x-0 bottom-0 z-30 flex border-t border-zinc-200 bg-white sm:hidden">
        {nav.map((n) => (
          <Link key={n.href} href={n.href}
            className={cx("flex flex-1 flex-col items-center py-2 text-[11px]", pathname.startsWith(n.href) ? "font-semibold text-emerald-700" : "text-zinc-500")}>
            <span className="text-lg leading-none" aria-hidden>{n.icon}</span>{n.label}
          </Link>
        ))}
      </nav>
    </div>
  );
}
