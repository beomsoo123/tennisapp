"use client";
/**
 * 이 기기(브라우저)에서 앱 푸시 켜기·끄기.
 * 아이폰은 사파리에서 "홈 화면에 추가"한 앱에서만 푸시를 받을 수 있다 (iOS 16.4+).
 */
import { api } from "./client";

export type PushState = "unsupported" | "needs-install" | "denied" | "off" | "on";

const isIos = () => /iPhone|iPad|iPod/.test(navigator.userAgent);
const isStandalone = () =>
  window.matchMedia("(display-mode: standalone)").matches || (navigator as { standalone?: boolean }).standalone === true;

export function pushSupported(): boolean {
  return typeof window !== "undefined" && "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
}

async function registration() {
  return navigator.serviceWorker.register("/sw.js");
}

/** 공개 키(base64url)를 PushManager가 받는 형태로 */
function keyBytes(base64url: string): Uint8Array<ArrayBuffer> {
  const pad = "=".repeat((4 - (base64url.length % 4)) % 4);
  const raw = atob((base64url + pad).replace(/-/g, "+").replace(/_/g, "/"));
  const out = new Uint8Array(new ArrayBuffer(raw.length));
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
}

export async function pushState(): Promise<PushState> {
  if (!pushSupported()) return isIos() && !isStandalone() ? "needs-install" : "unsupported";
  if (Notification.permission === "denied") return "denied";
  const reg = await navigator.serviceWorker.getRegistration("/sw.js");
  const sub = await reg?.pushManager.getSubscription();
  return sub && Notification.permission === "granted" ? "on" : "off";
}

async function send(sub: PushSubscription) {
  const json = sub.toJSON() as { endpoint: string; keys: { p256dh: string; auth: string } };
  await api("/api/me/push", { method: "POST", json: { endpoint: json.endpoint, keys: json.keys } });
}

/**
 * 권한을 묻고(필요하면) 구독해 서버에 등록한다. 성공하면 true.
 * 로그인 직후 자동 맞춤과 설정 화면 버튼이 동시에 부르면 구독이 두 개 생기므로, 진행 중인 것을 함께 쓴다.
 */
let inFlight: Promise<boolean> | null = null;
export function enablePush(publicKey: string): Promise<boolean> {
  inFlight ??= subscribeOnce(publicKey).finally(() => { inFlight = null; });
  return inFlight;
}

async function subscribeOnce(publicKey: string): Promise<boolean> {
  if (!pushSupported() || !publicKey) return false;
  const permission = Notification.permission === "default" ? await Notification.requestPermission() : Notification.permission;
  if (permission !== "granted") return false;
  const reg = await registration();
  await navigator.serviceWorker.ready;
  const sub = (await reg.pushManager.getSubscription())
    ?? (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(publicKey) }));
  await send(sub);
  return true;
}

export async function disablePush(): Promise<void> {
  const reg = await navigator.serviceWorker.getRegistration("/sw.js");
  const sub = await reg?.pushManager.getSubscription();
  if (!sub) return;
  await api("/api/me/push", { method: "DELETE", json: { endpoint: sub.endpoint } }).catch(() => {});
  await sub.unsubscribe();
}

/**
 * 로그인 뒤 조용히 맞춘다: 이미 알림을 허용한 기기면(첫 실행의 권한 화면 등) 묻지 않고 구독을 이 계정에 등록한다.
 * 허용하지 않은 기기는 건드리지 않는다 (알림 설정 화면에서 켠다).
 */
export async function syncPush(publicKey: string): Promise<void> {
  if (!pushSupported() || !publicKey || Notification.permission !== "granted") return;
  try { await enablePush(publicKey); } catch { /* 다음에 다시 시도한다 */ }
}
