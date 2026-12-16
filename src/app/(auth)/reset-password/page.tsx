"use client";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import { Button, ErrorText, Field, Input } from "@/components/ui";
import { api, errorMessage } from "@/lib/client";

function ResetForm() {
  const token = useSearchParams().get("token");
  const [value, setValue] = useState("");
  const [done, setDone] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      if (token) {
        await api("/api/auth/password/reset/confirm", { method: "POST", json: { token, password: value } });
        setDone("비밀번호를 바꿨습니다. 새 비밀번호로 로그인하세요.");
      } else {
        await api("/api/auth/password/reset", { method: "POST", json: { email: value } });
        setDone("가입된 이메일이면 재설정 링크를 보냈습니다. 메일함을 확인하세요.");
      }
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  if (done) {
    return (
      <div className="space-y-4 text-center">
        <p className="text-sm text-zinc-700">{done}</p>
        <Link href="/login" className="font-medium text-emerald-700">로그인으로</Link>
      </div>
    );
  }
  return (
    <form onSubmit={submit} className="space-y-4">
      <h1 className="text-center font-semibold">{token ? "새 비밀번호 설정" : "비밀번호 찾기"}</h1>
      {token ? (
        <Field label="새 비밀번호" hint="8자 이상">
          <Input type="password" autoComplete="new-password" minLength={8} required value={value} onChange={(e) => setValue(e.target.value)} />
        </Field>
      ) : (
        <Field label="가입한 이메일">
          <Input type="email" autoComplete="email" required value={value} onChange={(e) => setValue(e.target.value)} />
        </Field>
      )}
      <ErrorText error={error} />
      <Button type="submit" disabled={busy} className="w-full py-2.5">{token ? "변경" : "재설정 링크 보내기"}</Button>
      <p className="text-center text-sm"><Link href="/login" className="text-zinc-600">로그인으로 돌아가기</Link></p>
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
