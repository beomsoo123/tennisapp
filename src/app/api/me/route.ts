import { authenticate } from "@/lib/auth";
import { handler } from "@/lib/http";
import { Academy, Coach, Member, User } from "@/lib/models";
import { myProducts } from "@/lib/services/enrollments";

/** 로그인한 사용자 정보. 회원 계정은 본인 수강권과 예약에 쓸 선생님 목록을 함께 받는다. */
export const GET = handler(async (req) => {
  const ctx = await authenticate(req);
  const [user, academy] = await Promise.all([
    User.findById(ctx.userId, { email: 1, role: 1 }).lean(),
    Academy.findById(ctx.academyId, { name: 1 }).lean(),
  ]);
  const base = { role: ctx.role, email: user?.email, academy: { _id: ctx.academyId, name: academy?.name } };
  if (ctx.role === "ACADEMY") return Response.json(base);
  const [member, products, coaches] = await Promise.all([
    Member.findById(ctx.memberId, { name: 1 }).lean(),
    myProducts(ctx),
    Coach.find({ academyId: ctx.academyId, status: "ACTIVE" }, { name: 1 }).sort({ name: 1 }).lean(),
  ]);
  return Response.json({ ...base, member: { _id: ctx.memberId, name: member?.name }, products, coaches });
});
