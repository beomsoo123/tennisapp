export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <main className="mx-auto flex min-h-dvh max-w-sm flex-col justify-center px-6 py-10">
      <div className="mb-8 text-center">
        <div className="mx-auto mb-4 h-14 w-14 rounded-[20px] bg-emerald-600 p-2.5">
          <div className="h-full w-full rounded-full bg-lime-300" />
        </div>
        <p className="text-2xl font-bold tracking-tight">테니스 레슨 관리</p>
      </div>
      {children}
    </main>
  );
}
