/** 선생님(§4.2)과 수강 상품(§4.4) */
import { z } from "zod";
import type { Types } from "mongoose";
import type { AuthContext } from "../auth";
import { AppError } from "../errors";
import { Coach, MemberProduct, Product } from "../models";
import { lessonLengthSchema } from "./lessonLength";

export const coachCreateSchema = z.object({
  name: z.string().trim().min(1, "이름을 입력하세요.").max(50),
});
export const coachUpdateSchema = z.object({
  name: z.string().trim().min(1).max(50).optional(),
  status: z.enum(["ACTIVE", "INACTIVE"]).optional(),
});

export async function listCoaches(ctx: AuthContext) {
  return Coach.find({ academyId: ctx.academyId }).sort({ status: 1, name: 1 }).lean();
}

export async function createCoach(ctx: AuthContext, input: z.infer<typeof coachCreateSchema>) {
  return (await Coach.create({ academyId: ctx.academyId, name: input.name })).toObject();
}

export async function updateCoach(
  ctx: AuthContext,
  id: Types.ObjectId,
  input: z.infer<typeof coachUpdateSchema>,
) {
  const coach = await Coach.findOneAndUpdate(
    { _id: id, academyId: ctx.academyId },
    { $set: input },
    { returnDocument: "after" },
  ).lean();
  if (!coach) throw new AppError("NOT_FOUND");
  return coach;
}

export async function requireActiveCoach(academyId: Types.ObjectId, coachId: Types.ObjectId) {
  const coach = await Coach.findOne({ _id: coachId, academyId, status: "ACTIVE" }).lean();
  if (!coach) throw new AppError("VALIDATION_ERROR", "활성 상태의 선생님을 선택하세요.");
  return coach;
}

const productBase = z.object({
  name: z.string().trim().min(1, "상품명을 입력하세요.").max(100),
  type: z.enum(["COUPON", "FIXED_SCHEDULE"]),
  totalCount: z.number().int().min(1, "총 횟수는 1 이상이어야 합니다."),
  lessonMinutes: lessonLengthSchema.optional(),
  price: z.number().int().min(0),
  periodDays: z.number().int().min(1).nullable().optional(),
  validDays: z.number().int().min(1).nullable().optional(),
  /** 정기형 수업 요일(0=일). 저장할 때 겹친 것을 빼고 정렬한다 (normalizeWeekdays). */
  weekdays: z.array(z.number().int().min(0).max(6)).max(7).optional(),
});

const normalizeWeekdays = (w: number[] | undefined) => (w ? [...new Set(w)].sort((a, b) => a - b) : w);

export const productCreateSchema = productBase.superRefine((p, ctx) => {
  if (p.type === "FIXED_SCHEDULE" && !p.periodDays) {
    ctx.addIssue({ code: "custom", path: ["periodDays"], message: "정기형은 기간(일)이 필요합니다." });
  }
});

export const productUpdateSchema = productBase
  .omit({ type: true })
  .partial()
  .extend({ status: z.enum(["ACTIVE", "INACTIVE"]).optional() });

export async function listProducts(ctx: AuthContext) {
  return Product.find({ academyId: ctx.academyId }).sort({ status: 1, createdAt: -1 }).lean();
}

export async function createProduct(ctx: AuthContext, input: z.infer<typeof productCreateSchema>) {
  const doc = await Product.create({
    academyId: ctx.academyId,
    ...input,
    periodDays: input.type === "FIXED_SCHEDULE" ? input.periodDays : null,
    validDays: input.type === "COUPON" ? (input.validDays ?? null) : null,
    weekdays: input.type === "FIXED_SCHEDULE" ? (normalizeWeekdays(input.weekdays) ?? []) : [],
  });
  return doc.toObject();
}

/** 상품을 바꿔도 이미 결제된 수강권은 스냅샷이므로 영향이 없다 (§4.4). */
export async function updateProduct(
  ctx: AuthContext,
  id: Types.ObjectId,
  input: z.infer<typeof productUpdateSchema>,
) {
  const current = await Product.findOne({ _id: id, academyId: ctx.academyId });
  if (!current) throw new AppError("NOT_FOUND");
  if (current.type === "FIXED_SCHEDULE" && input.periodDays === null) {
    throw new AppError("VALIDATION_ERROR", "정기형은 기간(일)이 필요합니다.");
  }
  const patch = { ...input };
  if (current.type === "FIXED_SCHEDULE") delete patch.validDays;
  else { delete patch.periodDays; delete patch.weekdays; }
  if (patch.weekdays) patch.weekdays = normalizeWeekdays(patch.weekdays);
  current.set(patch);
  await current.save();
  return current.toObject();
}

/**
 * 상품 삭제. 이미 결제된 수강권은 상품 정보를 따로 복사해 두므로(§4.4) 그대로 남고 계속 쓸 수 있다.
 * 삭제한 상품은 목록에서 사라지고 새로 결제할 수 없다. 되돌릴 수 없으니 잠깐 숨기려면 비활성화를 쓴다.
 */
export async function deleteProduct(ctx: AuthContext, id: Types.ObjectId) {
  const res = await Product.deleteOne({ _id: id, academyId: ctx.academyId });
  if (res.deletedCount !== 1) throw new AppError("NOT_FOUND");
  const tickets = await MemberProduct.countDocuments({ academyId: ctx.academyId, productId: id, status: "ACTIVE" });
  return { deleted: true, activeTickets: tickets };
}
