// Web-push subscriptions (one per browser/device), stored per signed-in user.
// A person's logins are shared across the companies of a group, so the
// subscription lives at the top level keyed by uid — not inside a company.
// Client code never reads Firestore; everything goes through /api/[slug]/push.

import { createHash } from "crypto";
import { adminDb } from "../firebase-admin";

export interface PushKeys {
  p256dh: string;
  auth: string;
}

export interface PushSubscriptionInput {
  endpoint: string;
  keys: PushKeys;
}

export interface PushSubscriptionRecord extends PushSubscriptionInput {
  id: string;
  uid: string;
  groupId: string;
  lang: "is" | "en";
  userAgent: string;
  createdAt: string;
  lastSeenAt: string;
}

export const pushSubsCol = () => adminDb.collection("tv_pushSubscriptions");

/** Doc id from the endpoint: the same browser re-subscribing replaces its own record. */
export const subscriptionId = (endpoint: string) => createHash("sha256").update(endpoint).digest("hex").slice(0, 40);

const KEY_RE = /^[A-Za-z0-9_\-+/=]{16,512}$/;

/** A PushSubscription as the browser serialises it (endpoint + p256dh/auth keys). */
export function isPushSubscription(v: unknown): v is PushSubscriptionInput {
  if (!v || typeof v !== "object") return false;
  const { endpoint, keys } = v as { endpoint?: unknown; keys?: unknown };
  if (typeof endpoint !== "string" || endpoint.length > 2048) return false;
  try {
    if (new URL(endpoint).protocol !== "https:") return false;
  } catch {
    return false;
  }
  if (!keys || typeof keys !== "object") return false;
  const { p256dh, auth } = keys as { p256dh?: unknown; auth?: unknown };
  return typeof p256dh === "string" && KEY_RE.test(p256dh) && typeof auth === "string" && KEY_RE.test(auth);
}

export async function saveSubscription(p: {
  uid: string;
  groupId: string;
  sub: PushSubscriptionInput;
  lang: "is" | "en";
  userAgent: string;
}): Promise<string> {
  const id = subscriptionId(p.sub.endpoint);
  const ref = pushSubsCol().doc(id);
  const now = new Date().toISOString();
  await adminDb.runTransaction(async (tx) => {
    const cur = await tx.get(ref);
    const createdAt = cur.exists && cur.data()!.uid === p.uid ? cur.data()!.createdAt ?? now : now;
    tx.set(ref, {
      uid: p.uid, groupId: p.groupId, endpoint: p.sub.endpoint, keys: { p256dh: p.sub.keys.p256dh, auth: p.sub.keys.auth },
      lang: p.lang, userAgent: p.userAgent, createdAt, lastSeenAt: now,
    });
  });
  return id;
}

/** Remove the caller's own subscription for an endpoint. False when it was not theirs (or missing). */
export async function deleteSubscription(uid: string, endpoint: string): Promise<boolean> {
  const ref = pushSubsCol().doc(subscriptionId(endpoint));
  const snap = await ref.get();
  if (!snap.exists || snap.data()!.uid !== uid) return false;
  await ref.delete();
  return true;
}

/** A subscription the push service reported gone (404/410). */
export async function removeSubscription(id: string): Promise<void> {
  await pushSubsCol().doc(id).delete();
}

export async function countSubscriptions(uid: string): Promise<number> {
  const snap = await pushSubsCol().where("uid", "==", uid).count().get();
  return snap.data().count;
}

const fromDoc = (id: string, d: FirebaseFirestore.DocumentData): PushSubscriptionRecord => ({
  id, uid: d.uid, groupId: d.groupId ?? "", endpoint: d.endpoint, keys: { p256dh: d.keys?.p256dh ?? "", auth: d.keys?.auth ?? "" },
  lang: d.lang === "en" ? "en" : "is", userAgent: d.userAgent ?? "", createdAt: d.createdAt ?? "", lastSeenAt: d.lastSeenAt ?? "",
});

/** All subscriptions of the given users, keyed by uid. */
export async function loadSubscriptions(uids: string[]): Promise<Map<string, PushSubscriptionRecord[]>> {
  const out = new Map<string, PushSubscriptionRecord[]>();
  const unique = [...new Set(uids)];
  for (let i = 0; i < unique.length; i += 30) {
    const snap = await pushSubsCol().where("uid", "in", unique.slice(i, i + 30)).get();
    for (const d of snap.docs) {
      const rec = fromDoc(d.id, d.data());
      const list = out.get(rec.uid) ?? [];
      list.push(rec);
      out.set(rec.uid, list);
    }
  }
  return out;
}
