/**
 * 업체 공지: 회원들에게 앱 알림(푸시 + 알림함)으로 한 번에 알린다.
 * 받는 사람: 전체 회원(ALL) 또는 그날 예약된 레슨이 있는 회원(DATE).
 * 앱 계정이 없는 회원(업체가 직접 등록만 한 회원)은 받을 수 없으므로 수를 따로 알려 준다.
 * 실수로 여러 번 보내지 않게 하루(24시간) 20건까지만 보낸다.
 */
import type { Types } from "mongoose";
import { z } from "zod";
import type { AuthContext } from "../auth";
import { AppError } from "../errors";
import { Announcement, Lesson, Member } from "../models";
import { addDays, isValidDate, kstToUtc } from "../time";
import { notifyUsers } from "./notify";

const DAILY_LIMIT = 20;

const targetSchema = z.discriminatedUnion("target", [
  z.object({ target: z.literal("ALL") }),
  z.object({ target: z.literal("DATE"), date: z.string().refine(isValidDate, "날짜를 골라 주세요.") }),
]);
export type AnnouncementTarget = z.infer<typeof targetSchema>;
export const recipientsQuerySchema = targetSchema;

export const announcementSchema = z.intersection(
  targetSchema,
  z.object({
    title: z.string().trim().min(1, "제목을 적어 주세요.").max(60, "제목은 60자 이내로 적어 주세요."),
    body: z.string().trim().max(500, "내용은 500자 이내로 적어 주세요.").default(""),
  }),
);

/** 받을 회원: 앱 계정이 있는 계정 id 목록과, 계정이 없어 못 받는 회원 수 */
async function recipients(ctx: AuthContext, t: AnnouncementTarget) {
  let memberFilter: Record<string, unknown> = { academyId: ctx.academyId, status: "ACTIVE" };
  if (t.target === "DATE") {
    const lessons = await Lesson.find({
      academyId: ctx.academyId, status: "ACTIVE",
      startAt: { $gte: kstToUtc(t.date), $lt: kstToUtc(addDays(t.date, 1)) },
    }, { participants: 1 }).lean();
    const ids = [...new Set(lessons.flatMap((l) => l.participants.filter((p) => p.status !== "CANCELED").map((p) => p.memberId.toString())))];
    memberFilter = { ...memberFilter, _id: { $in: ids } };
  }
  const members = await Member.find(memberFilter, { userId: 1 }).lean();
  const userIds = members.flatMap((m) => (m.userId ? [m.userId as Types.ObjectId] : []));
  return { userIds, withoutApp: members.length - userIds.length };
}

export async function countRecipients(ctx: AuthContext, t: AnnouncementTarget) {
  const r = await recipients(ctx, t);
  return { count: r.userIds.length, withoutApp: r.withoutApp };
}

export async function sendAnnouncement(ctx: AuthContext, input: z.infer<typeof announcementSchema>, now = new Date()) {
  const recent = await Announcement.countDocuments({ academyId: ctx.academyId, createdAt: { $gte: new Date(now.getTime() - 86_400_000) } });
  if (recent >= DAILY_LIMIT) throw new AppError("TOO_MANY_REQUESTS", `공지는 하루 ${DAILY_LIMIT}건까지 보낼 수 있습니다.`);
  const { userIds, withoutApp } = await recipients(ctx, input);
  if (userIds.length === 0) {
    throw new AppError("VALIDATION_ERROR", withoutApp > 0
      ? "받을 수 있는 회원이 없습니다. 앱에 가입해 연결 코드를 넣은 회원만 공지를 받을 수 있어요."
      : "받을 회원이 없습니다.");
  }
  await notifyUsers(userIds, { kind: "announcement", title: `공지 · ${input.title}`, body: input.body, url: "/notifications" });
  const doc = await Announcement.create({
    academyId: ctx.academyId, title: input.title, body: input.body, target: input.target,
    date: input.target === "DATE" ? input.date : null, recipientCount: userIds.length, createdBy: ctx.userId,
  });
  return { _id: doc._id, recipientCount: userIds.length, withoutApp };
}

export async function listAnnouncements(ctx: AuthContext) {
  return Announcement.find({ academyId: ctx.academyId }).sort({ createdAt: -1 }).limit(10).lean();
}
