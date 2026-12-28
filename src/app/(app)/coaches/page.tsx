"use client";
import { useToast } from "@/components/toast";
import { useState } from "react";
import { useLoad } from "@/components/useLoad";
import { Badge, Button, Card, EmptyState, ErrorState, ErrorText, Input, PageHeader, Skeleton } from "@/components/ui";
import { api, errorMessage } from "@/lib/client";

interface Coach { _id: string; name: string; status: string }

export default function CoachesPage() {
  const { data: items, error: loadError, loading, reload: load } = useLoad(() => api<Coach[]>("/api/coaches"), []);
  const [name, setName] = useState("");
  /** 추가·이름 수정 등 버튼 작업이 실패했을 때 */
  const [error, setError] = useState<string | null>(null);

  const toast = useToast();
  const run = (p: Promise<unknown>, done: string) =>
    p.then(load).then(() => toast(done)).catch((e) => setError(errorMessage(e)));

  return (
    <>
      <PageHeader title="선생님" />
      <form className="mb-2 flex gap-2" onSubmit={(e) => {
        e.preventDefault();
        setError(null);
        run(api("/api/coaches", { method: "POST", json: { name } }).then(() => setName("")), `${name} 선생님을 추가했습니다`);
      }}>
        <Input placeholder="선생님 이름" required value={name} onChange={(e) => setName(e.target.value)} />
        <Button type="submit" className="shrink-0">추가</Button>
      </form>
      <ErrorText error={error} />
      {loadError && !items ? <ErrorState message={loadError} onRetry={load} /> : (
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
          <EmptyState icon="coach" title="아직 선생님이 없어요" description="레슨을 잡으려면 먼저 위에서 선생님을 추가하세요." />
        ) : (
          <ul className="divide-y divide-zinc-100">
            {items?.map((c) => (
              <li key={c._id} className="flex items-center gap-2 px-4 py-4">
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
      )}
      <p className="mt-2 px-4 text-xs text-zinc-500">퇴직한 선생님은 비활성화하세요. 기존 레슨 기록은 그대로 남습니다.</p>
    </>
  );
}
