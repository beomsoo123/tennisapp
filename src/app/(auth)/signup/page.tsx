"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button, cx, ErrorText, Field, Input } from "@/components/ui";
import { api, errorMessage } from "@/lib/client";

export default function SignupPage() {
  const router = useRouter();
  const [mode, setMode] = useState<"member" | "academy">("member");
  const [form, setForm] = useState({ academyName: "", code: "", email: "", password: "", consent: false });
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement>) =>
    setForm({ ...form, [k]: e.target.type === "checkbox" ? e.target.checked : e.target.value });

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      if (mode === "academy") {
        await api("/api/auth/signup/academy", {
          method: "POST", json: { academyName: form.academyName, email: form.email, password: form.password },
        });
        router.replace("/dashboard");
      } else {
        await api("/api/auth/signup/member", {
          method: "POST", json: { code: form.code, email: form.email, password: form.password, consent: form.consent },
        });
        router.replace("/calendar");
      }
    } catch (err) {
      setError(errorMessage(err));
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="space-y-4">
      <div className="grid grid-cols-2 rounded-xl bg-zinc-200/70 p-1 text-[15px] font-semibold">
        {(["member", "academy"] as const).map((m) => (
          <button key={m} type="button" onClick={() => setMode(m)}
            className={cx("rounded-lg py-2 transition", mode === m ? "bg-white text-zinc-900 shadow-sm" : "text-zinc-500")}>
            {m === "member" ? "회원 가입" : "업체 가입"}
          </button>
        ))}
      </div>
      {mode === "academy" ? (
        <Field label="업체(아카데미) 이름">
          <Input required value={form.academyName} onChange={set("academyName")} />
        </Field>
      ) : (
        <Field label="가입 코드" hint="아카데미에서 받은 8자리 코드">
          <Input required value={form.code} onChange={set("code")} className="uppercase tracking-widest" />
        </Field>
      )}
      <Field label="이메일">
        <Input type="email" autoComplete="email" required value={form.email} onChange={set("email")} />
      </Field>
      <Field label="비밀번호" hint="8자 이상">
        <Input type="password" autoComplete="new-password" minLength={8} required value={form.password} onChange={set("password")} />
      </Field>
      {mode === "member" && (
        <label className="flex items-start gap-2 text-sm text-zinc-700">
          <input type="checkbox" className="mt-0.5 h-4 w-4" checked={form.consent} onChange={set("consent")} required />
          <span>신분확인 사진의 수집·보관에 동의합니다. 사진은 아카데미 관리자만 볼 수 있고, 회원 삭제 시 함께 삭제됩니다.</span>
        </label>
      )}
      <ErrorText error={error} />
      <Button type="submit" disabled={busy} size="lg">{busy ? "처리 중…" : "가입"}</Button>
      <p className="text-center text-sm text-zinc-600">
        이미 계정이 있나요? <Link href="/login" className="font-medium text-emerald-700">로그인</Link>
      </p>
    </form>
  );
}
