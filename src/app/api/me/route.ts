import { authenticate } from "@/lib/auth";
import { handler } from "@/lib/http";
import { getMe } from "@/lib/services/me";

export const GET = handler(async (req) => Response.json(await getMe(await authenticate(req))));
