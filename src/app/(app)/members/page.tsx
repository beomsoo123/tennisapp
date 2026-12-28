"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { useToast } from "@/components/toast";
import { useLoad } from "@/components/useLoad";
import { Badge, Button, Card, EmptyState, ErrorState, ErrorText, Input, PageHeader, Skeleton } from "@/components/ui";
import { api, errorMessage } from "@/lib/client";

interface Row { _id: string; name: string; phone: string; isMinor: boolean; hasAccount: boolean; remaining: number; available: number; paused: boolean }
interface ListRes { items: Row[]; total: number; totalMembers: number; page: number; limit: number }

export default function MembersPage() {
  const [q, setQ] = useState("");
  const [page, setPage] = useState(1);
  // 검색어는 치는 동안 0.2초 기다렸다가 찾는다.
  const [query, setQuery] = useState("");
  useEffect(() => {
    const t = setTimeout(() => setQuery(q), 200);
    return () => clearTimeout(t);
  }, [q]);
  const { data, error, loading, reload } = useLoad(
    () => api<ListRes>(`/api/members?page=${page}&limit=20&q=${encodeURIComponent(query)}`), [query, page]);

  const pages = data ? Math.max(1, Math.ceil(data.total / data.limit)) : 1;
  return (
    <>
      <PageHeader title={`회원${data ? ` ${data.totalMembers}명` : ""}`}
        action={<Link href="/members/new"><Button>+ 회원 등록</Button></Link>} />
      <JoinCodeCard onChanged={reload} />
      <Input placeholder="이름 또는 연락처로 검색" value={q} onChange={(e) => { setQ(e.target.value); setPage(1); }} className="mb-2" />
      {error && !data ? <ErrorState message={error} onRetry={reload} /> : (
      <Card flush>
        {!data && loading ? <MemberRowsSkeleton /> : data?.items.length === 0 ? (
          query ? (
            <EmptyState icon="search" title="검색 결과가 없어요" description={`"${query}"와 맞는 이름이나 연락처가 없습니다.`} />
          ) : (
            <EmptyState icon="userPlus" title="아직 회원이 없어요"
              description="회원을 직접 등록하거나, 위의 연결 코드를 알려 주면 회원이 가입해 자동으로 등록됩니다."
              action={<Link href="/members/new"><Button size="sm">회원 등록</Button></Link>} />
          )
        ) : (
          <ul className="divide-y divide-zinc-100">
            {data?.items.map((m) => (
              <li key={m._id}>
                <Link href={`/members/${m._id}`} className="flex items-center gap-2 px-4 py-4 transition hover:bg-zinc-50 active:bg-zinc-100">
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
      )}
      {pages > 1 && (
        <div className="mt-2 flex items-center justify-center gap-2 text-sm">
          <Button variant="secondary" disabled={page <= 1} onClick={() => setPage(page - 1)}>이전</Button>
          <span>{page} / {pages}</span>
          <Button variant="secondary" disabled={page >= pages} onClick={() => setPage(page + 1)}>다음</Button>
        </div>
      )}
    </>
  );
}

/**
 * 회원 연결 코드. 업체가 회원에게 알려 주면, 회원은 앱에 가입한 뒤 이 코드를 넣어 이 아카데미에 연결된다
 * (연결되면 아래 회원 목록에 자동으로 생긴다). 코드가 새면 재발급하고, 이미 연결된 회원은 그대로다.
 */
function JoinCodeCard({ onChanged }: { onChanged: () => void }) {
  const toast = useToast();
  const [code, setCode] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    api<{ code: string }>("/api/academy/join-code").then((r) => setCode(r.code)).catch((e) => setError(errorMessage(e)));
  }, []);

  async function copy() {
    if (!code) return;
    try {
      await navigator.clipboard.writeText(code);
      toast("연결 코드를 복사했습니다");
    } catch {
      toast.error("복사하지 못했습니다. 코드를 직접 알려 주세요.");
    }
  }

  async function regenerate() {
    if (!confirm("새 코드를 만들까요? 지금 코드는 더 이상 쓸 수 없습니다. (이미 연결된 회원은 그대로입니다)")) return;
    try {
      setCode((await api<{ code: string }>("/api/academy/join-code", { method: "POST" })).code);
      toast("새 연결 코드를 만들었습니다");
      onChanged();
    } catch (e) {
      setError(errorMessage(e));
    }
  }

  return (
    <Card className="mb-6">
      <div className="flex flex-wrap items-center gap-2">
        <div className="min-w-0 flex-1">
          <p className="text-sm font-medium text-zinc-500">회원 연결 코드</p>
          <p className="mt-2 font-mono text-[28px] font-bold tracking-[0.3em] text-zinc-900">{code ?? "······"}</p>
        </div>
        <div className="flex gap-2">
          <Button variant="secondary" size="sm" disabled={!code} onClick={copy}>복사</Button>
          <Button variant="ghost" size="sm" disabled={!code} onClick={regenerate}>재발급</Button>
        </div>
      </div>
      <p className="mt-2 text-xs text-zinc-500">
        회원이 앱에 가입한 뒤 이 코드를 넣으면 아래 목록에 자동으로 등록됩니다. 연락처가 같은 회원이 이미 있으면 그 회원에 연결됩니다.
      </p>
      <ErrorText error={error} />
    </Card>
  );
}

function MemberRowsSkeleton() {
  return (
    <div role="status" aria-label="불러오는 중">
      {Array.from({ length: 4 }, (_, i) => (
        <div key={i} className="flex items-center gap-4 border-b border-zinc-100 p-4 last:border-b-0">
          <div className="flex flex-1 flex-col gap-2">
            <Skeleton className="h-4 w-20" />
            <Skeleton className="h-4 w-32" />
          </div>
          <Skeleton className="h-6 w-16" />
        </div>
      ))}
    </div>
  );
}
