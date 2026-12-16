import path from "node:path";

function num(name: string, fallback: number): number {
  const raw = process.env[name];
  const n = raw ? Number(raw) : NaN;
  return Number.isFinite(n) && n > 0 ? n : fallback;
}

export const config = {
  mongoUri: process.env.MONGODB_URI ?? "mongodb://127.0.0.1:27017/tennisapp",
  jwtSecret: process.env.JWT_SECRET ?? "dev-only-secret-change-me-dev-only-secret",
  appUrl: process.env.APP_URL ?? "http://localhost:3000",
  // 업로드 파일 경로는 실행 시점 값이므로 번들 추적에서 제외한다.
  storageDir: path.resolve(/*turbopackIgnore: true*/ process.env.STORAGE_DIR ?? "./storage"),
  /** 레슨 길이(분). 명세 §4.8: 40분 고정, 값은 설정으로 둔다. */
  lessonMinutes: num("LESSON_MINUTES", 40),
  /** 코트 점유 슬롯 단위(분). 레슨 시작 시각은 이 단위에 맞춰야 한다. */
  slotMinutes: 10,
  tokenTtlSeconds: 60 * 60 * 24 * 7,
  loginMaxFailures: 5,
  loginLockMinutes: 15,
  signupCodeDays: 30,
  passwordResetMinutes: 30,
  lowRemainingThreshold: 2,
};

if (process.env.NODE_ENV === "production" && !process.env.JWT_SECRET) {
  throw new Error("JWT_SECRET must be set in production");
}
if (config.lessonMinutes % config.slotMinutes !== 0) {
  throw new Error("LESSON_MINUTES must be a multiple of 10");
}
