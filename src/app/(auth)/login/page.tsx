"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useToast } from "@/components/toast";
import { Button, ErrorText, FloatingInput } from "@/components/ui";
import { api, errorFields, errorMessage } from "@/lib/client";
import { FEATURES, PASSWORD_RESET_NOT_READY } from "@/lib/features";

export default function LoginPage() {
  const router = useRouter();
  const toast = useToast();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  /** 틀린 칸과, 흔들기를 다시 일으키는 번호 */
  const [bad, setBad] = useState<{ fields: string[]; n: number }>({ fields: [], n: 0 });
  const [busy, setBusy] = useState(false);
  const shakeOf = (f: string) => (bad.fields.includes(f) ? bad.n : 0);
  const clear = (f: string) => bad.fields.includes(f) && setBad({ ...bad, fields: bad.fields.filter((x) => x !== f) });

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const res = await api<{ role: string; academyId: string | null }>("/api/auth/login", { method: "POST", json: { email, password } });
      toast("로그인했습니다");
      // 아카데미에 아직 연결하지 않은 개인회원은 연결 코드부터 넣는다.
      router.replace(res.role === "ACADEMY" ? "/dashboard" : res.academyId ? "/calendar" : "/join");
    } catch (err) {
      setError(errorMessage(err));
      // 이메일과 비밀번호 중 무엇이 틀렸는지 서버가 알려 주지 않으므로(보안상) 둘 다 흔든다.
      setBad((b) => ({ fields: errorFields(err, {}, ["email", "password"]), n: b.n + 1 }));
      setBusy(false);
    }
  }

  return (
    // 입력칸 묶음과 버튼 묶음 사이는 24, 묶음 안은 8
    <form onSubmit={submit} className="space-y-6">
      <div className="space-y-2">
      <FloatingInput label="이메일" type="email" autoComplete="email" required value={email}
        invalid={bad.fields.includes("email")} shake={shakeOf("email")}
        onChange={(e) => { setEmail(e.target.value); clear("email"); }} />
      <FloatingInput label="비밀번호" type="password" autoComplete="current-password" required value={password}
        invalid={bad.fields.includes("password")} shake={shakeOf("password")}
        onChange={(e) => { setPassword(e.target.value); clear("password"); }} />
      <ErrorText error={error} />
      </div>
      <div className="space-y-2">
        <Button type="submit" disabled={busy} size="lg">{busy ? "로그인 중…" : "로그인"}</Button>
      {/* 입력칸 글자와 같은 세로선(16)에서 시작한다 */}
      <div className="flex justify-between px-4 text-sm">
        {FEATURES.passwordResetMail ? (
          <Link href="/reset-password" className="inline-flex min-h-12 items-center text-zinc-500 underline-offset-2 hover:underline">비밀번호 찾기</Link>
        ) : (
          // 메일 연결 전에는 화면으로 넘어가지 않고 준비 중이라고 알려 준다 (lib/features.ts)
          <button type="button" onClick={() => toast(PASSWORD_RESET_NOT_READY, "info")}
            className="inline-flex min-h-12 items-center text-zinc-500 underline-offset-2 hover:underline">비밀번호 찾기</button>
        )}
        <Link href="/signup" className="inline-flex min-h-12 items-center font-semibold text-emerald-700 underline-offset-2 hover:underline">가입하기</Link>
      </div>
      </div>
    </form>
  );
}
