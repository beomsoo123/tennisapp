"use client";
import { useToast } from "@/components/toast";
import { useParams, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { MemberForm, type MemberFormValue } from "@/components/member-form";
import { Card, ErrorState, PageHeader, Skeleton, SkeletonScreen } from "@/components/ui";
import { api, errorMessage } from "@/lib/client";

export default function EditMemberPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const toast = useToast();
  const [initial, setInitial] = useState<MemberFormValue | null>(null);
  const [hasConsent, setHasConsent] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    api<{ member: Record<string, unknown> }>(`/api/members/${id}`).then(({ member: m }) => {
      setHasConsent(Boolean(m.consentAt));
      setInitial({
        name: String(m.name ?? ""), birthDate: String(m.birthDate ?? ""), phone: String(m.phone ?? ""),
        isMinor: Boolean(m.isMinor), guardianPhone: String(m.guardianPhone ?? ""), skillLevel: String(m.skillLevel ?? ""),
        goal: String(m.goal ?? ""), memo: String(m.memo ?? ""), consent: Boolean(m.consentAt),
      });
      setError(null);
    }).catch((e) => setError(errorMessage(e)));
  }, [id, attempt]);
  if (!initial && error) return (<><PageHeader title="회원 정보 수정" /><ErrorState message={error} onRetry={() => setAttempt((n) => n + 1)} /></>);
  if (!initial) return <SkeletonScreen>
      <Skeleton className="ml-4 h-8 w-36" />
      <div className="flex flex-col gap-6 rounded-3xl bg-white p-4">
        {Array.from({ length: 5 }, (_, i) => (
          <div key={i} className="flex flex-col gap-2"><Skeleton className="h-4 w-16" /><Skeleton className="h-12 w-full" /></div>
        ))}
      </div>
    </SkeletonScreen>;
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
