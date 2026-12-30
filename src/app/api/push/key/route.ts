import { config } from "@/lib/config";

/**
 * 앱 푸시 공개 키 (로그인 없이). 공개 키는 원래 브라우저에 주는 값이라 숨길 필요가 없다.
 * 배포에 키가 제대로 들어갔는지 확인할 때 쓴다. 비밀 키는 절대 내보내지 않는다.
 */
export function GET() {
  return Response.json({ configured: Boolean(config.push.publicKey && config.push.privateKey), publicKey: config.push.publicKey });
}
