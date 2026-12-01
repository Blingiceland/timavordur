import { NextRequest } from "next/server";
import { isAccessError, staffRef, verifyCompanyRole } from "@/lib/auth";
import { accessFail, fail, handle, json } from "@/lib/server/http";
import { pushConfigured, vapidPublicKey } from "@/lib/server/push";
import { countSubscriptions, deleteSubscription, isPushSubscription, saveSubscription } from "@/lib/server/push-store";
import { reminderPrefs } from "@/lib/server/reminder-service";
import { readJsonObject, unknownKeys } from "@/lib/validation";

// Reminders for the signed-in person: this browser's push subscription and the
// per-company preferences (push on/off, e-mail on/off). Everyone manages only
// their own.

type Ctx = { params: Promise<{ slug: string }> };

export async function GET(req: NextRequest, { params }: Ctx) {
  const { slug } = await params;
  return handle("push GET", { slug }, async () => {
    const access = await verifyCompanyRole(req, slug, "staff");
    if (isAccessError(access)) return accessFail(access);
    const { decoded, staff } = access;
    return json({
      configured: pushConfigured(),
      publicKey: pushConfigured() ? vapidPublicKey() : null,
      devices: await countSubscriptions(decoded.uid),
      prefs: reminderPrefs(staff),
      email: typeof staff.email === "string" && staff.email.includes("@") ? staff.email : null,
      mailConfigured: !!process.env.RESEND_API_KEY || !!process.env.FIRESTORE_EMULATOR_HOST,
    });
  });
}

/** Register this browser's subscription. */
export async function POST(req: NextRequest, { params }: Ctx) {
  const { slug } = await params;
  return handle("push POST", { slug }, async () => {
    const access = await verifyCompanyRole(req, slug, "staff");
    if (isAccessError(access)) return accessFail(access);
    const { company, decoded, staff } = access;
    const body = await readJsonObject(req);
    if (!body || !isPushSubscription(body.subscription)) return fail("invalid_subscription", 400);
    if (!pushConfigured()) return fail("push_not_configured", 503);
    const id = await saveSubscription({
      uid: decoded.uid, groupId: company.groupId, sub: body.subscription,
      lang: staff.language === "en" ? "en" : "is", userAgent: (req.headers.get("user-agent") ?? "").slice(0, 200),
    });
    return json({ ok: true, id, devices: await countSubscriptions(decoded.uid) });
  });
}

/** Forget this browser's subscription. */
export async function DELETE(req: NextRequest, { params }: Ctx) {
  const { slug } = await params;
  return handle("push DELETE", { slug }, async () => {
    const access = await verifyCompanyRole(req, slug, "staff");
    if (isAccessError(access)) return accessFail(access);
    const body = await readJsonObject(req);
    if (!body || typeof body.endpoint !== "string" || body.endpoint.length > 2048) return fail("invalid_endpoint", 400);
    const removed = await deleteSubscription(access.decoded.uid, body.endpoint);
    return json({ ok: true, removed, devices: await countSubscriptions(access.decoded.uid) });
  });
}

/** Preferences for this company: { push?: boolean, email?: boolean }. */
export async function PATCH(req: NextRequest, { params }: Ctx) {
  const { slug } = await params;
  return handle("push PATCH", { slug }, async () => {
    const access = await verifyCompanyRole(req, slug, "staff");
    if (isAccessError(access)) return accessFail(access);
    const body = await readJsonObject(req);
    if (!body || unknownKeys(body, ["push", "email"]).length > 0) return fail("invalid_body", 400);
    for (const k of ["push", "email"] as const) if (body[k] !== undefined && typeof body[k] !== "boolean") return fail("invalid_body", 400);
    const prefs = { ...reminderPrefs(access.staff), ...(body.push !== undefined ? { push: body.push as boolean } : {}), ...(body.email !== undefined ? { email: body.email as boolean } : {}) };
    await staffRef(access.company.id, access.decoded.uid).set({ reminders: prefs }, { merge: true });
    return json({ ok: true, prefs });
  });
}
