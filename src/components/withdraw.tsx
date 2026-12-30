"use client";
/**
 * 개인회원 탈퇴. 무엇이 지워지고 무엇이 남는지 먼저 보여 주고, 비밀번호를 다시 넣어야 탈퇴된다.
 * 지워짐: 로그인 계정(이메일·비밀번호·가입 정보), 알림함, 이 계정으로 등록한 알림 기기
 * 남음: 아카데미의 회원 카드와 수강 기록·예약 (아카데미가 관리, 삭제는 아카데미에 요청)
 */
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useToast } from "@/components/toast";
import { Button, ErrorText, FloatingInput, Modal } from "@/components/ui";
import { api, errorMessage } from "@/lib/client";
import { disablePush } from "@/lib/push";

export function WithdrawButton({ hasAcademy }: { hasAcademy: boolean }) {
  const router = useRouter();
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [shake, setShake] = useState(0);
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!confirm("정말 탈퇴할까요? 되돌릴 수 없습니다.")) return;
    setBusy(true);
    setError(null);
    try {
      await disablePush().catch(() => {});
      await api("/api/me/withdraw", { method: "POST", json: { password } });
      toast("탈퇴했습니다. 그동안 이용해 주셔서 감사합니다.");
      router.replace("/login");
    } catch (err) {
      setError(errorMessage(err));
      setShake((n) => n + 1);
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <button type="button" onClick={() => setOpen(true)}
        className="flex min-h-12 items-center px-4 text-sm text-zinc-400 underline-offset-2 hover:underline">
        회원 탈퇴
      </button>
      {open && (
        <Modal open onClose={() => setOpen(false)} title="회원 탈퇴">
          <form onSubmit={submit} className="flex flex-col gap-6">
            <div className="flex flex-col gap-2 rounded-2xl bg-zinc-50 p-4 text-sm text-zinc-700">
              <p className="font-semibold text-zinc-900">탈퇴하면 지워지는 것</p>
              <ul className="ml-4 list-disc">
                <li>로그인 계정 (이메일, 비밀번호, 가입할 때 적은 정보)</li>
                <li>알림함과 이 계정으로 켠 알림</li>
              </ul>
              {hasAcademy && (
                <>
                  <p className="mt-2 font-semibold text-zinc-900">남는 것</p>
                  <p>
                    아카데미의 회원 카드, 수강권, 레슨 예약과 기록은 아카데미가 관리하는 기록이라 그대로 남습니다.
                    예약을 취소하거나 기록을 지우려면 아카데미에 요청해 주세요.
                  </p>
                </>
              )}
            </div>
            <div className="flex flex-col gap-2">
              <FloatingInput label="비밀번호 확인" type="password" autoComplete="current-password" required
                value={password} onChange={(e) => { setPassword(e.target.value); setError(null); }} invalid={!!error} shake={shake} />
              <ErrorText error={error} />
            </div>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="secondary" onClick={() => setOpen(false)}>닫기</Button>
              <Button type="submit" variant="danger" disabled={busy || !password}>{busy ? "처리 중…" : "탈퇴하기"}</Button>
            </div>
          </form>
        </Modal>
      )}
    </>
  );
}
