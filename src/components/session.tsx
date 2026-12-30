"use client";
import { createContext, useCallback, useContext, useState } from "react";
import { api } from "@/lib/client";

export interface MyProduct {
  _id: string; productName: string; type: string; status: string; totalCount: number; usedCount: number; lessonMinutes: number;
  reservedCount: number; remaining: number; available: number; startsOn: string; endsOn: string | null; pausedNow: boolean;
  pauses: { startDate: string; endDate: string }[];
}
export interface Me {
  role: "ACADEMY" | "MEMBER";
  email: string;
  academy: { _id: string; name: string };
  rules: { lessonMinutes: number; lessonLengths: number[]; openTime: string; closeTime: string };
  /** 앱 푸시 공개 키 (비어 있으면 이 배포는 푸시를 보내지 않는다) */
  pushPublicKey?: string;
  member?: { _id: string; name: string };
  products?: MyProduct[];
  coaches?: { _id: string; name: string }[];
}

const SessionContext = createContext<{ me: Me; reload: () => Promise<void> } | null>(null);

/** 로그인 정보는 서버 레이아웃이 쿠키로 미리 읽어 initial로 넘긴다. reload()는 화면에서 바뀐 뒤 다시 불러올 때 쓴다. */
export function SessionProvider({ initial, children }: { initial: Me; children: React.ReactNode }) {
  const [me, setMe] = useState(initial);
  const reload = useCallback(async () => {
    setMe(await api<Me>("/api/me"));
  }, []);
  return <SessionContext.Provider value={{ me, reload }}>{children}</SessionContext.Provider>;
}

export function useSession() {
  const ctx = useContext(SessionContext);
  if (!ctx) throw new Error("useSession outside SessionProvider");
  return ctx;
}

export function SessionLoading() {
  return <p className="p-6 text-center text-sm text-zinc-500">불러오는 중…</p>;
}
