"use client";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useSession } from "@/components/session";
import { Icon, type IconName } from "@/components/icons";
import { ThemeToggle } from "@/components/theme";
import { cx } from "@/components/ui";
import { api } from "@/lib/client";

const ACADEMY_NAV: { href: string; label: string; icon: IconName }[] = [
  { href: "/dashboard", label: "대시보드", icon: "dashboard" },
  { href: "/calendar", label: "캘린더", icon: "calendar" },
  { href: "/members", label: "회원", icon: "users" },
  { href: "/products", label: "상품", icon: "ticket" },
  { href: "/coaches", label: "선생님", icon: "coach" },
];
const MEMBER_NAV: { href: string; label: string; icon: IconName }[] = [
  { href: "/calendar", label: "캘린더", icon: "calendar" },
  { href: "/my", label: "내 수강권", icon: "ticket" },
  { href: "/settings", label: "알림", icon: "bell" },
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
      <aside className="fixed inset-y-0 left-0 hidden w-56 flex-col bg-white px-4 py-6 sm:flex">
        {/* 메뉴 글자와 같은 세로선(px-4)에서 시작한다 */}
        <div className="mb-6 flex items-start gap-2 pl-4">
          <div className="min-w-0 flex-1">
            <p className="mb-2 text-xs font-medium text-zinc-500">{me.role === "ACADEMY" ? "업체 계정" : "회원"}</p>
            <p className="truncate text-lg font-bold tracking-tight">{me.academy.name}</p>
          </div>
          <ThemeToggle className="-mt-2" />
        </div>
        <nav className="flex flex-1 flex-col gap-2">
          {nav.map((n) => (
            <Link key={n.href} href={n.href}
              className={cx("flex h-12 items-center gap-2 rounded-xl px-4 text-[15px] transition", pathname.startsWith(n.href) ? "bg-zinc-100 font-bold text-zinc-900" : "font-medium text-zinc-600 hover:bg-zinc-50")}>
              <Icon name={n.icon} size={20} className={pathname.startsWith(n.href) ? "text-[#1E6B47] dark:text-emerald-300" : "text-zinc-400"} />{n.label}
            </Link>
          ))}
          {me.role === "ACADEMY" && (
            <Link href="/settings" className={cx("flex h-12 items-center gap-2 rounded-xl px-4 text-[15px] transition", pathname.startsWith("/settings") ? "bg-zinc-100 font-bold text-zinc-900" : "font-medium text-zinc-600 hover:bg-zinc-50")}>
              <Icon name="bell" size={20} className={pathname.startsWith("/settings") ? "text-[#1E6B47] dark:text-emerald-300" : "text-zinc-400"} />알림 설정
            </Link>
          )}
        </nav>
        <p className="truncate px-4 text-xs text-zinc-400">{me.member?.name ?? me.email}</p>
        <button onClick={logout} className="mt-2 h-12 rounded-xl px-4 text-left text-[15px] font-medium text-zinc-500 hover:bg-zinc-50">로그아웃</button>
      </aside>

      <header className="sticky top-0 z-30 flex h-16 items-center justify-between bg-zinc-100/85 px-4 backdrop-blur-md sm:hidden">
        {/* 본문 카드 글자와 같은 세로선: 바깥 16 + 안쪽 16 */}
        <p className="truncate pl-4 text-lg font-bold tracking-tight">{me.academy.name}</p>
        <div className="flex items-center gap-2 text-sm font-medium">
          <ThemeToggle />
          {me.role === "ACADEMY" && <Link href="/settings" className="flex h-12 items-center px-2 text-zinc-500">알림</Link>}
          <button onClick={logout} className="h-12 px-2 text-zinc-500">로그아웃</button>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 pb-6 pt-2 sm:p-6">{children}</main>

      <nav className="pb-safe fixed inset-x-0 bottom-0 z-30 flex rounded-t-3xl bg-white/95 px-2 pt-2 shadow-[0_-4px_20px_rgba(0,0,0,0.06)] backdrop-blur-md sm:hidden">
        {nav.map((n) => (
          <Link key={n.href} href={n.href}
            className={cx("flex min-h-16 flex-1 flex-col items-center justify-center gap-2 py-2 text-[11px] transition active:scale-95", pathname.startsWith(n.href) ? "font-bold text-zinc-900" : "font-medium text-zinc-400")}>
            <Icon name={n.icon} size={24} className={pathname.startsWith(n.href) ? "text-[#1E6B47] dark:text-emerald-300" : ""} />{n.label}
          </Link>
        ))}
      </nav>
    </div>
  );
}
