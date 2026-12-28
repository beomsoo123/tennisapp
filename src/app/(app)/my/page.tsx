"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { useSession } from "@/components/session";
import { Badge, Button, Card, EmptyState, PageHeader, Tabs } from "@/components/ui";
import { PRODUCT_STATUS_LABEL, PRODUCT_TYPE_LABEL } from "@/lib/client";

export default function MyProductsPage() {
  const { me, reload } = useSession();
  useEffect(() => { reload(); }, [reload]);
  const products = me.products ?? [];
  const active = products.filter((p) => p.status === "ACTIVE");
  const remaining = active.reduce((n, p) => n + p.remaining, 0);
  const available = active.reduce((n, p) => n + p.available, 0);
  const [tab, setTab] = useState<"active" | "past">("active");
  /** 사용 중이 아닌 것(소진·만료·양도·환불)은 "지난 수강권" 탭으로 모은다. */
  const shown = tab === "active" ? active : products.filter((p) => p.status !== "ACTIVE");
  return (
    <>
      <PageHeader title={`${me.member?.name ?? ""}님의 수강권`} action={<Link href="/calendar"><Button>예약하기</Button></Link>} />
      {/* Card는 흰 바탕이 기본이라 색 바탕 카드는 div로 직접 그린다. */}
      <div className="rounded-3xl bg-emerald-600 p-4 text-white sm:p-6">
        <p className="text-sm opacity-80">잔여 횟수</p>
        <p className="mt-2 text-[32px] font-bold leading-tight tracking-tight tabular-nums">{remaining}회</p>
        <p className="text-sm opacity-80">새로 예약 가능 {available}회</p>
      </div>
      <Tabs label="수강권" className="mb-2 mt-6" value={tab} onChange={setTab}
        tabs={[
          { value: "active", label: "사용 중", count: active.length },
          { value: "past", label: "지난 수강권", count: products.length - active.length },
        ] as const} />
      {shown.length === 0 ? (
        <EmptyState icon="ticket" title={tab === "active" ? "사용 중인 수강권이 없어요" : "지난 수강권이 없어요"}
          description={tab === "active" ? "아카데미에 결제를 요청하면 여기에 보입니다." : "다 쓰거나 기간이 끝난 수강권이 여기에 모입니다."} />
      ) : (
        <ul className="space-y-2">
          {shown.map((p) => (
            <li key={p._id}>
              <Card>
                <div className="flex flex-wrap items-center gap-2">
                  <p className="flex-1 font-medium">{p.productName}</p>
                  <Badge tone="sky">{PRODUCT_TYPE_LABEL[p.type]}</Badge>
                  <Badge tone={p.status === "ACTIVE" ? "green" : "zinc"}>{PRODUCT_STATUS_LABEL[p.status]}</Badge>
                  {p.pausedNow && <Badge tone="amber">휴회 중</Badge>}
                </div>
                <p className="mt-2 text-sm">잔여 <b>{p.remaining}</b> / {p.totalCount}회 <span className="text-zinc-500">· {p.lessonMinutes}분 레슨 · 사용 {p.usedCount} · 예약 중 {p.reservedCount} · 예약 가능 {p.available}</span></p>
                <p className="text-xs text-zinc-500">기간 {p.startsOn} ~ {p.endsOn ?? "무기한"}</p>
                {p.pauses.map((x) => <p key={x.startDate} className="text-xs text-amber-800">휴회 {x.startDate} ~ {x.endDate}</p>)}
              </Card>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
