"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useToast } from "@/components/toast";
import { Button, cx, ErrorText, FloatingInput, SegmentedControl } from "@/components/ui";
import { api, errorFields, errorMessage, formatPhone, todayKst } from "@/lib/client";

/** 서버 오류 코드 → 흔들 칸 */
const FIELD_OF_CODE: Record<string, string[]> = { EMAIL_DUPLICATED: ["email"] };
/** 이 나이 미만은 보호자 연락처를 받는다 (서버 config.adultAge와 같다). */
const ADULT_AGE = 19;

function ageOn(birthDate: string, today: string) {
  const [by, bm, bd] = birthDate.split("-").map(Number);
  const [ty, tm, td] = today.split("-").map(Number);
  return ty - by - (tm < bm || (tm === bm && td < bd) ? 1 : 0);
}

const EMPTY = {
  academyName: "", name: "", birthDate: "", phone: "", guardianPhone: "", email: "", password: "",
  agreeTerms: false, agreePrivacy: false, agreeNotifications: false,
};
type Form = typeof EMPTY;

/** 동의 항목. required는 체크하지 않으면 가입할 수 없다. */
const CONSENTS = [
  { key: "agreeTerms", label: "서비스 이용약관 동의", href: "/terms", required: true },
  { key: "agreePrivacy", label: "개인정보 수집·이용 동의", href: "/privacy", detail: "이름·생년월일·연락처, 신분확인 사진 (회원 탈퇴·삭제 시 함께 삭제)", required: true },
  { key: "agreeNotifications", label: "레슨 알림 받기", detail: "예약 전날·시작 전 알림, 예약 변경 알림", required: false },
] as const;

export default function SignupPage() {
  const router = useRouter();
  const toast = useToast();
  const [mode, setMode] = useState<"member" | "academy">("member");
  const [form, setForm] = useState<Form>(EMPTY);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  /** 틀린 칸과, 흔들기를 다시 일으키는 번호 */
  const [bad, setBad] = useState<{ fields: string[]; n: number }>({ fields: [], n: 0 });

  const isMinor = form.birthDate !== "" && ageOn(form.birthDate, todayKst()) < ADULT_AGE;
  const set = <K extends keyof Form>(k: K, v: Form[K]) => {
    setForm((f) => ({ ...f, [k]: v }));
    if (bad.fields.includes(k)) setBad({ ...bad, fields: bad.fields.filter((x) => x !== k) });
  };
  const text = (k: keyof Form) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => set(k, e.target.value);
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
        return;
      }
      await api("/api/auth/signup/member", {
        method: "POST",
        json: {
          name: form.name, birthDate: form.birthDate, phone: form.phone,
          ...(isMinor ? { guardianPhone: form.guardianPhone } : {}),
          email: form.email, password: form.password,
          agreeTerms: form.agreeTerms, agreePrivacy: form.agreePrivacy, agreeNotifications: form.agreeNotifications,
        },
      });
      toast("가입을 마쳤습니다");
      // 다음은 아카데미에서 받은 연결 코드 입력
      router.replace("/join");
    } catch (err) {
      setError(errorMessage(err));
      const all = mode === "academy" ? ["academyName", "email", "password"] : [];
      setBad((b) => ({ fields: errorFields(err, FIELD_OF_CODE, all), n: b.n + 1 }));
    } finally {
      setBusy(false);
    }
  }

  const allAgreed = CONSENTS.every((c) => form[c.key]);
  return (
    // 묶음(가입 종류 / 입력칸 / 동의 / 가입 버튼) 사이는 24, 묶음 안은 8
    <form onSubmit={submit} className="space-y-6">
      <SegmentedControl label="가입 종류" value={mode}
        onChange={(m) => { setMode(m); setBad({ fields: [], n: bad.n }); setError(null); }}
        options={[{ value: "member", label: "개인 회원" }, { value: "academy", label: "업체" }] as const} />

      <div className="space-y-2">
      {mode === "academy" ? (
        <FloatingInput label="업체(아카데미) 이름" required value={form.academyName} onChange={text("academyName")} {...fieldProps("academyName")} />
      ) : (
        <>
          <FloatingInput label="이름" autoComplete="name" required value={form.name} onChange={text("name")} {...fieldProps("name")} />
          <FloatingInput label="생년월일" type="date" autoComplete="bday" required max={todayKst()} value={form.birthDate}
            onChange={text("birthDate")} {...fieldProps("birthDate")}
            hint={form.birthDate ? `만 ${ageOn(form.birthDate, todayKst())}세${isMinor ? " · 미성년자는 보호자 연락처가 필요합니다" : ""}` : undefined} />
          <FloatingInput label="전화번호" type="tel" inputMode="tel" autoComplete="tel" required
            pattern="[0-9\-]{9,15}" title="숫자와 - 로 입력하세요 (예: 010-1234-5678)"
            value={form.phone} onChange={(e) => set("phone", formatPhone(e.target.value, form.phone))} {...fieldProps("phone")} />
          {isMinor && (
            <FloatingInput label="보호자 전화번호" type="tel" inputMode="tel" required pattern="[0-9\-]{9,15}"
              value={form.guardianPhone} onChange={(e) => set("guardianPhone", formatPhone(e.target.value, form.guardianPhone))} {...fieldProps("guardianPhone")} />
          )}
        </>
      )}

      <FloatingInput label="이메일" type="email" autoComplete="email" required value={form.email} onChange={text("email")} {...fieldProps("email")} />
      <FloatingInput label="비밀번호" hint="8자 이상" type="password" autoComplete="new-password" minLength={8} required
        value={form.password} onChange={text("password")} {...fieldProps("password")} />
      </div>

      {mode === "member" && (
        <fieldset className="rounded-2xl bg-white p-4">
          <legend className="sr-only">약관 동의</legend>
          <label className="flex items-center gap-2 border-b border-zinc-100 pb-4 text-[15px] font-bold">
            <input type="checkbox" className="h-5 w-5 accent-emerald-600" checked={allAgreed}
              onChange={(e) => { for (const c of CONSENTS) set(c.key, e.target.checked); }} />
            전체 동의
          </label>
          <ul className="space-y-2 pt-4">
            {CONSENTS.map((c) => (
              <li key={c.key} className="flex items-start gap-2">
                <label className="flex flex-1 items-start gap-2 text-sm">
                  <input type="checkbox" className="mt-2 h-5 w-5 shrink-0 accent-emerald-600" required={c.required}
                    checked={form[c.key]} onChange={(e) => set(c.key, e.target.checked)} />
                  <span>
                    <span className={cx("mr-2 font-semibold", c.required ? "text-emerald-700" : "text-zinc-400")}>[{c.required ? "필수" : "선택"}]</span>
                    {c.label}
                    {"detail" in c && <span className="mt-2 block text-xs text-zinc-500">{c.detail}</span>}
                  </span>
                </label>
                {"href" in c && (
                  <a href={c.href} target="_blank" rel="noopener" className="-my-2 flex min-h-12 shrink-0 items-center px-2 text-sm font-medium text-zinc-500 underline underline-offset-2">
                    보기
                  </a>
                )}
              </li>
            ))}
          </ul>
        </fieldset>
      )}

      <div className="space-y-2">
      <ErrorText error={error} />
      <div>
        <Button type="submit" disabled={busy} size="lg">{busy ? "처리 중…" : "가입"}</Button>
      </div>
      <p className="text-center text-sm text-zinc-600">
        이미 계정이 있나요? <Link href="/login" className="inline-flex min-h-12 items-center font-medium text-emerald-700">로그인</Link>
      </p>
      </div>
    </form>
  );
}
