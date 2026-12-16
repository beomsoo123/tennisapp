"use client";
import { useCallback, useEffect, useState } from "react";
import { Badge, Button, Card, Empty, ErrorText, Field, Input, Modal, PageHeader, Select } from "@/components/ui";
import { api, errorMessage, PRODUCT_TYPE_LABEL, won } from "@/lib/client";

interface Product { _id: string; name: string; type: string; totalCount: number; price: number; periodDays: number | null; validDays: number | null; status: string }

export default function ProductsPage() {
  const [items, setItems] = useState<Product[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState<Product | "new" | null>(null);
  const load = useCallback(() => api<Product[]>("/api/products").then(setItems).catch((e) => setError(errorMessage(e))), []);
  useEffect(() => { load(); }, [load]);

  return (
    <>
      <PageHeader title="수강 상품" action={<Button onClick={() => setEditing("new")}>+ 상품 등록</Button>} />
      <ErrorText error={error} />
      <Card className="p-0">
        {items?.length === 0 ? <Empty>등록된 상품이 없습니다.</Empty> : (
          <ul className="divide-y divide-zinc-100">
            {items?.map((p) => (
              <li key={p._id} className="flex flex-wrap items-center gap-2 px-4 py-3">
                <div className="min-w-0 flex-1">
                  <p className="font-medium">{p.name}</p>
                  <p className="text-sm text-zinc-500">
                    {p.totalCount}회 · {won(p.price)} ·{" "}
                    {p.type === "FIXED_SCHEDULE" ? `기간 ${p.periodDays}일` : p.validDays ? `유효 ${p.validDays}일` : "기간 없음"}
                  </p>
                </div>
                <Badge tone="sky">{PRODUCT_TYPE_LABEL[p.type]}</Badge>
                {p.status === "INACTIVE" && <Badge>비활성</Badge>}
                <Button variant="secondary" className="px-2.5 py-1 text-xs" onClick={() => setEditing(p)}>수정</Button>
                <Button variant="ghost" className="px-2.5 py-1 text-xs"
                  onClick={() => api(`/api/products/${p._id}`, { method: "PATCH", json: { status: p.status === "ACTIVE" ? "INACTIVE" : "ACTIVE" } })
                    .then(load).catch((e) => setError(errorMessage(e)))}>
                  {p.status === "ACTIVE" ? "비활성화" : "활성화"}
                </Button>
              </li>
            ))}
          </ul>
        )}
      </Card>
      <p className="mt-2 text-xs text-zinc-500">상품을 바꿔도 이미 결제된 수강권에는 영향이 없습니다. 비활성 상품은 새로 결제할 수 없습니다.</p>
      {editing && <ProductModal product={editing === "new" ? null : editing} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); load(); }} />}
    </>
  );
}

function ProductModal({ product, onClose, onSaved }: { product: Product | null; onClose: () => void; onSaved: () => void }) {
  const [f, setF] = useState({
    name: product?.name ?? "", type: product?.type ?? "COUPON", totalCount: String(product?.totalCount ?? 10),
    price: String(product?.price ?? 0), periodDays: String(product?.periodDays ?? 90), validDays: product?.validDays ? String(product.validDays) : "",
  });
  const [error, setError] = useState<string | null>(null);
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setF({ ...f, [k]: e.target.value });

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const body: Record<string, unknown> = {
      name: f.name, totalCount: Number(f.totalCount), price: Number(f.price),
      ...(f.type === "FIXED_SCHEDULE" ? { periodDays: Number(f.periodDays) } : { validDays: f.validDays ? Number(f.validDays) : null }),
    };
    try {
      if (product) await api(`/api/products/${product._id}`, { method: "PATCH", json: body });
      else await api("/api/products", { method: "POST", json: { ...body, type: f.type } });
      onSaved();
    } catch (err) {
      setError(errorMessage(err));
    }
  }

  return (
    <Modal open onClose={onClose} title={product ? "상품 수정" : "상품 등록"}>
      <form onSubmit={submit} className="space-y-3">
        <Field label="상품명"><Input required value={f.name} onChange={set("name")} placeholder="예: 레슨 10회권" /></Field>
        <Field label="종류" hint={f.type === "COUPON" ? "회원이 달력에서 직접 예약합니다." : "업체가 요일·시간을 정해 등록합니다."}>
          <Select value={f.type} onChange={set("type")} disabled={Boolean(product)}>
            <option value="COUPON">쿠폰형</option>
            <option value="FIXED_SCHEDULE">정기형</option>
          </Select>
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="총 횟수"><Input type="number" min={1} required value={f.totalCount} onChange={set("totalCount")} /></Field>
          <Field label="가격(원)"><Input type="number" min={0} required value={f.price} onChange={set("price")} /></Field>
        </div>
        {f.type === "FIXED_SCHEDULE" ? (
          <Field label="기간(일)" hint="기간이 끝나면 남은 횟수는 소멸합니다."><Input type="number" min={1} required value={f.periodDays} onChange={set("periodDays")} /></Field>
        ) : (
          <Field label="유효기간(일)" hint="비워 두면 기간 없음"><Input type="number" min={1} value={f.validDays} onChange={set("validDays")} /></Field>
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
