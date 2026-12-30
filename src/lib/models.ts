/**
 * 데이터 모델 (명세 §5). 모든 컬렉션에 academyId를 둔다 (BR-1).
 *
 * MongoDB에 맞춘 변경점:
 * - product_pauses, fixed_schedules → member_products 문서에 내장(pauses, fixedSchedule).
 *   휴회 확인과 예약 횟수 증가를 한 문서의 원자적 업데이트로 처리하기 위해서다.
 * - lesson_participants → lessons 문서에 내장(participants). 참여자 id는 서브문서 _id.
 * - member_products.reservedCount: 예약 중 횟수를 카운터로 유지한다.
 *   잔여 = totalCount − usedCount, 예약 가능 = 잔여 − reservedCount.
 * - court_slots: 코트 겹침(BR-6)을 유니크 인덱스로 막기 위한 10분 단위 점유 기록.
 */
import mongoose, { Schema, type InferSchemaType, type Model, Types } from "mongoose";

const { ObjectId } = Schema.Types;
const ts = { timestamps: { createdAt: "createdAt", updatedAt: "updatedAt" } } as const;

/** 개발 서버 핫 리로드 때 같은 이름의 모델을 다시 등록하면 에러가 나므로 먼저 지운다. */
function model<S extends Schema>(name: string, schema: S) {
  if (mongoose.models[name]) mongoose.deleteModel(name);
  return mongoose.model(name, schema);
}

// academies
const academySchema = new Schema(
  {
    name: { type: String, required: true },
    /** 회원이 입력해 이 아카데미에 연결하는 코드 (카톡 오픈채팅 비밀번호처럼). 처음 볼 때 만든다. */
    joinCode: { type: String, default: null },
  },
  ts,
);
academySchema.index({ joinCode: 1 }, { unique: true, partialFilterExpression: { joinCode: { $type: "string" } } });

// users
const notificationSettingsSchema = new Schema(
  {
    enabled: { type: Boolean, default: true },
    dayBeforeEvening: { type: Boolean, default: true },
    beforeStart: { type: Boolean, default: true },
    beforeStartMinutes: { type: Number, default: 60 },
    changes: { type: Boolean, default: true },
    dailySummary: { type: Boolean, default: true },
    lowRemaining: { type: Boolean, default: true },
  },
  { _id: false },
);

/** 개인회원이 가입할 때 적은 정보. 아카데미에 연결하면 그 아카데미의 회원 정보로 옮겨 적는다. */
const profileSchema = new Schema(
  {
    name: { type: String, required: true, trim: true },
    birthDate: { type: String, required: true },
    phone: { type: String, required: true },
    isMinor: { type: Boolean, default: false },
    guardianPhone: { type: String, default: null },
  },
  { _id: false },
);

const userSchema = new Schema(
  {
    /** 업체 계정은 항상 있다. 개인회원은 연결 코드를 넣기 전까지 null이다. */
    academyId: { type: ObjectId, default: null, index: true },
    role: { type: String, enum: ["ACADEMY", "MEMBER"], required: true },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    passwordHash: { type: String, required: true },
    failedLoginCount: { type: Number, default: 0 },
    lockedUntil: { type: Date, default: null },
    lastLoginAt: { type: Date, default: null },
    passwordChangedAt: { type: Date, default: null },
    resetTokenHash: { type: String, default: null, index: true },
    resetTokenExpiresAt: { type: Date, default: null },
    notificationSettings: { type: notificationSettingsSchema, default: () => ({}) },
    /** 개인회원 가입 때 받은 정보와 동의 시각 */
    profile: { type: profileSchema, default: null },
    termsAgreedAt: { type: Date, default: null },
    privacyAgreedAt: { type: Date, default: null },
    /** 업체 계정: 오늘 레슨 요약 알림을 보낸 날 (KST "YYYY-MM-DD"). 하루 한 번만 보낸다. */
    lastDailySummaryOn: { type: String, default: null },
  },
  ts,
);

// coaches
const coachSchema = new Schema(
  {
    academyId: { type: ObjectId, required: true, index: true },
    name: { type: String, required: true, trim: true },
    status: { type: String, enum: ["ACTIVE", "INACTIVE"], default: "ACTIVE" },
  },
  ts,
);

// members
const memberSchema = new Schema(
  {
    academyId: { type: ObjectId, required: true, index: true },
    userId: { type: ObjectId, default: null },
    name: { type: String, required: true, trim: true },
    birthDate: { type: String, default: null },
    phone: { type: String, default: "" },
    isMinor: { type: Boolean, default: false },
    guardianPhone: { type: String, default: null },
    skillLevel: { type: String, default: "" },
    goal: { type: String, default: "" },
    memo: { type: String, default: "" },
    idPhotoPath: { type: String, default: null },
    consentAt: { type: Date, default: null },
    status: { type: String, enum: ["ACTIVE", "DELETED"], default: "ACTIVE" },
    deletedAt: { type: Date, default: null },
  },
  ts,
);
memberSchema.index({ academyId: 1, status: 1, name: 1 });

// products
const productSchema = new Schema(
  {
    academyId: { type: ObjectId, required: true, index: true },
    name: { type: String, required: true, trim: true },
    type: { type: String, enum: ["COUPON", "FIXED_SCHEDULE"], required: true },
    totalCount: { type: Number, required: true, min: 1 },
    /** 레슨 길이(분). null이면 기본 길이 (services/lessonLength.ts) */
    lessonMinutes: { type: Number, default: null },
    price: { type: Number, required: true, min: 0 },
    periodDays: { type: Number, default: null },
    validDays: { type: Number, default: null },
    /** 정기형만: 수업 요일(0=일 ~ 6=토). 비어 있으면 결제할 때 요일을 자유롭게 고른다. 있으면 그 요일로만 등록된다. */
    weekdays: { type: [Number], default: [] },
    status: { type: String, enum: ["ACTIVE", "INACTIVE"], default: "ACTIVE" },
  },
  ts,
);

// member_products
const pauseSchema = new Schema(
  {
    startDate: { type: String, required: true },
    endDate: { type: String, required: true },
    reason: { type: String, required: true },
    createdAt: { type: Date, default: () => new Date() },
  },
  { _id: true },
);

const scheduleSlotSchema = new Schema(
  {
    weekday: { type: Number, required: true, min: 0, max: 6 },
    startTime: { type: String, required: true },
  },
  { _id: false },
);

/** 정기형 일정. 주 1회면 slots 1개, 주 2회면 2개 (요일마다 시각을 따로 둘 수 있다). */
const fixedScheduleSchema = new Schema(
  {
    slots: { type: [scheduleSlotSchema], required: true },
    startsOn: { type: String, required: true },
    coachId: { type: ObjectId, required: true },
  },
  { _id: false },
);

/**
 * 휴회(PAUSED)는 상태값이 아니라 pauses 기간으로 표현한다. 기간 밖에서는 자동으로 다시 쓸 수 있고,
 * "지금 정지 중"인지는 오늘 날짜가 기간 안에 있는지로 계산한다 (services/memberProducts.isPausedOn).
 */
export const MEMBER_PRODUCT_STATUSES = [
  "ACTIVE",
  "TRANSFERRED",
  "REFUNDED",
  "EXHAUSTED",
  "EXPIRED",
] as const;

const memberProductSchema = new Schema(
  {
    academyId: { type: ObjectId, required: true },
    memberId: { type: ObjectId, required: true },
    productId: { type: ObjectId, required: true },
    productName: { type: String, required: true },
    type: { type: String, enum: ["COUPON", "FIXED_SCHEDULE"], required: true },
    totalCount: { type: Number, required: true, min: 1 },
    /** 결제 당시 상품의 레슨 길이(분) 스냅샷. null이면 기본 길이 */
    lessonMinutes: { type: Number, default: null },
    usedCount: { type: Number, default: 0, min: 0 },
    reservedCount: { type: Number, default: 0, min: 0 },
    status: { type: String, enum: MEMBER_PRODUCT_STATUSES, default: "ACTIVE" },
    paidAt: { type: String, required: true },
    paymentMethod: { type: String, default: "" },
    pricePaid: { type: Number, default: 0 },
    startsOn: { type: String, required: true },
    endsOn: { type: String, default: null },
    memo: { type: String, default: "" },
    statusReason: { type: String, default: null },
    statusChangedAt: { type: Date, default: null },
    transferredToMemberId: { type: ObjectId, default: null },
    transferredFromId: { type: ObjectId, default: null },
    pauses: { type: [pauseSchema], default: [] },
    fixedSchedule: { type: fixedScheduleSchema, default: null },
  },
  ts,
);
memberProductSchema.index({ academyId: 1, memberId: 1, paidAt: 1 });
memberProductSchema.index({ academyId: 1, status: 1, endsOn: 1 });

// count_adjustments
const countAdjustmentSchema = new Schema(
  {
    academyId: { type: ObjectId, required: true },
    memberProductId: { type: ObjectId, required: true, index: true },
    memberId: { type: ObjectId, required: true, index: true },
    delta: { type: Number, required: true },
    reason: { type: String, required: true },
    createdBy: { type: ObjectId, required: true },
  },
  ts,
);

// lessons (+ participants)
export const PARTICIPANT_STATUSES = ["RESERVED", "COMPLETED", "NO_SHOW", "CANCELED"] as const;
export const CANCEL_REQUEST_STATUSES = ["PENDING", "APPROVED", "REJECTED"] as const;

/**
 * 회원의 예약 취소 신청. 회원은 바로 취소하지 못하고 사유를 적어 신청하며, 업체가 승인하면 그때 취소된다.
 * 회원은 바꾸고 싶은 날짜·시각(desiredStartAt)을 함께 고를 수 있다. 업체가 "변경 승인"하면 그 시각으로 옮기고
 * (outcome MOVED), "취소만" 하면 예약을 취소한 뒤 회원과 다시 날짜를 잡는다 (outcome CANCELED).
 * 승인·거절 뒤에도 기록으로 남긴다. 거절된 뒤에는 다시 신청할 수 있다.
 */
const cancelRequestSchema = new Schema(
  {
    reason: { type: String, required: true },
    requestedAt: { type: Date, required: true },
    desiredStartAt: { type: Date, default: null },
    status: { type: String, enum: CANCEL_REQUEST_STATUSES, default: "PENDING" },
    outcome: { type: String, enum: ["CANCELED", "MOVED", null], default: null },
    /** 변경 승인으로 옮겨 간 레슨 (혼자인 레슨은 같은 레슨, 단체면 새 레슨) */
    movedToLessonId: { type: ObjectId, default: null },
    decidedAt: { type: Date, default: null },
  },
  { _id: false },
);

const participantSchema = new Schema(
  {
    memberId: { type: ObjectId, required: true },
    memberProductId: { type: ObjectId, required: true },
    status: { type: String, enum: PARTICIPANT_STATUSES, default: "RESERVED" },
    statusChangedAt: { type: Date, default: () => new Date() },
    createdAt: { type: Date, default: () => new Date() },
    cancelRequest: { type: cancelRequestSchema, default: null },
    /** 예약 알림을 보낸 시각. 같은 알림을 두 번 보내지 않게 표시한다 (services/reminders.ts). */
    remindedDayBeforeAt: { type: Date, default: null },
    remindedBeforeStartAt: { type: Date, default: null },
  },
  { _id: true },
);

const lessonSchema = new Schema(
  {
    academyId: { type: ObjectId, required: true },
    coachId: { type: ObjectId, ref: "Coach", required: true },
    startAt: { type: Date, required: true },
    endAt: { type: Date, required: true },
    memo: { type: String, default: "" },
    status: { type: String, enum: ["ACTIVE", "CANCELED"], default: "ACTIVE" },
    createdBy: { type: ObjectId, required: true },
    participants: { type: [participantSchema], default: [] },
  },
  ts,
);
lessonSchema.index({ academyId: 1, startAt: 1 });
lessonSchema.index({ "participants.memberProductId": 1, "participants.status": 1 });
lessonSchema.index({ "participants.memberId": 1, startAt: -1 });
lessonSchema.index({ academyId: 1, "participants.cancelRequest.status": 1 });

// calendar_events: 종일 일정 (휴무일, 대회 등). 날짜는 KST "YYYY-MM-DD", endDate는 마지막 날을 포함한다.
const calendarEventSchema = new Schema(
  {
    academyId: { type: ObjectId, required: true },
    title: { type: String, required: true, trim: true },
    startDate: { type: String, required: true },
    endDate: { type: String, required: true },
    memo: { type: String, default: "" },
    createdBy: { type: ObjectId, required: true },
  },
  ts,
);
calendarEventSchema.index({ academyId: 1, startDate: 1 });

// court_slots
const courtSlotSchema = new Schema({
  academyId: { type: ObjectId, required: true },
  slotStart: { type: Date, required: true },
  lessonId: { type: ObjectId, required: true, index: true },
});
courtSlotSchema.index({ academyId: 1, slotStart: 1 }, { unique: true });

// push_subscriptions: 기기(브라우저)마다 하나. 같은 기기에서 다른 계정으로 로그인하면 그 계정으로 옮긴다.
const pushSubscriptionSchema = new Schema(
  {
    userId: { type: ObjectId, required: true, index: true },
    endpoint: { type: String, required: true, unique: true },
    keys: {
      p256dh: { type: String, required: true },
      auth: { type: String, required: true },
    },
    userAgent: { type: String, default: "" },
  },
  ts,
);

/**
 * notifications: 앱 안 알림함. 푸시를 못 받는 기기(홈 화면에 추가하지 않은 아이폰 등)에서도 여기서 본다.
 * kind는 알림 설정의 어느 항목에 속하는지 (푸시를 보낼지 정할 때 쓴다).
 */
export const NOTIFICATION_KINDS = ["changes", "dayBeforeEvening", "beforeStart", "lowRemaining", "dailySummary", "announcement"] as const;
const notificationSchema = new Schema(
  {
    userId: { type: ObjectId, required: true },
    kind: { type: String, enum: NOTIFICATION_KINDS, required: true },
    title: { type: String, required: true },
    body: { type: String, default: "" },
    /** 눌렀을 때 갈 화면 */
    url: { type: String, default: "/" },
    readAt: { type: Date, default: null },
  },
  ts,
);
notificationSchema.index({ userId: 1, createdAt: -1 });
// 오래된 알림은 90일 뒤 자동으로 지운다.
notificationSchema.index({ createdAt: 1 }, { expireAfterSeconds: 90 * 86_400 });

// announcements: 업체가 회원들에게 보낸 공지 기록
const announcementSchema = new Schema(
  {
    academyId: { type: ObjectId, required: true },
    title: { type: String, required: true },
    body: { type: String, default: "" },
    /** ALL: 전체 회원, DATE: 그날 레슨이 있는 회원 */
    target: { type: String, enum: ["ALL", "DATE"], required: true },
    date: { type: String, default: null },
    recipientCount: { type: Number, default: 0 },
    createdBy: { type: ObjectId, required: true },
  },
  ts,
);
announcementSchema.index({ academyId: 1, createdAt: -1 });

export type AcademyDoc = InferSchemaType<typeof academySchema> & { _id: Types.ObjectId };
export type UserDoc = InferSchemaType<typeof userSchema> & { _id: Types.ObjectId };
export type CoachDoc = InferSchemaType<typeof coachSchema> & { _id: Types.ObjectId };
export type MemberDoc = InferSchemaType<typeof memberSchema> & { _id: Types.ObjectId };
export type ProductDoc = InferSchemaType<typeof productSchema> & { _id: Types.ObjectId };
export type MemberProductDoc = InferSchemaType<typeof memberProductSchema> & {
  _id: Types.ObjectId;
};
export type LessonDoc = InferSchemaType<typeof lessonSchema> & { _id: Types.ObjectId };
export type CalendarEventDoc = InferSchemaType<typeof calendarEventSchema> & { _id: Types.ObjectId };
export type NotificationSettings = InferSchemaType<typeof notificationSettingsSchema>;

export const Academy = model("Academy", academySchema);
export const User = model("User", userSchema);
export const Coach = model("Coach", coachSchema);
export const Member = model("Member", memberSchema);
export const Product = model("Product", productSchema);
export const MemberProduct = model("MemberProduct", memberProductSchema);
export const CountAdjustment = model("CountAdjustment", countAdjustmentSchema);
export const Lesson = model("Lesson", lessonSchema);
export const CourtSlot = model("CourtSlot", courtSlotSchema);
export const CalendarEvent = model("CalendarEvent", calendarEventSchema);
export const PushSubscription = model("PushSubscription", pushSubscriptionSchema);
export const Notification = model("Notification", notificationSchema);
export const Announcement = model("Announcement", announcementSchema);
export type NotificationKind = (typeof NOTIFICATION_KINDS)[number];

export const allModels: Model<unknown>[] = [
  Academy,
  User,
  Coach,
  Member,
  Product,
  MemberProduct,
  CountAdjustment,
  Lesson,
  CourtSlot,
  CalendarEvent,
  PushSubscription,
  Notification,
  Announcement,
] as unknown as Model<unknown>[];
