import { authenticate } from "@/lib/auth";
import { handler } from "@/lib/http";
import { getJoinCode, regenerateJoinCode } from "@/lib/services/join";

/** 이 아카데미의 회원 연결 코드 */
export const GET = handler(async (req) => Response.json(await getJoinCode(await authenticate(req, "ACADEMY"))));

/** 재발급 */
export const POST = handler(async (req) => Response.json(await regenerateJoinCode(await authenticate(req, "ACADEMY"))));
