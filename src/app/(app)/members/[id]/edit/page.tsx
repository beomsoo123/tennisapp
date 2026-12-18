"use client";
import { useToast } from "@/components/toast";
import { useParams, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { MemberForm, type MemberFormValue } from "@/components/member-form";
import { Card, PageHeader } from "@/components/ui";
import { api } from "@/lib/client";

export default function EditMemberPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const toast = useToast();
  const [initial, setInitial] = useState<MemberFormValue | null>(null);
  const [hasConsent, setHasConsent] = useState(false);
  useEffect(() => {
    api<{ member: Record<string, unknown> }>(`/api/members/${id}`).then(({ member: m }) => {
      setHasConsent(Boolean(m.consentAt));
      setInitial({
        name: String(m.name ?? ""), birthDate: String(m.birthDate ?? ""), phone: String(m.phone ?? ""),
        isMinor: Boolean(m.isMinor), guardianPhone: String(m.guardianPhone ?? ""), skillLevel: String(m.skillLevel ?? ""),
        goal: String(m.goal ?? ""), memo: String(m.memo ?? ""), consent: Boolean(m.consentAt),
      });
    });
  }, [id]);
  if (!initial) return <p className="text-sm text-zinc-500">불러오는 중…</p>;
  return (
    <>
      <PageHeader title="회원 정보 수정" />
      <Card>
        <MemberForm initial={initial} submitLabel="저장" showConsent={!hasConsent}
          onSubmit={async (v) => {
            await api(`/api/members/${id}`, { method: "PATCH", json: v });
            toast("저장했습니다");
            router.replace(`/members/${id}`);
          }} />
      </Card>
    </>
  );
}
