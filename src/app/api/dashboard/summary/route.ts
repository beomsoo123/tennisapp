import { authenticate } from "@/lib/auth";
import { handler } from "@/lib/http";
import { dashboardSummary } from "@/lib/services/dashboard";

export const GET = handler(async (req) => {
  return Response.json(await dashboardSummary(await authenticate(req, "ACADEMY")));
});
