export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <main className="mx-auto flex min-h-dvh max-w-sm flex-col justify-center px-5 py-10">
      <div className="mb-8 text-center">
        <div className="mx-auto mb-3 h-12 w-12 rounded-2xl bg-emerald-700 p-2">
          <div className="h-full w-full rounded-full bg-lime-200" />
        </div>
        <p className="text-lg font-bold">테니스 레슨 관리</p>
      </div>
      {children}
    </main>
  );
}
