import { authenticate } from "@/lib/auth";
import { handler, parseBody } from "@/lib/http";
import {
  getNotificationSettings, notificationSettingsSchema, updateNotificationSettings,
} from "@/lib/services/dashboard";

export const GET = handler(async (req) => {
  return Response.json(await getNotificationSettings(await authenticate(req)));
});

export const PATCH = handler(async (req) => {
  const ctx = await authenticate(req);
  return Response.json(await updateNotificationSettings(ctx, await parseBody(req, notificationSettingsSchema)));
});
