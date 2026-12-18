"use client";
import { useToast } from "@/components/toast";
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

  const toast = useToast();
  const run = (p: Promise<unknown>, done: string) =>
    p.then(load).then(() => toast(done)).catch((e) => setError(errorMessage(e)));

  return (
    <>
      <PageHeader title="선생님" />
      <form className="mb-3 flex gap-2" onSubmit={(e) => {
        e.preventDefault();
        setError(null);
        run(api("/api/coaches", { method: "POST", json: { name } }).then(() => setName("")), `${name} 선생님을 추가했습니다`);
      }}>
        <Input placeholder="선생님 이름" required value={name} onChange={(e) => setName(e.target.value)} />
        <Button type="submit" className="shrink-0">추가</Button>
      </form>
      <ErrorText error={error} />
      <Card flush>
        {items?.length === 0 ? <Empty>등록된 선생님이 없습니다. 레슨을 만들려면 먼저 추가하세요.</Empty> : (
          <ul className="divide-y divide-zinc-100">
            {items?.map((c) => (
              <li key={c._id} className="flex items-center gap-2 px-5 py-4">
                <span className="flex-1 font-medium">{c.name}</span>
                {c.status === "INACTIVE" && <Badge>비활성</Badge>}
                <Button variant="ghost" size="sm" onClick={() => {
                  const next = prompt("새 이름", c.name);
                  if (next && next !== c.name) run(api(`/api/coaches/${c._id}`, { method: "PATCH", json: { name: next } }), "이름을 바꿨습니다");
                }}>이름 수정</Button>
                <Button variant="secondary" size="sm"
                  onClick={() => run(api(`/api/coaches/${c._id}`, { method: "PATCH", json: { status: c.status === "ACTIVE" ? "INACTIVE" : "ACTIVE" } }),
                    c.status === "ACTIVE" ? "비활성화했습니다" : "활성화했습니다")}>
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
