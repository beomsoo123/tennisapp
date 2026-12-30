import Link from "next/link";
import { Logo } from "@/components/brand";
import { APP_NAME } from "@/lib/brand";

/** 약관·개인정보 처리방침: 로그인 없이 누구나 볼 수 있는 읽기 전용 화면 */
export default function LegalLayout({ children }: { children: React.ReactNode }) {
  return (
    <main className="mx-auto flex min-h-dvh max-w-2xl flex-col gap-6 px-4 py-6">
      <Link href="/" className="flex min-h-12 items-center gap-2 pl-4 text-lg font-bold tracking-tight">
        <Logo size={32} />{APP_NAME}
      </Link>
      <article className="flex flex-col gap-6 rounded-3xl bg-white p-6 text-[15px] leading-relaxed text-zinc-700
        [&_h1]:text-2xl [&_h1]:font-bold [&_h1]:tracking-tight [&_h1]:text-zinc-900
        [&_h2]:text-[17px] [&_h2]:font-bold [&_h2]:text-zinc-900 [&_li]:ml-4 [&_li]:list-disc [&_section]:flex [&_section]:flex-col [&_section]:gap-2">
        {children}
      </article>
    </main>
  );
}
