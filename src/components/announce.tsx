"use client";
/**
 * 업체 공지: 대시보드 카드(최근 보낸 공지)와 보내기 창.
 * 받는 사람을 고르면 몇 명이 받는지 먼저 보여 준다. 앱 계정이 없는 회원은 받지 못하므로 수를 따로 알린다.
 */
import { useEffect, useState } from "react";
import { useToast } from "@/components/toast";
import { useLoad } from "@/components/useLoad";
import { Button, Card, EmptyState, ErrorText, Field, Input, Modal, SegmentedControl, Skeleton, Textarea } from "@/components/ui";
import { api, errorMessage, kstDate, kstTime, todayKst } from "@/lib/client";

interface Sent { _id: string; title: string; body: string; target: "ALL" | "DATE"; date: string | null; recipientCount: number; createdAt: string }

const short = (d: string) => `${Number(d.slice(5, 7))}/${Number(d.slice(8, 10))}`;

export function AnnouncementsCard() {
  const { data, loading, reload } = useLoad(() => api<Sent[]>("/api/announcements"), []);
  const [open, setOpen] = useState(false);
  return (
    <Card>
      <div className="mb-2 flex items-center justify-between gap-2">
        <h2 className="text-lg font-bold tracking-tight">공지</h2>
        <Button size="sm" onClick={() => setOpen(true)}>공지 보내기</Button>
      </div>
      {!data && loading ? (
        <div className="flex flex-col gap-2"><Skeleton className="h-12 w-full" /><Skeleton className="h-12 w-full" /></div>
      ) : !data || data.length === 0 ? (
        <EmptyState icon="bell" title="보낸 공지가 없어요" description="휴강·코트 변경 같은 소식을 회원들 휴대폰으로 한 번에 알릴 수 있어요." />
      ) : (
        <ul className="divide-y divide-zinc-100">
          {data.slice(0, 3).map((a) => (
            <li key={a._id} className="flex flex-col gap-1 py-4">
              <div className="flex items-baseline gap-2">
                <span className="min-w-0 flex-1 truncate text-[15px] font-semibold">{a.title}</span>
                <span className="shrink-0 text-xs text-zinc-400">{short(kstDate(a.createdAt))} {kstTime(a.createdAt)}</span>
              </div>
              <span className="text-sm text-zinc-500">
                {a.target === "ALL" ? "전체 회원" : `${short(a.date!)} 레슨 회원`} · {a.recipientCount}명에게 보냄
              </span>
            </li>
          ))}
        </ul>
      )}
      {open && <AnnounceModal onClose={() => setOpen(false)} onSent={() => { setOpen(false); reload(); }} />}
    </Card>
  );
}

function AnnounceModal({ onClose, onSent }: { onClose: () => void; onSent: () => void }) {
  const toast = useToast();
  const [target, setTarget] = useState<"ALL" | "DATE">("ALL");
  const [date, setDate] = useState(todayKst());
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [count, setCount] = useState<{ count: number; withoutApp: number } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let alive = true;
    const q = target === "ALL" ? "target=ALL" : `target=DATE&date=${date}`;
    api<{ count: number; withoutApp: number }>(`/api/announcements/recipients?${q}`)
      .then((r) => alive && setCount(r)).catch(() => alive && setCount(null));
    return () => { alive = false; };
  }, [target, date]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!count || count.count === 0) return;
    if (!confirm(`회원 ${count.count}명에게 공지를 보낼까요?`)) return;
    setBusy(true);
    setError(null);
    try {
      const r = await api<{ recipientCount: number }>("/api/announcements", {
        method: "POST", json: { target, ...(target === "DATE" ? { date } : {}), title, body },
      });
      toast(`${r.recipientCount}명에게 공지를 보냈습니다`);
      onSent();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal open onClose={onClose} title="공지 보내기">
      <form onSubmit={submit} className="flex flex-col gap-6">
        <Field label="받는 사람">
          <SegmentedControl label="받는 사람" value={target} onChange={setTarget}
            options={[{ value: "ALL", label: "전체 회원" }, { value: "DATE", label: "날짜로 고르기" }] as const} />
        </Field>
        {target === "DATE" && (
          <Field label="이날 레슨이 있는 회원"><Input type="date" required value={date} onChange={(e) => setDate(e.target.value)} /></Field>
        )}
        <p className="-mt-4 rounded-xl bg-zinc-50 p-4 text-sm text-zinc-600">
          {count === null ? "받는 사람을 세는 중…" : count.count === 0
            ? "받을 수 있는 회원이 없어요. 앱에 가입해 연결 코드를 넣은 회원만 공지를 받아요."
            : <>회원 <b className="text-zinc-900">{count.count}명</b>에게 알림이 갑니다.{count.withoutApp > 0 && ` 앱 계정이 없는 ${count.withoutApp}명은 받지 못해요.`}</>}
        </p>
        <Field label="제목"><Input required maxLength={60} value={title} onChange={(e) => setTitle(e.target.value)} placeholder="예) 오늘 비로 레슨 쉽니다" /></Field>
        <Field label="내용 (선택)">
          <Textarea maxLength={500} value={body} onChange={(e) => setBody(e.target.value)} placeholder="예) 오늘 레슨은 다음 주로 옮겨 드릴게요. 따로 연락드리겠습니다." />
        </Field>
        <ErrorText error={error} />
        <div className="flex justify-end gap-2">
          <Button type="button" variant="secondary" onClick={onClose}>닫기</Button>
          <Button type="submit" disabled={busy || !title.trim() || !count || count.count === 0}>{busy ? "보내는 중…" : "보내기"}</Button>
        </div>
      </form>
    </Modal>
  );
}
