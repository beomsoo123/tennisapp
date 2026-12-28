import mongoose, { Types } from "mongoose";
import { afterAll, beforeAll, beforeEach } from "vitest";
import type { AuthContext } from "@/lib/auth";
import { connectDb, disconnectDb } from "@/lib/db";
import { allModels } from "@/lib/models";
import { createCoach, createProduct } from "@/lib/services/catalog";
import { createMember } from "@/lib/services/members";
import { enroll } from "@/lib/services/enrollments";
import { signupAcademy } from "@/lib/services/auth";
import { authenticateToken } from "@/lib/auth";

/** 테스트마다 비운 전용 DB. TEST_MONGODB_URI로 서버를 바꿀 수 있다. */
export function setupTestDb() {
  const base = process.env.TEST_MONGODB_URI ?? "mongodb://127.0.0.1:27017";
  const name = `tennisapp_test_${process.pid}_${Math.random().toString(36).slice(2, 8)}`;
  beforeAll(async () => {
    await connectDb(`${base}/${name}`);
  });
  beforeEach(async () => {
    await Promise.all(allModels.map((m) => m.deleteMany({})));
  });
  afterAll(async () => {
    await mongoose.connection.dropDatabase();
    await disconnectDb();
  });
}

let seq = 0;
export async function newAcademy() {
  seq += 1;
  const res = await signupAcademy({
    academyName: `테스트 아카데미 ${seq}`,
    email: `owner${seq}_${Date.now()}@test.com`,
    password: "password123",
  });
  // 업체 계정 토큰은 항상 아카데미가 있으므로 서비스용 문맥으로 바로 쓴다.
  const ctx: AuthContext = await authenticateToken(res.token);
  return ctx;
}

export async function seed(ctx: AuthContext) {
  const coach = await createCoach(ctx, { name: "김코치" });
  const coupon = await createProduct(ctx, { name: "10회권", type: "COUPON", totalCount: 10, price: 300000 });
  const member = await createMember(ctx, {
    name: "홍길동", phone: "010-0000-0000", isMinor: false, skillLevel: "", goal: "", memo: "",
  });
  return { coach, coupon, member };
}

export async function couponFor(
  ctx: AuthContext,
  memberId: Types.ObjectId,
  totalCount = 10,
  paidAt = "2026-10-01",
) {
  const product = await createProduct(ctx, { name: `${totalCount}회권`, type: "COUPON", totalCount, price: 0 });
  const res = await enroll(ctx, memberId, {
    productId: product._id.toString(), paidAt, paymentMethod: "현금", memo: "",
  });
  return res.memberProduct;
}

export const id = (v: { _id: Types.ObjectId } | Types.ObjectId) =>
  (v instanceof Types.ObjectId ? v : v._id).toString();

/** 미래 시점의 고정 '현재 시각' — 테스트가 날짜에 의존하지 않게 한다. */
export const NOW = new Date("2027-01-01T00:00:00Z");
