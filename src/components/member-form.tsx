"use client";
import { useState } from "react";
import { Button, ErrorText, Field, Input, Textarea } from "@/components/ui";
import { errorMessage, formatPhone } from "@/lib/client";

export interface MemberFormValue {
  name: string; birthDate: string; phone: string; isMinor: boolean; guardianPhone: string;
  skillLevel: string; goal: string; memo: string; consent: boolean;
}

export const emptyMember: MemberFormValue = {
  name: "", birthDate: "", phone: "", isMinor: false, guardianPhone: "", skillLevel: "", goal: "", memo: "", consent: false,
};

export function MemberForm({ initial, submitLabel, onSubmit, showConsent }: {
  initial: MemberFormValue; submitLabel: string; showConsent: boolean;
  onSubmit: (v: Record<string, unknown>) => Promise<void>;
}) {
  const [v, setV] = useState(initial);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const set = (k: keyof MemberFormValue) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
    setV({ ...v, [k]: e.target.type === "checkbox" ? (e.target as HTMLInputElement).checked : e.target.value });

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await onSubmit({
        ...v,
        birthDate: v.birthDate || null,
        guardianPhone: v.isMinor ? v.guardianPhone : null,
        consent: showConsent ? v.consent : undefined,
      });
    } catch (err) {
      setError(errorMessage(err));
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="space-y-6">
      <div className="grid gap-6 sm:grid-cols-2">
        <Field label="이름 *"><Input required value={v.name} onChange={set("name")} /></Field>
        <Field label="생년월일"><Input type="date" value={v.birthDate} onChange={set("birthDate")} /></Field>
        <Field label="연락처"><Input type="tel" inputMode="tel" value={v.phone} placeholder="010-0000-0000"
          onChange={(e) => setV({ ...v, phone: formatPhone(e.target.value, v.phone) })} /></Field>
        <Field label="실력 수준"><Input value={v.skillLevel} onChange={set("skillLevel")} placeholder="입문 / 초급 / 중급…" /></Field>
      </div>
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" className="h-4 w-4" checked={v.isMinor} onChange={set("isMinor")} /> 미성년자
      </label>
      {v.isMinor && (
        <Field label="보호자 연락처 *"><Input type="tel" inputMode="tel" required value={v.guardianPhone} placeholder="010-0000-0000"
          onChange={(e) => setV({ ...v, guardianPhone: formatPhone(e.target.value, v.guardianPhone) })} /></Field>
      )}
      <Field label="목표"><Input value={v.goal} onChange={set("goal")} /></Field>
      <Field label="메모"><Textarea value={v.memo} onChange={set("memo")} /></Field>
      {showConsent && (
        <label className="flex items-start gap-2 text-sm text-zinc-700">
          <input type="checkbox" className="mt-2 h-4 w-4" checked={v.consent} onChange={set("consent")} />
          <span>회원(미성년자는 보호자)에게 신분확인 사진 수집·보관 동의를 받았습니다.</span>
        </label>
      )}
      <ErrorText error={error} />
      <div className="flex justify-end"><Button type="submit" disabled={busy}>{busy ? "저장 중…" : submitLabel}</Button></div>
    </form>
  );
}
