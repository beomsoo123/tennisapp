export type ErrorCode =
  | "VALIDATION_ERROR"
  | "NO_ACADEMY"
  | "INVALID_JOIN_CODE"
  | "INVALID_CREDENTIALS"
  | "INVALID_RESET_TOKEN"
  | "UNAUTHORIZED"
  | "FORBIDDEN"
  | "NOT_FOUND"
  | "EMAIL_DUPLICATED"
  | "ALREADY_LINKED"
  | "LESSON_OVERLAP"
  | "INVALID_STATE"
  | "NO_AVAILABLE_COUNT"
  | "PRODUCT_PAUSED"
  | "PRODUCT_NOT_ACTIVE"
  | "ADJUSTMENT_REASON_REQUIRED"
  | "TOO_MANY_REQUESTS";

const STATUS: Record<ErrorCode, number> = {
  VALIDATION_ERROR: 400,
  NO_ACADEMY: 403,
  INVALID_JOIN_CODE: 400,
  INVALID_RESET_TOKEN: 400,
  INVALID_CREDENTIALS: 401,
  UNAUTHORIZED: 401,
  FORBIDDEN: 403,
  NOT_FOUND: 404,
  EMAIL_DUPLICATED: 409,
  ALREADY_LINKED: 409,
  LESSON_OVERLAP: 409,
  INVALID_STATE: 409,
  NO_AVAILABLE_COUNT: 422,
  PRODUCT_PAUSED: 422,
  PRODUCT_NOT_ACTIVE: 422,
  ADJUSTMENT_REASON_REQUIRED: 422,
  TOO_MANY_REQUESTS: 429,
};

const DEFAULT_MESSAGE: Record<ErrorCode, string> = {
  VALIDATION_ERROR: "입력값이 올바르지 않습니다.",
  NO_ACADEMY: "아직 아카데미에 연결되지 않았습니다. 아카데미에서 받은 연결 코드를 입력하세요.",
  INVALID_JOIN_CODE: "연결 코드가 맞지 않습니다. 아카데미에 코드를 다시 확인해 주세요.",
  INVALID_RESET_TOKEN: "재설정 링크가 잘못되었거나 만료되었습니다.",
  INVALID_CREDENTIALS: "이메일 또는 비밀번호가 올바르지 않습니다.",
  UNAUTHORIZED: "로그인이 필요합니다.",
  FORBIDDEN: "권한이 없습니다.",
  NOT_FOUND: "대상을 찾을 수 없습니다.",
  EMAIL_DUPLICATED: "이미 사용 중인 이메일입니다.",
  ALREADY_LINKED: "이미 계정이 연결된 회원입니다.",
  LESSON_OVERLAP: "같은 시간대에 이미 레슨이 있습니다.",
  INVALID_STATE: "현재 상태에서는 처리할 수 없습니다.",
  NO_AVAILABLE_COUNT: "잔여 횟수가 부족합니다.",
  PRODUCT_PAUSED: "휴회 기간에는 예약하거나 차감할 수 없습니다.",
  PRODUCT_NOT_ACTIVE: "사용할 수 없는 수강권입니다.",
  ADJUSTMENT_REASON_REQUIRED: "조정 사유를 입력해야 합니다.",
  TOO_MANY_REQUESTS: "요청이 너무 많습니다. 잠시 후 다시 시도해 주세요.",
};

export class AppError extends Error {
  readonly status: number;
  constructor(
    readonly code: ErrorCode,
    message?: string,
    readonly details?: unknown,
  ) {
    super(message ?? DEFAULT_MESSAGE[code]);
    this.status = STATUS[code];
  }
}
