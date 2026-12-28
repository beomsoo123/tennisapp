import { Logo } from "@/components/brand";
import { FlowTransition } from "@/components/transition";
import { APP_NAME } from "@/lib/brand";

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <FlowTransition>
      <main className="mx-auto flex min-h-dvh max-w-sm flex-col justify-center px-6 py-6">
        <div className="mb-6 flex flex-col items-center gap-2 text-center">
          <Logo />
          <p className="text-2xl font-bold tracking-tight">{APP_NAME}</p>
        </div>
        {children}
      </main>
    </FlowTransition>
  );
}
