"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useToast } from "@/components/toast";
import { WithdrawButton } from "@/components/withdraw";
import { Button, ErrorText, FloatingInput } from "@/components/ui";
import { api, errorMessage } from "@/lib/client";

/**
 * 아카데미 연결: 개인회원이 가입한 뒤 처음 보는 화면. 아카데미에서 받은 6자리 코드를 넣으면
 * 그 아카데미 회원으로 등록되고 캘린더로 들어간다 (services/join.ts).
 */
export default function JoinPage() {
  const router = useRouter();
  const toast = useToast();
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [shake, setShake] = useState(0);
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const res = await api<{ academyName: string; linkedExisting: boolean }>("/api/me/join", { method: "POST", json: { code } });
      toast(`${res.academyName}에 연결했습니다`);
      // 토큰(쿠키)에 아카데미가 들어갔으므로 서버 레이아웃이 새로 읽도록 전체를 다시 불러온다.
      router.replace("/calendar");
      router.refresh();
    } catch (err) {
      setError(errorMessage(err));
      setShake((n) => n + 1);
      setBusy(false);
    }
  }

  async function logout() {
    await api("/api/auth/logout", { method: "POST" });
    router.replace("/login");
  }

  return (
    <>
    <form onSubmit={submit} className="space-y-6">
      <div className="space-y-2 text-center">
        <h1 className="text-xl font-bold tracking-tight">아카데미 연결</h1>
        <p className="text-sm text-zinc-500">다니는 아카데미에서 받은 <b>6자리 연결 코드</b>를 입력하세요.<br />입력하면 그 아카데미 회원으로 바로 등록됩니다.</p>
      </div>
      <div className="space-y-2">
      <FloatingInput label="연결 코드" required autoFocus autoComplete="off" autoCapitalize="characters" maxLength={9}
        className="text-center text-xl font-bold uppercase tracking-[0.4em]"
        value={code} onChange={(e) => { setCode(e.target.value); setError(null); }}
        invalid={!!error} shake={shake} />
      <ErrorText error={error} />
      <Button type="submit" size="lg" disabled={busy || code.replace(/[\s-]/g, "").length < 6}>{busy ? "연결 중…" : "연결하기"}</Button>
      </div>
      <p className="text-center text-sm text-zinc-500">
        코드를 모르면 아카데미에 문의하세요. · <button type="button" onClick={logout} className="inline-flex min-h-12 items-center underline-offset-2 hover:underline">로그아웃</button>
      </p>
    </form>
    {/* 탈퇴 창에도 form이 있어 연결 form 밖에 둔다 (form 안에 form을 둘 수 없다) */}
    <div className="mt-2 flex justify-center"><WithdrawButton hasAcademy={false} /></div>
    </>
  );
}
