import path from "node:path";

function num(name: string, fallback: number): number {
  const raw = process.env[name];
  const n = raw ? Number(raw) : NaN;
  return Number.isFinite(n) && n > 0 ? n : fallback;
}

/**
 * 운영(production)에서는 반드시 설정해야 하는 값. 개발·테스트에서는 기본값을 쓴다.
 * 빌드(next build)도 NODE_ENV=production으로 모듈을 읽으므로, 모듈을 불러올 때가 아니라
 * 값을 실제로 쓰는 시점(요청 처리)에 검사한다. 그래야 환경변수 없이도 빌드는 통과한다.
 */
function required(name: string, devDefault: string, minLength = 1): string {
  const value = process.env[name];
  if (value && value.length >= minLength) return value;
  if (process.env.NODE_ENV === "production") {
    throw new Error(
      value
        ? `${name} 환경변수는 ${minLength}자 이상이어야 합니다.`
        : `${name} 환경변수가 설정되지 않았습니다. 배포 환경(Vercel 등)의 Environment Variables에 추가하세요.`,
    );
  }
  return devDefault;
}

export const config = {
  get mongoUri() {
    return required("MONGODB_URI", "mongodb://127.0.0.1:27017/tennisapp");
  },
  get jwtSecret() {
    return required("JWT_SECRET", "dev-only-secret-change-me-dev-only-secret", 32);
  },
  appUrl: process.env.APP_URL ?? "http://localhost:3000",
  // 업로드 파일 경로는 실행 시점 값이므로 번들 추적에서 제외한다.
  storageDir: path.resolve(/*turbopackIgnore: true*/ process.env.STORAGE_DIR ?? "./storage"),
  /** 기본 레슨 길이(분). 길이를 정하지 않은 상품·수강권에 쓴다. 명세 §4.8의 40분에서 20분으로 바꿨다. */
  lessonMinutes: num("LESSON_MINUTES", 20),
  /** 상품에 고를 수 있는 레슨 길이(분). 쉼표로 구분 (예: "20,30"). */
  lessonLengths: (process.env.LESSON_LENGTHS ?? "20,30").split(",").map(Number).filter((n) => Number.isInteger(n) && n > 0),
  /** 레슨 가능 시간을 찾는 하루 범위 (KST "HH:mm"). 시작은 포함, 끝은 레슨이 끝나야 하는 시각. */
  openTime: process.env.OPEN_TIME ?? "06:00",
  closeTime: process.env.CLOSE_TIME ?? "23:00",
  /** 코트 점유 슬롯 단위(분). 레슨 시작 시각은 이 단위에 맞춰야 한다. */
  slotMinutes: 10,
  tokenTtlSeconds: 60 * 60 * 24 * 7,
  loginMaxFailures: 5,
  loginLockMinutes: 15,
  /** 이 나이 미만은 미성년자로 보고 보호자 연락처를 받는다 (BR-15, 민법상 성년 19세). */
  adultAge: 19,
  passwordResetMinutes: 30,
  lowRemainingThreshold: 2,
  /**
   * 앱 푸시(웹 푸시) VAPID 키. 없으면 푸시는 보내지 않고 앱 안 알림함에만 쌓는다 (오류 아님).
   * 키 만들기: node -e "console.log(require('web-push').generateVAPIDKeys())"
   */
  push: {
    publicKey: process.env.VAPID_PUBLIC_KEY ?? "",
    privateKey: process.env.VAPID_PRIVATE_KEY ?? "",
    subject: process.env.VAPID_SUBJECT ?? "https://tennisapp-omlo.vercel.app",
  },
  /** 예약 알림 스케줄(/api/cron/reminders)이 보내는 Bearer 값. 없으면 그 경로는 항상 거절한다. */
  cronSecret: process.env.CRON_SECRET ?? "",
};

if (!config.lessonLengths.includes(config.lessonMinutes)) config.lessonLengths.push(config.lessonMinutes);
config.lessonLengths.sort((a, b) => a - b);
for (const n of config.lessonLengths) {
  if (n % config.slotMinutes !== 0) throw new Error("LESSON_MINUTES / LESSON_LENGTHS must be multiples of 10");
}
