/** 종일 일정: 하루 또는 여러 날에 걸친 일정. 업체가 만들고 고치며, 같은 업체의 회원은 볼 수만 있다. */
import type { Types } from "mongoose";
import { z } from "zod";
import type { AuthContext } from "../auth";
import { AppError } from "../errors";
import { CalendarEvent } from "../models";
import { isValidDate } from "../time";

const dateStr = z.string().refine(isValidDate, "날짜 형식이 올바르지 않습니다 (YYYY-MM-DD).");
/** 한 일정이 너무 길면 달력이 띠로 가득 차므로 1년으로 제한한다. */
const MAX_DAYS = 366;

function daysBetween(a: string, b: string) {
  return (Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86_400_000;
}

function checkRange(v: { startDate: string; endDate: string }, ctx: z.RefinementCtx) {
  const n = daysBetween(v.startDate, v.endDate);
  if (n < 0) ctx.addIssue({ code: "custom", path: ["endDate"], message: "끝나는 날은 시작일과 같거나 뒤여야 합니다." });
  else if (n >= MAX_DAYS) ctx.addIssue({ code: "custom", path: ["endDate"], message: "일정은 최대 1년까지 만들 수 있습니다." });
}

const fields = {
  title: z.string().trim().min(1, "제목을 입력하세요.").max(100),
  startDate: dateStr,
  endDate: dateStr,
  memo: z.string().max(1000),
};

export const eventCreateSchema = z
  .object({ ...fields, memo: fields.memo.optional().default("") })
  .superRefine(checkRange);

/** 날짜를 바꿀 때는 시작일과 끝나는 날을 함께 보낸다. 한쪽만 바꾸면 기존 값과 비교할 수 없기 때문이다. */
export const eventUpdateSchema = z
  .object(fields)
  .partial()
  .superRefine((v, ctx) => {
    if ((v.startDate === undefined) !== (v.endDate === undefined)) {
      ctx.addIssue({ code: "custom", path: ["endDate"], message: "시작일과 끝나는 날을 함께 보내세요." });
    } else if (v.startDate && v.endDate) checkRange({ startDate: v.startDate, endDate: v.endDate }, ctx);
  });

export const eventRangeSchema = z.object({ from: dateStr, to: dateStr });

/** [from, to] 기간과 하루라도 겹치는 일정. 날짜 문자열은 사전순이 곧 날짜순이다. */
export async function listEvents(ctx: AuthContext, range: z.infer<typeof eventRangeSchema>) {
  return CalendarEvent.find({
    academyId: ctx.academyId,
    startDate: { $lte: range.to },
    endDate: { $gte: range.from },
  })
    .sort({ startDate: 1, endDate: -1, createdAt: 1 })
    .lean();
}

export async function createEvent(ctx: AuthContext, input: z.infer<typeof eventCreateSchema>) {
  const doc = await CalendarEvent.create({ academyId: ctx.academyId, createdBy: ctx.userId, ...input });
  return doc.toObject();
}

export async function updateEvent(
  ctx: AuthContext,
  id: Types.ObjectId,
  input: z.infer<typeof eventUpdateSchema>,
) {
  const doc = await CalendarEvent.findOneAndUpdate(
    { _id: id, academyId: ctx.academyId },
    { $set: input },
    { returnDocument: "after", runValidators: true },
  ).lean();
  if (!doc) throw new AppError("NOT_FOUND");
  return doc;
}

export async function deleteEvent(ctx: AuthContext, id: Types.ObjectId) {
  const res = await CalendarEvent.deleteOne({ _id: id, academyId: ctx.academyId });
  if (res.deletedCount === 0) throw new AppError("NOT_FOUND");
}
