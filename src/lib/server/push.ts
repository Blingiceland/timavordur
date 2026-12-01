// Sending web-push messages (VAPID). Configure VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY
// and VAPID_SUBJECT (a mailto: or https: URL identifying the sender) in Vercel.
// Keys: `node -e "console.log(require('web-push').generateVAPIDKeys())"`.
// In the Firebase emulator (tests) messages are written to tv_test_push instead.
// Never throws: a subscription the push service reports gone is removed.

import webpush from "web-push";
import { adminDb } from "../firebase-admin";
import { removeSubscription, type PushSubscriptionRecord } from "./push-store";

export interface PushPayload {
  title: string;
  body: string;
  /** Path to open when the notification is tapped. */
  url: string;
  /** Collapses repeats of the same reminder on the device. */
  tag: string;
}

const inEmulator = () => !!process.env.FIRESTORE_EMULATOR_HOST && (process.env.GCLOUD_PROJECT || "").startsWith("demo-");

export function pushConfigured(): boolean {
  return inEmulator() || !!(process.env.VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY);
}

export function vapidPublicKey(): string | null {
  if (inEmulator()) return process.env.VAPID_PUBLIC_KEY || "BEmulatorPublicKey";
  return process.env.VAPID_PUBLIC_KEY || null;
}

let vapidSet = false;
function ensureVapid() {
  if (vapidSet) return;
  webpush.setVapidDetails(process.env.VAPID_SUBJECT || "mailto:timavordur@dillon.is", process.env.VAPID_PUBLIC_KEY!, process.env.VAPID_PRIVATE_KEY!);
  vapidSet = true;
}

/** Deliver one payload to every subscription given. Returns what was sent and which subscriptions are gone. */
export async function sendPush(subs: PushSubscriptionRecord[], payload: PushPayload): Promise<{ sent: number; failed: number; gone: string[] }> {
  if (subs.length === 0) return { sent: 0, failed: 0, gone: [] };
  if (inEmulator()) {
    const batch = adminDb.batch();
    for (const s of subs) batch.set(adminDb.collection("tv_test_push").doc(), { uid: s.uid, endpoint: s.endpoint, ...payload, at: new Date() });
    await batch.commit();
    return { sent: subs.length, failed: 0, gone: [] };
  }
  if (!pushConfigured()) return { sent: 0, failed: subs.length, gone: [] };
  ensureVapid();
  const body = JSON.stringify(payload);
  let sent = 0, failed = 0;
  const gone: string[] = [];
  await Promise.all(subs.map(async (s) => {
    try {
      await webpush.sendNotification({ endpoint: s.endpoint, keys: s.keys }, body, { TTL: 3600, urgency: "high" });
      sent++;
    } catch (e) {
      const status = (e as { statusCode?: number }).statusCode;
      if (status === 404 || status === 410) {
        gone.push(s.id);
        await removeSubscription(s.id).catch(() => undefined);
      } else {
        failed++;
        console.error("[push] send failed", status, (e as Error).message);
      }
    }
  }));
  return { sent, failed, gone };
}
