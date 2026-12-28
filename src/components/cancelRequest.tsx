"use client";
/**
 * 회원 취소 신청을 업체가 처리하는 버튼 묶음. 레슨 상세와 대시보드 "취소 신청" 카드가 같이 쓴다.
 * - 회원이 바꿀 시각을 골랐으면: [거절] [취소만] [변경 승인]
 * - 안 골랐으면:                 [거절] [취소 승인]
 */
import { Button } from "@/components/ui";
import { kstDate, kstTime, WEEKDAYS, weekday } from "@/lib/client";

export type CancelDecision = "APPROVE" | "MOVE" | "REJECT";

/** "1월 12일 (화) 19:00" */
export function slotLabel(iso: string) {
  const d = kstDate(iso);
  return `${Number(d.slice(5, 7))}월 ${Number(d.slice(8, 10))}일 (${WEEKDAYS[weekday(d)]}) ${kstTime(iso)}`;
}

export function DesiredSlot({ iso }: { iso: string | null | undefined }) {
  if (!iso) return <p className="text-sm text-zinc-500">바꿀 날짜는 고르지 않았어요. 취소 후 회원과 다시 날짜를 잡아 주세요.</p>;
  return (
    <p className="text-[15px]">
      <span className="text-zinc-500">희망 변경 </span><b>{slotLabel(iso)}</b>
    </p>
  );
}

export function CancelDecisionButtons({ memberName, desiredStartAt, busy, onDecide }: {
  memberName: string; desiredStartAt: string | null | undefined; busy: boolean; onDecide: (d: CancelDecision) => void;
}) {
  const cancelOnly = () =>
    confirm(`${memberName} 회원의 예약을 취소할까요? 횟수는 되돌아가고, 날짜는 회원과 다시 잡아야 합니다.`) && onDecide("APPROVE");
  return (
    <div className="flex flex-wrap justify-end gap-2">
      <Button variant="ghost" size="sm" disabled={busy} onClick={() => onDecide("REJECT")}>거절</Button>
      {desiredStartAt ? (
        <>
          <Button variant="secondary" size="sm" disabled={busy} onClick={cancelOnly}>취소만</Button>
          <Button size="sm" disabled={busy}
            onClick={() => confirm(`${memberName} 회원의 레슨을 ${slotLabel(desiredStartAt)}로 옮길까요?`) && onDecide("MOVE")}>
            변경 승인
          </Button>
        </>
      ) : (
        <Button variant="danger" size="sm" disabled={busy} onClick={cancelOnly}>취소 승인</Button>
      )}
    </div>
  );
}

export const DECISION_DONE: Record<CancelDecision, string> = {
  MOVE: "회원이 고른 시각으로 옮겼습니다",
  APPROVE: "예약을 취소했습니다. 회원과 다시 날짜를 잡아 주세요",
  REJECT: "취소 신청을 거절했습니다",
};
