"use client";
import { useRouter } from "next/navigation";
import { createContext, useCallback, useContext, useEffect, useState } from "react";
import { api } from "@/lib/client";

export interface MyProduct {
  _id: string; productName: string; type: string; status: string; totalCount: number; usedCount: number;
  reservedCount: number; available: number; startsOn: string; endsOn: string | null; pausedNow: boolean;
  pauses: { startDate: string; endDate: string }[];
}
export interface Me {
  role: "ACADEMY" | "MEMBER";
  email: string;
  academy: { _id: string; name: string };
  member?: { _id: string; name: string };
  products?: MyProduct[];
  coaches?: { _id: string; name: string }[];
}

const SessionContext = createContext<{ me: Me; reload: () => Promise<void> } | null>(null);

export function SessionProvider({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const [me, setMe] = useState<Me | null>(null);
  const reload = useCallback(async () => {
    setMe(await api<Me>("/api/me"));
  }, []);
  useEffect(() => {
    api<Me>("/api/me").then(setMe).catch(() => router.replace("/login"));
  }, [router]);
  if (!me) return <p className="p-8 text-center text-sm text-zinc-500">불러오는 중…</p>;
  return <SessionContext.Provider value={{ me, reload }}>{children}</SessionContext.Provider>;
}

export function useSession() {
  const ctx = useContext(SessionContext);
  if (!ctx) throw new Error("useSession outside SessionProvider");
  return ctx;
}
