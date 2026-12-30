/**
 * 알림 보내기: 앱 안 알림함에 쌓고, 그 계정이 켜 둔 기기로 앱 푸시(웹 푸시)를 보낸다.
 *
 * - 알림함에는 항상 쌓는다. 푸시는 알림 설정(전체 + 항목별)을 따른다.
 * - VAPID 키가 없으면(로컬·미설정 배포) 푸시만 건너뛴다.
 * - 알림은 부가 기능이라 실패해도 예약·취소 같은 본 작업을 깨뜨리지 않는다. 오류는 기록만 한다.
 * - 더 이상 없는 구독(404·410)은 지운다.
 */
import type { Types } from "mongoose";
import { sendNotification, setVapidDetails } from "web-push";
import { config } from "../config";
import { Member, Notification, type NotificationKind, PushSubscription, User } from "../models";

export interface NotifyMessage {
  kind: NotificationKind;
  title: string;
  body?: string;
  /** 알림을 눌렀을 때 갈 화면 */
  url?: string;
}

let vapidReady: boolean | null = null;
function pushConfigured(): boolean {
  if (vapidReady !== null) return vapidReady;
  const { publicKey, privateKey, subject } = config.push;
  vapidReady = Boolean(publicKey && privateKey);
  if (vapidReady) setVapidDetails(subject, publicKey, privateKey);
  return vapidReady;
}

async function pushTo(userId: Types.ObjectId, msg: NotifyMessage) {
  const subs = await PushSubscription.find({ userId }).lean();
  const payload = JSON.stringify({ title: msg.title, body: msg.body ?? "", url: msg.url ?? "/" });
  await Promise.all(subs.map(async (s) => {
    if (!s.keys) return;
    try {
      await sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.keys.p256dh, auth: s.keys.auth } }, payload, { TTL: 60 * 60 * 12 });
    } catch (err) {
      const status = (err as { statusCode?: number }).statusCode;
      if (status === 404 || status === 410) await PushSubscription.deleteOne({ _id: s._id });
      else console.warn(`[push] 보내지 못함 status=${status ?? "?"}`);
    }
  }));
}

/** 여러 계정에 같은 알림을 보낸다. */
export async function notifyUsers(userIds: Types.ObjectId[], msg: NotifyMessage): Promise<void> {
  // 테스트에서도 알림함 기록은 남기고, 푸시만 보내지 않는다.
  try {
    const ids = [...new Map(userIds.map((id) => [id.toString(), id])).values()];
    if (ids.length === 0) return;
    await Notification.insertMany(ids.map((userId) => ({
      userId, kind: msg.kind, title: msg.title, body: msg.body ?? "", url: msg.url ?? "/",
    })));
    if (process.env.NODE_ENV === "test" || !pushConfigured()) return;
    const users = await User.find({ _id: { $in: ids } }, { notificationSettings: 1 }).lean();
    await Promise.all(users
      .filter((u) => {
        const s = (u.notificationSettings ?? {}) as Record<string, unknown>;
        return s.enabled !== false && s[msg.kind] !== false;
      })
      .map((u) => pushTo(u._id, msg)));
  } catch (err) {
    console.error("[notify] 알림 실패", err);
  }
}

/** 아카데미의 업체 계정들에게 */
export async function notifyAcademy(academyId: Types.ObjectId, msg: NotifyMessage): Promise<void> {
  const users = await User.find({ academyId, role: "ACADEMY" }, { _id: 1 }).lean();
  await notifyUsers(users.map((u) => u._id), msg);
}

/** 회원 계정에게 (앱 계정이 없는 회원이면 아무것도 하지 않는다) */
export async function notifyMember(memberId: Types.ObjectId, msg: NotifyMessage): Promise<void> {
  const m = await Member.findById(memberId, { userId: 1 }).lean();
  if (m?.userId) await notifyUsers([m.userId], msg);
}

/** 이 기기의 푸시 구독을 이 계정에 등록한다. 같은 기기면 계정만 바꾼다. */
export async function saveSubscription(
  userId: Types.ObjectId,
  sub: { endpoint: string; keys: { p256dh: string; auth: string } },
  userAgent = "",
) {
  await PushSubscription.updateOne(
    { endpoint: sub.endpoint },
    { $set: { userId, keys: sub.keys, userAgent: userAgent.slice(0, 300) } },
    { upsert: true },
  );
}

export async function removeSubscription(userId: Types.ObjectId, endpoint: string) {
  await PushSubscription.deleteOne({ userId, endpoint });
}

export async function listNotifications(userId: Types.ObjectId) {
  const [items, unread] = await Promise.all([
    Notification.find({ userId }).sort({ createdAt: -1 }).limit(50).lean(),
    Notification.countDocuments({ userId, readAt: null }),
  ]);
  return { items, unread };
}

export async function unreadCount(userId: Types.ObjectId) {
  return Notification.countDocuments({ userId, readAt: null });
}

export async function markAllRead(userId: Types.ObjectId) {
  await Notification.updateMany({ userId, readAt: null }, { $set: { readAt: new Date() } });
}
