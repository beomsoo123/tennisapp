"use client";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import { useToast } from "@/components/toast";
import { Button, ErrorText, FloatingInput } from "@/components/ui";
import { api, errorFields, errorMessage } from "@/lib/client";
import { FEATURES, PASSWORD_RESET_NOT_READY } from "@/lib/features";

function ResetForm() {
  const token = useSearchParams().get("token");
  const [value, setValue] = useState("");
  const [done, setDone] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const toast = useToast();
  /** 틀렸을 때 칸을 흔들기 위한 번호. 0이면 흔들지 않는다. */
  const [shake, setShake] = useState(0);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      if (token) {
        await api("/api/auth/password/reset/confirm", { method: "POST", json: { token, password: value } });
        setDone("비밀번호를 바꿨습니다. 새 비밀번호로 로그인하세요.");
        toast("비밀번호를 바꿨습니다");
      } else {
        await api("/api/auth/password/reset", { method: "POST", json: { email: value } });
        setDone("가입된 이메일이면 재설정 링크를 보냈습니다. 메일함을 확인하세요.");
        toast("재설정 링크를 보냈습니다", "info");
      }
    } catch (err) {
      setError(errorMessage(err));
      // 칸이 하나뿐이라 어느 칸 오류든 그 칸을 흔든다. 만료된 링크(토큰) 오류는 칸 탓이 아니므로 흔들지 않는다.
      if (errorFields(err, { INVALID_RESET_TOKEN: [] }, ["value"]).length) setShake((n) => n + 1);
    } finally {
      setBusy(false);
    }
  }

  // 메일 연결 전: 이메일을 받는 화면 대신 준비 중 안내 (재설정 링크로 들어온 경우는 그대로 둔다)
  if (!token && !FEATURES.passwordResetMail) {
    return (
      <div className="space-y-2 text-center">
        <h1 className="pb-2 text-lg font-bold tracking-tight">비밀번호 찾기</h1>
        <p className="rounded-2xl bg-white p-4 text-sm text-zinc-600">{PASSWORD_RESET_NOT_READY}</p>
        <Link href="/login" className="inline-flex min-h-12 items-center font-medium text-emerald-700">로그인으로</Link>
      </div>
    );
  }
  if (done) {
    return (
      <div className="space-y-2 text-center">
        <p className="text-sm text-zinc-700">{done}</p>
        <Link href="/login" className="inline-flex min-h-12 items-center font-medium text-emerald-700">로그인으로</Link>
      </div>
    );
  }
  return (
    <form onSubmit={submit} className="space-y-2">
      <h1 className="pb-2 text-center text-lg font-bold tracking-tight">{token ? "새 비밀번호 설정" : "비밀번호 찾기"}</h1>
      {token ? (
        <FloatingInput label="새 비밀번호" hint="8자 이상" type="password" autoComplete="new-password" minLength={8} required
          value={value} onChange={(e) => setValue(e.target.value)} shake={shake} invalid={shake > 0 && !!error} />
      ) : (
        <FloatingInput label="가입한 이메일" type="email" autoComplete="email" required
          value={value} onChange={(e) => setValue(e.target.value)} shake={shake} invalid={shake > 0 && !!error} />
      )}
      <ErrorText error={error} />
      <Button type="submit" disabled={busy} size="lg">{token ? "변경" : "재설정 링크 보내기"}</Button>
      <p className="text-center text-sm"><Link href="/login" className="inline-flex min-h-12 items-center text-zinc-600">로그인으로 돌아가기</Link></p>
    </form>
  );
}

export default function ResetPasswordPage() {
  return (
    <Suspense>
      <ResetForm />
    </Suspense>
  );
}
