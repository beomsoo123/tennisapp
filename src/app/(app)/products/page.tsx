"use client";
import { useSession } from "@/components/session";
import { useToast } from "@/components/toast";
import { useState } from "react";
import { useLoad } from "@/components/useLoad";
import { Badge, Button, Card, EmptyState, ErrorState, ErrorText, Field, Input, Modal, PageHeader, RangeSlider, SegmentedControl, Skeleton, Stepper, WeekdayPicker, weekdaysLabel } from "@/components/ui";
import { api, errorMessage, PRODUCT_TYPE_LABEL, won } from "@/lib/client";

interface Product { _id: string; name: string; type: string; totalCount: number; lessonMinutes: number | null; price: number; periodDays: number | null; validDays: number | null; weekdays?: number[]; status: string }

export default function ProductsPage() {
  const toast = useToast();
  const { me } = useSession();
  const { data: items, error: loadError, loading, reload } = useLoad(() => api<Product[]>("/api/products"), []);
  /** 버튼 작업(활성화 등)이 실패했을 때 */
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState<Product | "new" | null>(null);
  const load = reload;

  /** 삭제는 되돌릴 수 없으므로 한 번 더 묻는다. 잠깐 숨기려면 비활성화를 권한다. */
  async function remove(p: Product) {
    if (!confirm(`"${p.name}" 상품을 삭제할까요?\n\n이미 결제된 수강권은 그대로 남아 계속 쓸 수 있습니다. 삭제는 되돌릴 수 없으니, 잠깐 숨기려면 [비활성화]를 쓰세요.`)) return;
    try {
      const r = await api<{ activeTickets: number }>(`/api/products/${p._id}`, { method: "DELETE" });
      toast(r.activeTickets > 0 ? `삭제했습니다. 사용 중인 수강권 ${r.activeTickets}개는 그대로입니다` : "상품을 삭제했습니다");
      load();
    } catch (e) {
      setError(errorMessage(e));
    }
  }

  return (
    <>
      <PageHeader title="수강 상품" action={<Button onClick={() => setEditing("new")}>+ 상품 등록</Button>} />
      <ErrorText error={error} />
      {loadError && !items ? <ErrorState message={loadError} onRetry={reload} /> : (
      <Card flush>
        {!items && loading ? (
          <div role="status" aria-label="불러오는 중">
            {Array.from({ length: 3 }, (_, i) => (
              <div key={i} className="flex items-center gap-4 border-b border-zinc-100 p-4 last:border-b-0">
                <div className="flex flex-1 flex-col gap-2"><Skeleton className="h-4 w-24" /><Skeleton className="h-4 w-40" /></div>
                <Skeleton className="h-12 w-16" />
              </div>
            ))}
          </div>
        ) : items?.length === 0 ? (
          <EmptyState icon="ticket" title="아직 상품이 없어요" description="쿠폰형·정기형 상품을 만들면 회원에게 결제 등록할 수 있습니다."
            action={<Button size="sm" onClick={() => setEditing("new")}>상품 등록</Button>} />
        ) : (
          <ul className="divide-y divide-zinc-100">
            {items?.map((p) => (
              // 휴대폰: 상품 정보 한 줄 + 버튼 줄, 넓은 화면: 한 줄에 모두
              <li key={p._id} className="flex flex-col gap-2 px-4 py-4 sm:flex-row sm:items-center">
                <div className="flex min-w-0 flex-1 items-start gap-2">
                  <div className="min-w-0 flex-1">
                    <p className="font-medium">{p.name}</p>
                    <p className="text-sm text-zinc-500">
                      {p.totalCount}회 · {p.lessonMinutes ?? me.rules.lessonMinutes}분 레슨 · {won(p.price)} ·{" "}
                      {p.type === "FIXED_SCHEDULE" ? `기간 ${p.periodDays}일` : p.validDays ? `유효 ${p.validDays}일` : "기간 없음"}
                      {p.type === "FIXED_SCHEDULE" && p.weekdays?.length ? ` · 매주 ${weekdaysLabel(p.weekdays)}` : ""}
                    </p>
                  </div>
                  <Badge tone="sky">{PRODUCT_TYPE_LABEL[p.type]}</Badge>
                  {p.status === "INACTIVE" && <Badge>비활성</Badge>}
                </div>
                <div className="flex gap-2">
                <Button variant="secondary" size="sm" onClick={() => setEditing(p)}>수정</Button>
                <Button variant="ghost" size="sm"
                  onClick={() => api(`/api/products/${p._id}`, { method: "PATCH", json: { status: p.status === "ACTIVE" ? "INACTIVE" : "ACTIVE" } })
                    .then(load).then(() => toast(p.status === "ACTIVE" ? "비활성화했습니다" : "활성화했습니다")).catch((e) => setError(errorMessage(e)))}>
                  {p.status === "ACTIVE" ? "비활성화" : "활성화"}
                </Button>
                <Button variant="ghost" size="sm" className="ml-auto sm:ml-0" onClick={() => remove(p)}>
                  {/* ghost 버튼의 글자색이 className보다 앞서므로 글자에 직접 색을 준다 */}
                  <span className="text-rose-600">삭제</span>
                </Button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </Card>
      )}
      <p className="mt-2 px-4 text-xs text-zinc-500">
        상품을 바꾸거나 삭제해도 이미 결제된 수강권에는 영향이 없습니다. 비활성 상품은 새로 결제할 수 없고, 다시 활성화할 수 있습니다.
      </p>
      {editing && <ProductModal product={editing === "new" ? null : editing} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); load(); }} />}
    </>
  );
}

const PERIOD_MARKS = [
  { value: 30, label: "1개월" }, { value: 90, label: "3개월" }, { value: 180, label: "6개월" }, { value: 365, label: "1년" },
];
/** 90 → "90일 (약 3개월)" */
function daysLabel(n: number) {
  const months = Math.round(n / 30);
  return n >= 28 ? `${n}일 (약 ${months >= 12 && n >= 360 ? `${Math.round(n / 365)}년` : `${months}개월`})` : `${n}일`;
}

function ProductModal({ product, onClose, onSaved }: { product: Product | null; onClose: () => void; onSaved: () => void }) {
  const toast = useToast();
  const { me } = useSession();
  /** 상품을 바꿔도 이미 결제된 수강권의 길이는 그대로다 (결제할 때 복사해 둔다). */
  const [minutes, setMinutes] = useState(product?.lessonMinutes ?? me.rules.lessonMinutes);
  const [f, setF] = useState({
    name: product?.name ?? "", type: product?.type ?? "COUPON", totalCount: String(product?.totalCount ?? 10),
    price: String(product?.price ?? 0), periodDays: String(product?.periodDays ?? 90), validDays: product?.validDays ? String(product.validDays) : "",
  });
  /** 정기형 수업 요일. 비워 두면 결제 등록할 때 요일을 고른다. */
  const [weekdays, setWeekdays] = useState<number[]>(product?.weekdays ?? []);
  const [error, setError] = useState<string | null>(null);
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setF({ ...f, [k]: e.target.value });

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const body: Record<string, unknown> = {
      name: f.name, totalCount: Number(f.totalCount), lessonMinutes: minutes, price: Number(f.price),
      ...(f.type === "FIXED_SCHEDULE" ? { periodDays: Number(f.periodDays), weekdays } : { validDays: f.validDays ? Number(f.validDays) : null }),
    };
    try {
      if (product) await api(`/api/products/${product._id}`, { method: "PATCH", json: body });
      else await api("/api/products", { method: "POST", json: { ...body, type: f.type } });
      toast(product ? "상품을 저장했습니다" : "상품을 등록했습니다");
      onSaved();
    } catch (err) {
      setError(errorMessage(err));
    }
  }

  return (
    <Modal open onClose={onClose} title={product ? "상품 수정" : "상품 등록"}>
      <form onSubmit={submit} className="space-y-6">
        <Field label="상품명"><Input required value={f.name} onChange={set("name")} placeholder="예: 레슨 10회권" /></Field>
        <Field label="종류" hint={f.type === "COUPON" ? "회원이 달력에서 직접 예약합니다." : "업체가 요일·시간을 정해 등록합니다."}>
          <SegmentedControl label="종류" value={f.type} disabled={Boolean(product)}
            onChange={(type) => setF({ ...f, type })}
            options={[{ value: "COUPON", label: "쿠폰형" }, { value: "FIXED_SCHEDULE", label: "정기형" }] as const} />
        </Field>
        <Field label="레슨 길이" hint={product ? "바꿔도 이미 결제된 수강권은 원래 길이 그대로입니다." : "이 상품으로 잡는 레슨의 길이입니다."}>
          <SegmentedControl label="레슨 길이" value={String(minutes)} onChange={(v) => setMinutes(Number(v))}
            options={me.rules.lessonLengths.map((n) => ({ value: String(n), label: `${n}분` }))} />
        </Field>
        <div className="grid gap-6 sm:grid-cols-2">
          <Field label="총 횟수">
            <Stepper label="총 횟수" unit="회" min={1} max={200} value={Number(f.totalCount) || 1}
              onChange={(n) => setF({ ...f, totalCount: String(n) })} />
          </Field>
          <Field label="가격(원)" hint={Number(f.price) > 0 ? won(Number(f.price)) : undefined}>
            <Input type="number" inputMode="numeric" min={0} step={1000} required value={f.price} onChange={set("price")} className="h-[58px]" />
          </Field>
        </div>
        {f.type === "FIXED_SCHEDULE" && (
          <div>
            <p className="mb-2 text-[13px] font-medium text-zinc-600">수업 요일</p>
            <WeekdayPicker label="수업 요일" value={weekdays} onChange={setWeekdays} />
            <p className="mt-2 text-xs text-zinc-500">
              {weekdays.length
                ? `매주 ${weekdaysLabel(weekdays)} 수업입니다. 결제 등록할 때 이 요일로만 들어갑니다.${product ? " 바꿔도 이미 결제된 수강권은 그대로입니다." : ""}`
                : "비워 두면 결제 등록할 때 요일을 고릅니다. 화·목 고정반이면 화·목을 눌러 두세요."}
            </p>
          </div>
        )}
        {f.type === "FIXED_SCHEDULE" ? (
          <Field label="기간" hint="기간이 끝나면 남은 횟수는 소멸합니다.">
            <RangeSlider label="기간" min={7} max={365} value={Number(f.periodDays) || 90}
              onChange={(n) => setF({ ...f, periodDays: String(n) })} format={daysLabel} marks={PERIOD_MARKS} />
          </Field>
        ) : (
          <Field label="유효기간" hint="맨 왼쪽은 기간 없음입니다. 기간이 지나면 남은 횟수는 소멸합니다.">
            {/* 0은 "기간 없음"(서버에는 null로 보낸다). */}
            <RangeSlider label="유효기간" min={0} max={365} value={Number(f.validDays) || 0}
              onChange={(n) => setF({ ...f, validDays: n === 0 ? "" : String(n) })}
              format={(n) => (n === 0 ? "기간 없음" : daysLabel(n))} marks={[{ value: 0, label: "없음" }, ...PERIOD_MARKS]} />
          </Field>
        )}
        <ErrorText error={error} />
        <div className="flex justify-end gap-2">
          <Button type="button" variant="secondary" onClick={onClose}>닫기</Button>
          <Button type="submit">저장</Button>
        </div>
      </form>
    </Modal>
  );
}
