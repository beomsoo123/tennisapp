"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button, ErrorText, Field, Input } from "@/components/ui";
import { api, errorMessage } from "@/lib/client";

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const res = await api<{ role: string }>("/api/auth/login", { method: "POST", json: { email, password } });
      router.replace(res.role === "ACADEMY" ? "/dashboard" : "/calendar");
    } catch (err) {
      setError(errorMessage(err));
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="space-y-4">
      <Field label="이메일">
        <Input type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
      </Field>
      <Field label="비밀번호">
        <Input type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} />
      </Field>
      <ErrorText error={error} />
      <Button type="submit" disabled={busy} className="w-full py-2.5">{busy ? "로그인 중…" : "로그인"}</Button>
      <div className="flex justify-between text-sm">
        <Link href="/reset-password" className="text-zinc-600 underline-offset-2 hover:underline">비밀번호 찾기</Link>
        <Link href="/signup" className="font-medium text-emerald-700 underline-offset-2 hover:underline">가입하기</Link>
      </div>
    </form>
  );
}
