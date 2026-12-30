/** 대시보드 (§4.12), 알림 설정 (§4.11) */
import { z } from "zod";
import type { AuthContext } from "../auth";
import { config } from "../config";
import { Lesson, Member, MemberProduct, User } from "../models";
import { kstMonthRange, todayKst } from "../time";
import { isPausedOn, refreshExpired, remainingCount } from "./memberProducts";
import { type CalendarLesson, listCancelRequests, listLessons, listUnprocessed } from "./lessons";

export async function dashboardSummary(ctx: AuthContext, now = new Date()) {
  await refreshExpired(ctx.academyId);
  const today = todayKst(now);
  const { from: monthFrom, to: monthTo } = kstMonthRange(today);

  const [activeMembers, products, todayLessons, monthCompleted, cancelRequests, unprocessed] = await Promise.all([
    Member.find({ academyId: ctx.academyId, status: "ACTIVE" }, { name: 1, phone: 1 }).lean(),
    MemberProduct.find({ academyId: ctx.academyId, status: "ACTIVE" }).lean(),
    listLessons(ctx, { from: today, to: today }),
    Lesson.countDocuments({
      academyId: ctx.academyId,
      startAt: { $gte: monthFrom, $lt: monthTo },
      "participants.status": "COMPLETED",
    }),
    listCancelRequests(ctx),
    listUnprocessed(ctx, now),
  ]);

  const activeIds = new Set(activeMembers.map((m) => m._id.toString()));
  const byMember = new Map<string, { remaining: number; paused: boolean }>();
  for (const p of products) {
    const key = p.memberId.toString();
    if (!activeIds.has(key)) continue;
    const cur = byMember.get(key) ?? { remaining: 0, paused: false };
    cur.remaining += remainingCount(p);
    cur.paused ||= isPausedOn(p, today);
    byMember.set(key, cur);
  }

  const lowRemaining = activeMembers
    .filter((m) => {
      const s = byMember.get(m._id.toString());
      return s !== undefined && s.remaining <= config.lowRemainingThreshold;
    })
    .map((m) => ({ _id: m._id, name: m.name, phone: m.phone, remaining: byMember.get(m._id.toString())!.remaining }))
    .sort((a, b) => a.remaining - b.remaining);

  // 업체 계정 호출이므로 listLessons는 상세 형태를 돌려준다.
  const lessons = todayLessons as CalendarLesson[];
  return {
    activeMembers: activeMembers.length,
    pausedMembers: [...byMember.values()].filter((s) => s.paused).length,
    todayLessonCount: lessons.length,
    todayParticipantCount: lessons.reduce(
      (n, l) => n + l.participants.filter((p) => p.status !== "CANCELED").length,
      0,
    ),
    monthCompletedLessons: monthCompleted,
    lowRemaining,
    todayLessons: lessons,
    cancelRequests,
    unprocessed,
  };
}

export const notificationSettingsSchema = z
  .object({
    enabled: z.boolean(),
    dayBeforeEvening: z.boolean(),
    beforeStart: z.boolean(),
    beforeStartMinutes: z.number().int().min(5).max(24 * 60),
    changes: z.boolean(),
    dailySummary: z.boolean(),
    lowRemaining: z.boolean(),
  })
  .partial();

export async function getNotificationSettings(ctx: AuthContext) {
  const user = await User.findById(ctx.userId, { notificationSettings: 1 }).lean();
  return user?.notificationSettings ?? {};
}

export async function updateNotificationSettings(
  ctx: AuthContext,
  input: z.infer<typeof notificationSettingsSchema>,
) {
  const set = Object.fromEntries(Object.entries(input).map(([k, v]) => [`notificationSettings.${k}`, v]));
  await User.updateOne({ _id: ctx.userId }, { $set: set });
  return getNotificationSettings(ctx);
}
