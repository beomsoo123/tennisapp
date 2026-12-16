import { cookies } from "next/headers";
import { redirect, unstable_rethrow } from "next/navigation";
import { Suspense } from "react";
import { type Me, SessionLoading, SessionProvider } from "@/components/session";
import { Shell } from "@/components/shell";
import { authenticateToken, TOKEN_COOKIE } from "@/lib/auth";
import { connectDb } from "@/lib/db";
import { getMe } from "@/lib/services/me";

/**
 * 로그인 후 화면 공통 레이아웃. 쿠키의 토큰으로 서버에서 사용자 정보를 읽어 넘긴다.
 * 사용자 정보를 읽는 동안 Suspense로 로딩 화면을 먼저 보여 준다.
 */
export default function AppLayout({ children }: { children: React.ReactNode }) {
  return (
    <Suspense fallback={<SessionLoading />}>
      <SessionGate>{children}</SessionGate>
    </Suspense>
  );
}

async function SessionGate({ children }: { children: React.ReactNode }) {
  const token = (await cookies()).get(TOKEN_COOKIE)?.value;
  let me: Me | null = null;
  try {
    await connectDb();
    // ObjectId·Date를 클라이언트 컴포넌트로 넘길 수 있게 JSON으로 바꾼다.
    me = JSON.parse(JSON.stringify(await getMe(await authenticateToken(token))));
  } catch (err) {
    unstable_rethrow(err);
  }
  if (!me) redirect("/login");
  return (
    <SessionProvider initial={me}>
      <Shell>{children}</Shell>
    </SessionProvider>
  );
}
