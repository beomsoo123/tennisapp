"use client";
import { useToast } from "@/components/toast";
import { useRouter } from "next/navigation";
import { emptyMember, MemberForm } from "@/components/member-form";
import { Card, PageHeader } from "@/components/ui";
import { api } from "@/lib/client";

export default function NewMemberPage() {
  const router = useRouter();
  const toast = useToast();
  return (
    <>
      <PageHeader title="회원 등록" />
      <Card>
        <MemberForm initial={emptyMember} submitLabel="등록" showConsent
          onSubmit={async (v) => {
            const m = await api<{ _id: string }>("/api/members", { method: "POST", json: v });
            toast("회원을 등록했습니다");
            router.replace(`/members/${m._id}`);
          }} />
      </Card>
    </>
  );
}
