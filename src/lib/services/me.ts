/** 로그인한 사용자 정보. 회원 계정은 본인 수강권과 예약에 쓸 선생님 목록을 함께 받는다. */
import type { AuthContext } from "../auth";
import { Academy, Coach, Member, User } from "../models";
import { myProducts } from "./enrollments";

export async function getMe(ctx: AuthContext) {
  const [user, academy] = await Promise.all([
    User.findById(ctx.userId, { email: 1, role: 1 }).lean(),
    Academy.findById(ctx.academyId, { name: 1 }).lean(),
  ]);
  const base = { role: ctx.role, email: user?.email ?? "", academy: { _id: ctx.academyId, name: academy?.name ?? "" } };
  if (ctx.role === "ACADEMY") return base;
  const [member, products, coaches] = await Promise.all([
    Member.findById(ctx.memberId, { name: 1 }).lean(),
    myProducts(ctx),
    Coach.find({ academyId: ctx.academyId, status: "ACTIVE" }, { name: 1 }).sort({ name: 1 }).lean(),
  ]);
  return { ...base, member: { _id: ctx.memberId, name: member?.name ?? "" }, products, coaches };
}
