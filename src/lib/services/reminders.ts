/**
 * 예약 알림 (15분마다 스케줄이 부른다, app/api/cron/reminders).
 *
 * - 전날 저녁: KST 20시 이후, 내일 레슨이 있는 회원에게 한 번
 * - 시작 전: 시작까지 남은 시간이 회원이 정한 분(기본 60분) 이하가 되면 한 번
 * - 오늘 요약: 업체 계정에 KST 7시 이후 하루 한 번 (오늘 레슨 수)
 *
 * 스케줄은 늦게 돌거나 두 번 돌 수 있으므로, 보내기 전에 "보냈음" 표시를 조건부로 먼저 남기고
 * 표시에 성공한 경우에만 보낸다. 그래서 같은 알림이 두 번 가지 않는다.
 * 알림 설정에서 해당 항목(또는 전체)을 끈 계정에는 알림함에도 남기지 않는다.
 */
import type { Types } from "mongoose";
import { Lesson, Member, User } from "../models";
import { addDays, kstDate, kstTime, kstToUtc } from "../time";
import { slotText } from "./lessons";
import { notifyUsers } from "./notify";

type Settings = { enabled?: boolean; dayBeforeEvening?: boolean; beforeStart?: boolean; beforeStartMinutes?: number; dailySummary?: boolean };
const on = (s: Settings, key: keyof Settings) => s.enabled !== false && s[key] !== false;

const DAY_BEFORE_HOUR = 20;
const SUMMARY_HOUR = 7;

/** 표시를 남기는 데 성공했을 때만 true (다른 실행이 먼저 보냈으면 false) */
async function claim(lessonId: Types.ObjectId, pid: Types.ObjectId, field: "remindedDayBeforeAt" | "remindedBeforeStartAt", now: Date) {
  const res = await Lesson.updateOne(
    { _id: lessonId, participants: { $elemMatch: { _id: pid, status: "RESERVED", [field]: null } } },
    { $set: { [`participants.$.${field}`]: now } },
  );
  return res.modifiedCount === 1;
}

export async function sendDueReminders(now = new Date()) {
  const today = kstDate(now);
  const tomorrow = addDays(today, 1);
  const hour = Number(kstTime(now).slice(0, 2));
  // 시작 전 알림은 최대 24시간 전까지 고를 수 있으므로, 내일 끝까지의 레슨을 본다.
  const lessons = await Lesson.find({
    status: "ACTIVE",
    startAt: { $gt: now, $lt: kstToUtc(addDays(tomorrow, 1)) },
    "participants.status": "RESERVED",
  }).populate("coachId", "name").lean();

  const memberIds = [...new Set(lessons.flatMap((l) => l.participants.filter((p) => p.status === "RESERVED").map((p) => p.memberId.toString())))];
  const members = await Member.find({ _id: { $in: memberIds }, userId: { $ne: null } }, { userId: 1 }).lean();
  const userOf = new Map(members.map((m) => [m._id.toString(), m.userId!]));
  const users = await User.find({ _id: { $in: [...userOf.values()] } }, { notificationSettings: 1 }).lean();
  const settingsOf = new Map(users.map((u) => [u._id.toString(), (u.notificationSettings ?? {}) as Settings]));

  let dayBefore = 0;
  let beforeStart = 0;
  for (const l of lessons) {
    const coach = (l.coachId as unknown as { name?: string } | null)?.name;
    for (const p of l.participants) {
      if (p.status !== "RESERVED") continue;
      const userId = userOf.get(p.memberId.toString());
      if (!userId) continue;
      const s = settingsOf.get(userId.toString()) ?? {};

      const minutes = s.beforeStartMinutes ?? 60;
      if (on(s, "beforeStart") && !p.remindedBeforeStartAt && l.startAt.getTime() - now.getTime() <= minutes * 60_000) {
        if (await claim(l._id, p._id, "remindedBeforeStartAt", now)) {
          await notifyUsers([userId], {
            kind: "beforeStart", title: `곧 레슨이에요 · ${kstTime(l.startAt)}`, body: `${slotText(l.startAt)}${coach ? ` · ${coach} 선생님` : ""}`, url: "/calendar",
          });
          beforeStart++;
        }
        continue; // 곧 시작하는 레슨에는 전날 알림을 따로 보내지 않는다.
      }
      if (on(s, "dayBeforeEvening") && hour >= DAY_BEFORE_HOUR && kstDate(l.startAt) === tomorrow && !p.remindedDayBeforeAt) {
        if (await claim(l._id, p._id, "remindedDayBeforeAt", now)) {
          await notifyUsers([userId], {
            kind: "dayBeforeEvening", title: "내일 레슨이 있어요", body: `${slotText(l.startAt)}${coach ? ` · ${coach} 선생님` : ""}`, url: "/calendar",
          });
          dayBefore++;
        }
      }
    }
  }

  let summaries = 0;
  if (hour >= SUMMARY_HOUR) {
    const owners = await User.find({ role: "ACADEMY", academyId: { $ne: null }, lastDailySummaryOn: { $ne: today } }, { academyId: 1, notificationSettings: 1 }).lean();
    for (const u of owners) {
      if (!on((u.notificationSettings ?? {}) as Settings, "dailySummary")) continue;
      // 하루 한 번: 먼저 표시를 남기고 성공했을 때만 보낸다.
      const res = await User.updateOne({ _id: u._id, lastDailySummaryOn: { $ne: today } }, { $set: { lastDailySummaryOn: today } });
      if (res.modifiedCount !== 1) continue;
      const count = await Lesson.countDocuments({
        academyId: u.academyId, status: "ACTIVE", startAt: { $gte: kstToUtc(today), $lt: kstToUtc(tomorrow) },
      });
      if (count === 0) continue;
      await notifyUsers([u._id], { kind: "dailySummary", title: `오늘 레슨 ${count}건`, body: "대시보드에서 오늘 일정을 확인하세요", url: "/dashboard" });
      summaries++;
    }
  }
  return { dayBefore, beforeStart, summaries };
}
