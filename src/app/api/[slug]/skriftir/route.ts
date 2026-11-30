import { NextRequest } from "next/server";
import { adminDb } from "@/lib/firebase-admin";
import { atLeast, isAccessError, staffRef, verifyCompanyRole } from "@/lib/auth";
import { requestIdOf, writeAudit } from "@/lib/audit";
import { isPeriodKey, periodContaining, periodFromKey } from "@/lib/payroll/punches";
import { canChangeEntry, isActiveEntry, totalsByUid, type SkriftEntry } from "@/lib/skriftir";
import { accessFail, fail, handle, HttpError, json } from "@/lib/server/http";
import { assertNotLocked } from "@/lib/server/payroll-service";
import { periodsCol, skriftirCol } from "@/lib/server/refs";
import { entryFromDoc, loadPeriodEntries } from "@/lib/server/skriftir-store";
import { cleanStr, isDate, isDocId, isNumberIn, readJsonObject } from "@/lib/validation";

// Skriftir — what staff write on their own tab at the bar. Everyone records their
// own; a manager records for anyone. Corrections and removals keep the history
// (see lib/skriftir.ts) and stop once the pay period is locked.
type Ctx = { params: Promise<{ slug: string }> };
const today = () => new Date().toISOString().slice(0, 10);
const periodKeyOf = (date: string) => periodContaining(Date.parse(`${date}T12:00:00Z`)).key;

function parseEntryInput(body: Record<string, unknown>): { value: { item: string; amountCents: number; date: string } } | { error: string } {
  const item = cleanStr(body.item, 80);
  const amountKr = typeof body.amountKr === "string" ? Number(body.amountKr.replace(/\./g, "").replace(",", ".")) : body.amountKr;
  const date = body.date === undefined || body.date === null || body.date === "" ? today() : body.date;
  if (item.length < 1) return { error: "item_required" };
  if (!isNumberIn(amountKr, 1, 1_000_000)) return { error: "invalid_amount" };
  if (!isDate(date)) return { error: "invalid_date" };
  if (date > today()) return { error: "future_date" };
  return { value: { item, amountCents: Math.round(amountKr * 100), date } };
}

const withKr = (e: SkriftEntry) => ({ ...e, amountKr: e.amountCents / 100 });

// GET /api/[slug]/skriftir?period=YYYY-MM[&uid=all|<uid>] — own entries; others / all: manager+.
export async function GET(req: NextRequest, { params }: Ctx) {
  const { slug } = await params;
  return handle("skriftir GET", { slug }, async () => {
    const access = await verifyCompanyRole(req, slug, "staff");
    if (isAccessError(access)) return accessFail(access);
    const { company, decoded, role } = access;
    const url = new URL(req.url);
    const key = url.searchParams.get("period") || periodContaining(Date.now()).key;
    if (!isPeriodKey(key)) return fail("invalid_period", 400);
    const uidParam = url.searchParams.get("uid") || decoded.uid;
    if (uidParam !== decoded.uid && !atLeast(role, "manager")) return fail("forbidden", 403);
    if (uidParam !== "all" && !isDocId(uidParam)) return fail("invalid_uid", 400);

    const [all, periodDoc] = await Promise.all([loadPeriodEntries(company.id, key), periodsCol(company.id).doc(key).get()]);
    const entries = uidParam === "all" ? all : all.filter((e) => e.uid === uidParam);
    const period = periodFromKey(key);
    const totals = [...totalsByUid(entries)].map(([uid, t]) => ({ uid, ...t, amountKr: t.amountCents / 100 }));
    return json({
      period: { key, start: period.startDate, endDateInclusive: period.endDateInclusive }, locked: periodDoc.data()?.status === "locked",
      entries: entries.map(withKr), totals, myRole: role, now: new Date().toISOString(),
    });
  });
}

// POST — record an entry: { item, amountKr, date?, uid? }. Own entries by anyone; another person's by manager+.
export async function POST(req: NextRequest, { params }: Ctx) {
  const { slug } = await params;
  return handle("skriftir POST", { slug }, async () => {
    const access = await verifyCompanyRole(req, slug, "staff");
    if (isAccessError(access)) return accessFail(access);
    const { company, decoded, role, staff } = access;
    const body = await readJsonObject(req);
    if (!body) return fail("invalid_body", 400);
    const parsed = parseEntryInput(body);
    if ("error" in parsed) return fail(parsed.error, 400);
    if (body.uid !== undefined && !isDocId(body.uid)) return fail("invalid_uid", 400);
    const uid = (body.uid as string | undefined) ?? decoded.uid;
    let name = staff.name || decoded.name || "";
    if (uid !== decoded.uid) {
      if (!atLeast(role, "manager")) return fail("manager_required", 403);
      const target = await staffRef(company.id, uid).get();
      if (!target.exists || target.data()!.status !== "approved") return fail("staff_not_found", 404);
      name = target.data()!.name || "";
    }
    await assertNotLocked(company.id, [periodKeyOf(parsed.value.date)]);

    const ref = skriftirCol(company.id).doc();
    const doc = { uid, name, ...parsed.value, createdBy: decoded.uid, createdAt: new Date().toISOString(), replaces: null, supersededBy: null, voidedAt: null, voidedBy: null };
    await ref.set(doc);
    await writeAudit({ companyId: company.id, actorUid: decoded.uid, actorRole: role, action: "skriftir.create", targetType: "skrift", targetId: ref.id, after: doc, requestId: requestIdOf(req) });
    return json({ id: ref.id });
  });
}

// PATCH — correct an entry: { id, item?, amountKr?, date? }. Writes a new entry that supersedes the old one.
export async function PATCH(req: NextRequest, { params }: Ctx) {
  const { slug } = await params;
  return handle("skriftir PATCH", { slug }, async () => {
    const access = await verifyCompanyRole(req, slug, "staff");
    if (isAccessError(access)) return accessFail(access);
    const { company, decoded, role } = access;
    const body = await readJsonObject(req);
    if (!body || !isDocId(body.id)) return fail("id_required", 400);
    const ref = skriftirCol(company.id).doc(body.id);
    const newRef = skriftirCol(company.id).doc();
    const now = Date.now();
    const requestId = requestIdOf(req);

    await adminDb.runTransaction(async (tx) => {
      const snap = await tx.get(ref);
      if (!snap.exists) throw new HttpError(404, "not_found");
      const e = entryFromDoc(snap.id, snap.data()!);
      if (!canChangeEntry(e, { uid: decoded.uid, role }, now)) throw new HttpError(isActiveEntry(e) ? 403 : 409, isActiveEntry(e) ? "not_allowed" : "already_changed");
      const parsed = parseEntryInput({ item: body.item ?? e.item, amountKr: body.amountKr ?? e.amountCents / 100, date: body.date ?? e.date });
      if ("error" in parsed) throw new HttpError(400, parsed.error);
      await assertNotLocked(company.id, [periodKeyOf(e.date), periodKeyOf(parsed.value.date)], tx);

      const doc = { uid: e.uid, name: e.name, ...parsed.value, createdBy: decoded.uid, createdAt: new Date(now).toISOString(), replaces: e.id, supersededBy: null, voidedAt: null, voidedBy: null };
      tx.set(newRef, doc);
      tx.update(ref, { supersededBy: newRef.id });
      writeAudit({ companyId: company.id, actorUid: decoded.uid, actorRole: role, action: "skriftir.update", targetType: "skrift", targetId: newRef.id, before: e, after: doc, requestId }, tx);
    });
    return json({ id: newRef.id });
  });
}

// DELETE — remove an entry: { id }. The entry stays, marked void.
export async function DELETE(req: NextRequest, { params }: Ctx) {
  const { slug } = await params;
  return handle("skriftir DELETE", { slug }, async () => {
    const access = await verifyCompanyRole(req, slug, "staff");
    if (isAccessError(access)) return accessFail(access);
    const { company, decoded, role } = access;
    const body = await readJsonObject(req);
    if (!body || !isDocId(body.id)) return fail("id_required", 400);
    const ref = skriftirCol(company.id).doc(body.id);
    const now = Date.now();
    const requestId = requestIdOf(req);

    await adminDb.runTransaction(async (tx) => {
      const snap = await tx.get(ref);
      if (!snap.exists) throw new HttpError(404, "not_found");
      const e = entryFromDoc(snap.id, snap.data()!);
      if (!canChangeEntry(e, { uid: decoded.uid, role }, now)) throw new HttpError(isActiveEntry(e) ? 403 : 409, isActiveEntry(e) ? "not_allowed" : "already_changed");
      await assertNotLocked(company.id, [periodKeyOf(e.date)], tx);
      const voided = { voidedAt: new Date(now).toISOString(), voidedBy: decoded.uid };
      tx.update(ref, voided);
      writeAudit({ companyId: company.id, actorUid: decoded.uid, actorRole: role, action: "skriftir.void", targetType: "skrift", targetId: ref.id, before: e, after: { ...e, ...voided }, requestId }, tx);
    });
    return json({ ok: true });
  });
}
