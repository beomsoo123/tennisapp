"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { Badge, Button, Card, Empty, ErrorText, Input, PageHeader } from "@/components/ui";
import { api, errorMessage } from "@/lib/client";

interface Row { _id: string; name: string; phone: string; isMinor: boolean; hasAccount: boolean; remaining: number; available: number; paused: boolean }
interface ListRes { items: Row[]; total: number; totalMembers: number; page: number; limit: number }

export default function MembersPage() {
  const [q, setQ] = useState("");
  const [page, setPage] = useState(1);
  const [data, setData] = useState<ListRes | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const t = setTimeout(() => {
      api<ListRes>(`/api/members?page=${page}&limit=20&q=${encodeURIComponent(q)}`)
        .then(setData).catch((e) => setError(errorMessage(e)));
    }, 200);
    return () => clearTimeout(t);
  }, [q, page]);

  const pages = data ? Math.max(1, Math.ceil(data.total / data.limit)) : 1;
  return (
    <>
      <PageHeader title={`회원${data ? ` ${data.totalMembers}명` : ""}`}
        action={<Link href="/members/new"><Button>+ 회원 등록</Button></Link>} />
      <Input placeholder="이름 또는 연락처로 검색" value={q} onChange={(e) => { setQ(e.target.value); setPage(1); }} className="mb-3" />
      <ErrorText error={error} />
      <Card flush>
        {data && data.items.length === 0 ? <Empty>회원이 없습니다.</Empty> : (
          <ul className="divide-y divide-zinc-100">
            {data?.items.map((m) => (
              <li key={m._id}>
                <Link href={`/members/${m._id}`} className="flex items-center gap-2 px-5 py-4 transition hover:bg-zinc-50 active:bg-zinc-100">
                  <div className="min-w-0 flex-1">
                    <p className="text-[16px] font-semibold">{m.name} {m.isMinor && <span className="text-xs text-zinc-500">(미성년)</span>}</p>
                    <p className="text-sm text-zinc-500">{m.phone || "연락처 없음"}</p>
                  </div>
                  {m.paused && <Badge tone="amber">정지 중</Badge>}
                  {!m.hasAccount && <Badge>계정 없음</Badge>}
                  <Badge tone={m.remaining > 2 ? "green" : m.remaining > 0 ? "amber" : "rose"}>잔여 {m.remaining}</Badge>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </Card>
      {pages > 1 && (
        <div className="mt-3 flex items-center justify-center gap-2 text-sm">
          <Button variant="secondary" disabled={page <= 1} onClick={() => setPage(page - 1)}>이전</Button>
          <span>{page} / {pages}</span>
          <Button variant="secondary" disabled={page >= pages} onClick={() => setPage(page + 1)}>다음</Button>
        </div>
      )}
    </>
  );
}
