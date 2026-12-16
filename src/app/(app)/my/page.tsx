"use client";
import Link from "next/link";
import { useEffect } from "react";
import { useSession } from "@/components/session";
import { Badge, Button, Card, Empty, PageHeader } from "@/components/ui";
import { PRODUCT_STATUS_LABEL, PRODUCT_TYPE_LABEL } from "@/lib/client";

export default function MyProductsPage() {
  const { me, reload } = useSession();
  useEffect(() => { reload(); }, [reload]);
  const products = me.products ?? [];
  const active = products.filter((p) => p.status === "ACTIVE");
  const remaining = active.reduce((n, p) => n + p.remaining, 0);
  const available = active.reduce((n, p) => n + p.available, 0);
  return (
    <>
      <PageHeader title={`${me.member?.name ?? ""}님의 수강권`} action={<Link href="/calendar"><Button>예약하기</Button></Link>} />
      <Card className="mb-3 bg-emerald-700 text-white">
        <p className="text-sm opacity-80">잔여 횟수</p>
        <p className="text-3xl font-bold tabular-nums">{remaining}회</p>
        <p className="text-sm opacity-80">새로 예약 가능 {available}회</p>
      </Card>
      {products.length === 0 ? <Empty>수강권이 없습니다. 아카데미에 문의하세요.</Empty> : (
        <ul className="space-y-2">
          {products.map((p) => (
            <li key={p._id}>
              <Card>
                <div className="flex flex-wrap items-center gap-2">
                  <p className="flex-1 font-medium">{p.productName}</p>
                  <Badge tone="sky">{PRODUCT_TYPE_LABEL[p.type]}</Badge>
                  <Badge tone={p.status === "ACTIVE" ? "green" : "zinc"}>{PRODUCT_STATUS_LABEL[p.status]}</Badge>
                  {p.pausedNow && <Badge tone="amber">휴회 중</Badge>}
                </div>
                <p className="mt-1 text-sm">잔여 <b>{p.remaining}</b> / {p.totalCount}회 <span className="text-zinc-500">· 사용 {p.usedCount} · 예약 중 {p.reservedCount} · 예약 가능 {p.available}</span></p>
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
