/** 온보딩·권한 요청 화면 틀: 메뉴 없이 화면 전체를 쓴다. */
export default function IntroLayout({ children }: { children: React.ReactNode }) {
  return <main className="mx-auto flex min-h-dvh max-w-md flex-col px-6 pb-6 pt-6">{children}</main>;
}
