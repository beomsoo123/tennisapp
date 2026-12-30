"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { AvailabilityModal } from "@/components/calendar/availability";
import { CreateLessonModal } from "@/components/calendar/modals";
import { useSession } from "@/components/session";
import { WithdrawButton } from "@/components/withdraw";
import { Badge, Button, Card, EmptyState, PageHeader, Tabs } from "@/components/ui";
import { PRODUCT_STATUS_LABEL, PRODUCT_TYPE_LABEL } from "@/lib/client";

type Product = NonNullable<ReturnType<typeof useSession>["me"]["products"]>[number];

/** 이 수강권으로 회원이 직접 예약할 수 있는지. 안 되면 이유를 돌려준다. */
function bookability(p: Product): { ok: true } | { ok: false; why: string } {
  if (p.status !== "ACTIVE") return { ok: false, why: "" };
  if (p.type !== "COUPON") return { ok: false, why: "정기형은 정해진 요일·시간에 아카데미가 예약해 둡니다." };
  if (p.pausedNow) return { ok: false, why: "휴회 중에는 예약할 수 없어요." };
  if (p.available <= 0) return { ok: false, why: "새로 예약할 수 있는 횟수가 없어요." };
  return { ok: true };
}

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

  /**
   * 예약 흐름: 수강권 [예약하기] → 가능 시간(그 수강권의 레슨 길이로 날짜 → 시각) → 예약 화면(수강권 미리 선택).
   * 맨 위 [예약하기]는 결제일이 빠른 예약 가능 쿠폰으로 연다 (서버의 자동 선택과 같은 순서).
   */
  const bookable = active.filter((p) => bookability(p).ok);
  const [finding, setFinding] = useState<Product | null>(null);
  const [booking, setBooking] = useState<{ date: string; time: string; memberProductId: string } | null>(null);

  return (
    <>
      <PageHeader title={`${me.member?.name ?? ""}님의 수강권`}
        action={bookable.length > 0
          ? <Button onClick={() => setFinding(bookable[0])}>예약하기</Button>
          : <Link href="/calendar"><Button variant="secondary">캘린더</Button></Link>} />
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
                <BookRow product={p} onBook={() => setFinding(p)} />
              </Card>
            </li>
          ))}
        </ul>
      )}

      <div className="mt-6 flex justify-end"><WithdrawButton hasAcademy /></div>

      {finding && (
        <AvailabilityModal lengths={[finding.lessonMinutes]} defaultMinutes={finding.lessonMinutes}
          title={`${finding.productName} 예약`} onClose={() => setFinding(null)}
          onPick={(date, time) => { setBooking({ date, time, memberProductId: finding._id }); setFinding(null); }} />
      )}
      {booking && (
        <CreateLessonModal key={`${booking.date}T${booking.time}`} initial={booking}
          onClose={() => setBooking(null)} onSaved={() => setBooking(null)} />
      )}
    </>
  );
}

/** 수강권 카드 아래: 예약 버튼, 또는 예약할 수 없는 이유 */
function BookRow({ product, onBook }: { product: Product; onBook: () => void }) {
  const b = bookability(product);
  if (b.ok) {
    return (
      <div className="mt-4 flex gap-2">
        <Button className="flex-1" onClick={onBook}>예약하기</Button>
      </div>
    );
  }
  return b.why ? <p className="mt-4 rounded-xl bg-zinc-50 p-4 text-sm text-zinc-500">{b.why}</p> : null;
}
