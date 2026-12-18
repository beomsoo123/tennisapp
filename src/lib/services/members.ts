/** 회원 관리 (§4.3), 가입 코드 (FR-A9), 신분확인 사진 (BR-14, BR-16) */
import { ticketMinutes } from "./lessonLength";
import crypto from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { z } from "zod";
import type { Types } from "mongoose";
import type { AuthContext } from "../auth";
import { config } from "../config";
import { AppError } from "../errors";
import { CountAdjustment, Lesson, Member, MemberProduct, SignupCode } from "../models";
import { isValidDate, todayKst } from "../time";
import { cancelReservationsForMember } from "./lessons";
import { availableCount, isPausedOn, refreshExpired, remainingCount } from "./memberProducts";

const phone = z.string().trim().max(30);

const memberFields = z.object({
  name: z.string().trim().min(1, "이름을 입력하세요.").max(50),
  birthDate: z
    .string()
    .refine(isValidDate, "생년월일 형식이 올바르지 않습니다.")
    .nullable()
    .optional(),
  phone: phone.optional().default(""),
  isMinor: z.boolean().optional().default(false),
  guardianPhone: phone.nullable().optional(),
  skillLevel: z.string().trim().max(50).optional().default(""),
  goal: z.string().trim().max(200).optional().default(""),
  memo: z.string().max(2000).optional().default(""),
  /** 업체가 직접 등록할 때 받은 동의 (FR-A10, §9 개인정보) */
  consent: z.boolean().optional(),
});

/** BR-15: 미성년자는 보호자 연락처가 필수다. */
function guardianRule(m: { isMinor?: boolean; guardianPhone?: string | null }, ctx: z.RefinementCtx) {
  if (m.isMinor && !m.guardianPhone?.trim()) {
    ctx.addIssue({ code: "custom", path: ["guardianPhone"], message: "미성년자는 보호자 연락처가 필요합니다." });
  }
}

export const memberCreateSchema = memberFields.superRefine(guardianRule);
export const memberUpdateSchema = memberFields.partial();

export const memberListSchema = z.object({
  q: z.string().trim().max(50).optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

const escapeRegex = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

export async function listMembers(ctx: AuthContext, query: z.infer<typeof memberListSchema>) {
  await refreshExpired(ctx.academyId);
  const filter: Record<string, unknown> = { academyId: ctx.academyId, status: "ACTIVE" };
  if (query.q) {
    const re = new RegExp(escapeRegex(query.q), "i");
    filter.$or = [{ name: re }, { phone: re }];
  }
  const [items, total, totalMembers] = await Promise.all([
    Member.find(filter)
      .sort({ name: 1 })
      .skip((query.page - 1) * query.limit)
      .limit(query.limit)
      .lean(),
    Member.countDocuments(filter),
    // §4.3: 총 회원 수는 저장하지 않고 삭제되지 않은 회원 수로 계산한다.
    Member.countDocuments({ academyId: ctx.academyId, status: "ACTIVE" }),
  ]);
  const products = await MemberProduct.find({
    academyId: ctx.academyId,
    memberId: { $in: items.map((m) => m._id) },
    status: "ACTIVE",
  }).lean();
  const today = todayKst();
  return {
    total,
    totalMembers,
    page: query.page,
    limit: query.limit,
    items: items.map((m) => {
      const mine = products.filter((p) => p.memberId.equals(m._id));
      return {
        _id: m._id,
        name: m.name,
        phone: m.phone,
        isMinor: m.isMinor,
        hasAccount: Boolean(m.userId),
        remaining: mine.reduce((sum, p) => sum + remainingCount(p), 0),
        available: mine.reduce((sum, p) => sum + availableCount(p), 0),
        paused: mine.some((p) => isPausedOn(p, today)),
      };
    }),
  };
}

export async function createMember(ctx: AuthContext, input: z.infer<typeof memberCreateSchema>) {
  const { consent, ...fields } = input;
  const doc = await Member.create({
    academyId: ctx.academyId,
    ...fields,
    guardianPhone: fields.isMinor ? fields.guardianPhone : null,
    consentAt: consent ? new Date() : null,
  });
  return doc.toObject();
}

async function findActive(ctx: AuthContext, id: Types.ObjectId) {
  const member = await Member.findOne({ _id: id, academyId: ctx.academyId, status: "ACTIVE" });
  if (!member) throw new AppError("NOT_FOUND");
  return member;
}

export async function updateMember(
  ctx: AuthContext,
  id: Types.ObjectId,
  input: z.infer<typeof memberUpdateSchema>,
) {
  const member = await findActive(ctx, id);
  const { consent, ...fields } = input;
  member.set(fields);
  if (consent && !member.consentAt) member.consentAt = new Date();
  if (!member.isMinor) member.guardianPhone = null;
  if (member.isMinor && !member.guardianPhone?.trim()) {
    throw new AppError("VALIDATION_ERROR", "미성년자는 보호자 연락처가 필요합니다.");
  }
  await member.save();
  return member.toObject();
}

export async function getMemberDetail(ctx: AuthContext, id: Types.ObjectId) {
  await refreshExpired(ctx.academyId);
  const member = await findActive(ctx, id);
  const [products, lessons, adjustments, signupCode] = await Promise.all([
    MemberProduct.find({ academyId: ctx.academyId, memberId: id }).sort({ paidAt: -1 }).lean(),
    Lesson.find({ academyId: ctx.academyId, "participants.memberId": id })
      .sort({ startAt: -1 })
      .limit(100)
      .populate("coachId", "name")
      .lean(),
    CountAdjustment.find({ academyId: ctx.academyId, memberId: id }).sort({ createdAt: -1 }).lean(),
    SignupCode.findOne({ memberId: id }).lean(),
  ]);
  const today = todayKst();
  const { idPhotoPath, ...rest } = member.toObject();
  return {
    member: { ...rest, hasPhoto: Boolean(idPhotoPath), hasAccount: Boolean(member.userId) },
    products: products.map((p) => ({
      ...p,
      lessonMinutes: ticketMinutes(p),
      remaining: remainingCount(p),
      available: availableCount(p),
      pausedNow: isPausedOn(p, today),
    })),
    lessons: lessons.map((l) => {
      const me = l.participants.find((p) => p.memberId.equals(id))!;
      return {
        _id: l._id,
        startAt: l.startAt,
        endAt: l.endAt,
        coachName: (l.coachId as unknown as { name?: string } | null)?.name ?? "",
        lessonStatus: l.status,
        participantId: me._id,
        status: me.status,
        memberProductId: me.memberProductId,
        groupSize: l.participants.filter((p) => p.status !== "CANCELED").length,
      };
    }),
    adjustments,
    signupCode: signupCode
      ? { code: signupCode.code, usedAt: signupCode.usedAt, expiresAt: signupCode.expiresAt }
      : null,
  };
}

/**
 * BR-14: 목록에서 숨기고 기록은 남긴다. 신분확인 사진은 실제로 지운다.
 * 예정된 예약은 남겨 두면 코트와 잔여 계산이 꼬이므로 함께 취소한다.
 */
export async function deleteMember(ctx: AuthContext, id: Types.ObjectId) {
  const member = await findActive(ctx, id);
  await cancelReservationsForMember(ctx.academyId, id);
  if (member.idPhotoPath) await removeFile(member.idPhotoPath);
  member.set({ status: "DELETED", deletedAt: new Date(), idPhotoPath: null });
  await member.save();
  await SignupCode.deleteOne({ memberId: id, usedAt: null });
}

const CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
function randomCode(len = 8): string {
  const bytes = crypto.randomBytes(len);
  return Array.from(bytes, (b) => CODE_ALPHABET[b % CODE_ALPHABET.length]).join("");
}

/** FR-A9, §12-Q7 기본안: 30일 유효, 재발급하면 이전 코드는 무효가 된다. */
export async function issueSignupCode(ctx: AuthContext, id: Types.ObjectId) {
  const member = await findActive(ctx, id);
  if (member.userId) throw new AppError("ALREADY_LINKED");
  const expiresAt = new Date(Date.now() + config.signupCodeDays * 24 * 60 * 60_000);
  for (let attempt = 0; attempt < 5; attempt++) {
    try {
      const doc = await SignupCode.findOneAndUpdate(
        { memberId: id },
        { $set: { academyId: ctx.academyId, code: randomCode(), usedAt: null, expiresAt } },
        { upsert: true, returnDocument: "after" },
      ).lean();
      return { code: doc!.code, expiresAt: doc!.expiresAt };
    } catch (err) {
      if ((err as { code?: number }).code !== 11000) throw err;
    }
  }
  throw new Error("가입 코드 생성 실패");
}

// ---- 신분확인 사진: public/ 밖 비공개 디렉터리에 저장하고 업체 계정만 API로 읽는다 ----

const PHOTO_TYPES: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/heic": "heic",
};
const MAX_PHOTO_BYTES = 5 * 1024 * 1024;

function resolveStored(rel: string): string {
  const abs = path.resolve(config.storageDir, rel);
  if (!abs.startsWith(config.storageDir + path.sep)) throw new AppError("NOT_FOUND");
  return abs;
}

async function removeFile(rel: string) {
  await fs.rm(resolveStored(rel), { force: true });
}

export async function savePhoto(ctx: AuthContext, id: Types.ObjectId, file: File) {
  const member = await findActive(ctx, id);
  const ext = PHOTO_TYPES[file.type];
  if (!ext) throw new AppError("VALIDATION_ERROR", "JPG, PNG, WEBP, HEIC 이미지만 올릴 수 있습니다.");
  if (file.size > MAX_PHOTO_BYTES) throw new AppError("VALIDATION_ERROR", "사진은 5MB 이하여야 합니다.");
  const rel = path.join(
    "id-photos",
    ctx.academyId.toString(),
    `${id.toString()}-${crypto.randomBytes(8).toString("hex")}.${ext}`,
  );
  const abs = resolveStored(rel);
  await fs.mkdir(path.dirname(abs), { recursive: true });
  await fs.writeFile(abs, Buffer.from(await file.arrayBuffer()), { mode: 0o600 });
  const previous = member.idPhotoPath;
  member.idPhotoPath = rel;
  await member.save();
  if (previous) await removeFile(previous);
}

export async function readPhoto(ctx: AuthContext, id: Types.ObjectId) {
  const member = await findActive(ctx, id);
  if (!member.idPhotoPath) throw new AppError("NOT_FOUND");
  const ext = path.extname(member.idPhotoPath).slice(1);
  const type = Object.entries(PHOTO_TYPES).find(([, e]) => e === ext)?.[0] ?? "application/octet-stream";
  return { data: await fs.readFile(resolveStored(member.idPhotoPath)), type };
}

export async function deletePhoto(ctx: AuthContext, id: Types.ObjectId) {
  const member = await findActive(ctx, id);
  if (member.idPhotoPath) await removeFile(member.idPhotoPath);
  member.idPhotoPath = null;
  await member.save();
}
