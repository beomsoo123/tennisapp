"use client";
import { useRouter } from "next/navigation";
import { emptyMember, MemberForm } from "@/components/member-form";
import { Card, PageHeader } from "@/components/ui";
import { api } from "@/lib/client";

export default function NewMemberPage() {
  const router = useRouter();
  return (
    <>
      <PageHeader title="회원 등록" />
      <Card>
        <MemberForm initial={emptyMember} submitLabel="등록" showConsent
          onSubmit={async (v) => {
            const m = await api<{ _id: string }>("/api/members", { method: "POST", json: v });
            router.replace(`/members/${m._id}`);
          }} />
      </Card>
    </>
  );
}
