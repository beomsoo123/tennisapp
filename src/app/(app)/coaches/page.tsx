"use client";
import { useCallback, useEffect, useState } from "react";
import { Badge, Button, Card, Empty, ErrorText, Input, PageHeader } from "@/components/ui";
import { api, errorMessage } from "@/lib/client";

interface Coach { _id: string; name: string; status: string }

export default function CoachesPage() {
  const [items, setItems] = useState<Coach[] | null>(null);
  const [name, setName] = useState("");
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(() => api<Coach[]>("/api/coaches").then(setItems).catch((e) => setError(errorMessage(e))), []);
  useEffect(() => { load(); }, [load]);

  const run = (p: Promise<unknown>) => p.then(load).catch((e) => setError(errorMessage(e)));

  return (
    <>
      <PageHeader title="선생님" />
      <form className="mb-3 flex gap-2" onSubmit={(e) => {
        e.preventDefault();
        setError(null);
        run(api("/api/coaches", { method: "POST", json: { name } }).then(() => setName("")));
      }}>
        <Input placeholder="선생님 이름" required value={name} onChange={(e) => setName(e.target.value)} />
        <Button type="submit" className="shrink-0">추가</Button>
      </form>
      <ErrorText error={error} />
      <Card className="p-0">
        {items?.length === 0 ? <Empty>등록된 선생님이 없습니다. 레슨을 만들려면 먼저 추가하세요.</Empty> : (
          <ul className="divide-y divide-zinc-100">
            {items?.map((c) => (
              <li key={c._id} className="flex items-center gap-2 px-4 py-3">
                <span className="flex-1 font-medium">{c.name}</span>
                {c.status === "INACTIVE" && <Badge>비활성</Badge>}
                <Button variant="ghost" className="px-2.5 py-1 text-xs" onClick={() => {
                  const next = prompt("새 이름", c.name);
                  if (next && next !== c.name) run(api(`/api/coaches/${c._id}`, { method: "PATCH", json: { name: next } }));
                }}>이름 수정</Button>
                <Button variant="secondary" className="px-2.5 py-1 text-xs"
                  onClick={() => run(api(`/api/coaches/${c._id}`, { method: "PATCH", json: { status: c.status === "ACTIVE" ? "INACTIVE" : "ACTIVE" } }))}>
                  {c.status === "ACTIVE" ? "비활성화" : "활성화"}
                </Button>
              </li>
            ))}
          </ul>
        )}
      </Card>
      <p className="mt-2 text-xs text-zinc-500">퇴직한 선생님은 비활성화하세요. 기존 레슨 기록은 그대로 남습니다.</p>
    </>
  );
}
