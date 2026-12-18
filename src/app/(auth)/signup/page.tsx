"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useToast } from "@/components/toast";
import { Button, ErrorText, FloatingInput, SegmentedControl } from "@/components/ui";
import { api, errorFields, errorMessage } from "@/lib/client";

/** 서버 오류 코드 → 흔들 칸 */
const FIELD_OF_CODE: Record<string, string[]> = {
  EMAIL_DUPLICATED: ["email"],
  INVALID_SIGNUP_CODE: ["code"],
  ALREADY_LINKED: ["code"],
};

export default function SignupPage() {
  const router = useRouter();
  const [mode, setMode] = useState<"member" | "academy">("member");
  const [form, setForm] = useState({ academyName: "", code: "", email: "", password: "", consent: false });
  const [error, setError] = useState<string | null>(null);
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  /** 틀린 칸과, 흔들기를 다시 일으키는 번호 */
  const [bad, setBad] = useState<{ fields: string[]; n: number }>({ fields: [], n: 0 });
  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement>) => {
    setForm({ ...form, [k]: e.target.type === "checkbox" ? e.target.checked : e.target.value });
    if (bad.fields.includes(k)) setBad({ ...bad, fields: bad.fields.filter((x) => x !== k) });
  };
  const fieldProps = (k: string) => ({ invalid: bad.fields.includes(k), shake: bad.fields.includes(k) ? bad.n : 0 });

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      if (mode === "academy") {
        await api("/api/auth/signup/academy", {
          method: "POST", json: { academyName: form.academyName, email: form.email, password: form.password },
        });
        toast("업체 가입을 마쳤습니다");
        router.replace("/dashboard");
      } else {
        await api("/api/auth/signup/member", {
          method: "POST", json: { code: form.code, email: form.email, password: form.password, consent: form.consent },
        });
        toast("가입을 마쳤습니다");
        router.replace("/calendar");
      }
    } catch (err) {
      setError(errorMessage(err));
      const all = mode === "academy" ? ["academyName", "email", "password"] : ["code", "email", "password"];
      setBad((b) => ({ fields: errorFields(err, FIELD_OF_CODE, all), n: b.n + 1 }));
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="space-y-3">
      <SegmentedControl label="가입 종류" className="mb-1" value={mode} onChange={(m) => { setMode(m); setBad({ fields: [], n: bad.n }); setError(null); }}
        options={[{ value: "member", label: "회원 가입" }, { value: "academy", label: "업체 가입" }] as const} />
      {mode === "academy" ? (
        <FloatingInput label="업체(아카데미) 이름" required value={form.academyName} onChange={set("academyName")} {...fieldProps("academyName")} />
      ) : (
        <FloatingInput label="가입 코드" hint="아카데미에서 받은 8자리 코드" required value={form.code} onChange={set("code")}
          autoCapitalize="characters" className="uppercase tracking-widest" {...fieldProps("code")} />
      )}
      <FloatingInput label="이메일" type="email" autoComplete="email" required value={form.email} onChange={set("email")} {...fieldProps("email")} />
      <FloatingInput label="비밀번호" hint="8자 이상" type="password" autoComplete="new-password" minLength={8} required
        value={form.password} onChange={set("password")} {...fieldProps("password")} />
      {mode === "member" && (
        <label className="flex items-start gap-2 px-1 pt-1 text-sm text-zinc-700">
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
