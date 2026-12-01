import { NextRequest } from "next/server";
import { FieldValue, Timestamp } from "firebase-admin/firestore";
import { adminDb } from "@/lib/firebase-admin";
import { ROLE_LEVEL, atLeast, isAccessError, verifyCompanyRole } from "@/lib/auth";
import { requestIdOf, writeAudit } from "@/lib/audit";
import { MAX_ABSENCE_HOURS, absenceSpan, spansOverlap } from "@/lib/payroll/absences";
import { isPeriodKey, periodContaining, periodFromKey } from "@/lib/payroll/punches";
import { sickEntitlementOn } from "@/lib/payroll/sick-entitlement";
import { isRole } from "@/lib/staff-policy";
import { absenceFromDoc, loadAbsences } from "@/lib/server/absences-store";
import { loadDayShifts } from "@/lib/server/correction-service";
import { accessFail, fail, handle, json } from "@/lib/server/http";
import { assertNotLocked } from "@/lib/server/payroll-service";
import { absencesCol, staffCol } from "@/lib/server/refs";
import { resolveShift } from "@/lib/server/schedule-service";
import { sickEntitlementFor } from "@/lib/server/sick-entitlement-service";
import { cleanStr, isDate, isDocId, isTime, readJsonObject } from "@/lib/validation";
import type { Role } from "@/lib/types";

// Veikindi — sick shifts paid as if worked. A manager records them for those below
// them (the owner for anyone, themselves included); staff see their own. A removal
// marks the record void and stays in the history; nothing changes in a locked period.
type Ctx = { params: Promise<{ slug: string }> };
const HOUR = 3_600_000;
const tomorrow = () => new Date(Date.now() + 24 * HOUR).toISOString().slice(0, 10);

/** Same rule as a direct shift edit: a manager acts for those below them, the owner for anyone. */
const canActFor = (role: Role, targetRole: Role) => atLeast(role, "manager") && (role === "owner" || ROLE_LEVEL[role] > ROLE_LEVEL[targetRole]);

// GET /api/[slug]/absences?period=YYYY-MM[&uid=all|<uid>] — own entries; others / all: manager+.
export async function GET(req: NextRequest, { params }: Ctx) {
  const { slug } = await params;
  return handle("absences GET", { slug }, async () => {
    const access = await verifyCompanyRole(req, slug, "staff");
    if (isAccessError(access)) return accessFail(access);
    const { company, decoded, role } = access;
    const url = new URL(req.url);
    const key = url.searchParams.get("period") || periodContaining(Date.now()).key;
    if (!isPeriodKey(key)) return fail("invalid_period", 400);
    const uid = url.searchParams.get("uid") || decoded.uid;
    if (uid !== decoded.uid && !atLeast(role, "manager")) return fail("manager_required", 403);
    if (uid !== "all" && !isDocId(uid)) return fail("invalid_uid", 400);
    const period = periodFromKey(key);
    const byUid = await loadAbsences(company.id, period.start, period.end, uid === "all" ? undefined : [uid]);
    const absences = [...byUid.values()].flat().filter((a) => a.startAt >= period.start).sort((a, b) => a.startAt - b.startAt);
    return json({ period: key, absences });
  });
}

// POST /api/[slug]/absences — { uid, date, startTime, endTime, note?, overEntitlement? } or
// { uid, shiftId, note?, overEntitlement? } (manager+ for those below them). With shiftId the
// sick shift IS the planned shift: its day and times are read from the plan on the server, so
// the pay follows the shift the person was to work. A day past the employee's veikindaréttur
// answers 409 entitlement_exhausted until the manager sends overEntitlement: true; the record
// then says so.
export async function POST(req: NextRequest, { params }: Ctx) {
  const { slug } = await params;
  return handle("absences POST", { slug }, async () => {
    const access = await verifyCompanyRole(req, slug, "manager");
    if (isAccessError(access)) return accessFail(access);
    const { company, decoded, role } = access;
    const body = await readJsonObject(req);
    if (!body) return fail("invalid_body", 400);
    const { uid } = body;
    if (!isDocId(uid)) return fail("invalid_uid", 400);
    let { date, startTime, endTime } = body as { date?: unknown; startTime?: unknown; endTime?: unknown };
    let shiftId: string | null = null;
    if (body.shiftId !== undefined) {
      if (typeof body.shiftId !== "string") return fail("invalid_shift_id", 400);
      const shift = await resolveShift(company.id, body.shiftId); // 400 / 404 / 409 as HttpError
      if (shift.uid !== uid) return fail("shift_not_employee", 400);
      shiftId = body.shiftId;
      date = shift.date; startTime = shift.startTime; endTime = shift.endTime;
    }
    if (!isDate(date)) return fail("invalid_date", 400);
    if (date > tomorrow()) return fail("future_date", 400);
    if (!isTime(startTime) || !isTime(endTime)) return fail("invalid_time", 400);
    const note = cleanStr(body.note, 300);
    const span = absenceSpan(date, startTime, endTime);
    if (span.end - span.start > MAX_ABSENCE_HOURS * HOUR) return fail("too_long", 400);

    const target = await staffCol(company.id).doc(uid).get();
    if (!target.exists || target.data()!.status !== "approved") return fail("staff_not_found", 404);
    const targetRole: Role = isRole(target.data()!.role) ? target.data()!.role : "staff";
    if (!canActFor(role, targetRole)) return fail("forbidden", 403);
    await assertNotLocked(company.id, [periodContaining(span.start).key, periodContaining(span.end - 1).key]);

    // Not on top of another sick shift, and not on top of hours actually worked.
    const existing = (await loadAbsences(company.id, span.start, span.end, [uid])).get(uid) ?? [];
    if (existing.some((a) => spansOverlap({ start: a.startAt, end: a.endAt }, span))) return fail("absence_overlaps", 409);
    const shifts = await loadDayShifts(company.id, uid, date, { from: span.start, to: span.end });
    if (shifts.some((s) => spansOverlap({ start: s.inAt ?? s.outAt!, end: s.outAt ?? s.inAt! + 1 }, span))) return fail("overlaps_shift", 409);

    // gr. 8.1.7 — the sick days paid in the 12 months before count against the accrued
    // right. A new day past it is recorded only when the manager says so explicitly.
    const { entitlement: before, input } = await sickEntitlementFor(company.id, uid, date);
    const beyondEntitlement = before.ok && before.exhausted && !before.usedDates.includes(date);
    if (beyondEntitlement && body.overEntitlement !== true) return fail("entitlement_exhausted", 409, { entitlement: before });

    const ref = absencesCol(company.id).doc();
    const record = {
      uid, name: target.data()!.name || "", kind: "sick" as const, date, startTime, endTime, shiftId,
      startAt: Timestamp.fromMillis(span.start), endAt: Timestamp.fromMillis(span.end), note, beyondEntitlement, status: "active" as const,
      createdBy: decoded.uid, createdAt: FieldValue.serverTimestamp(), voidedBy: null, voidedAt: null, voidReason: null,
    };
    const batch = adminDb.batch();
    batch.set(ref, record);
    writeAudit({
      companyId: company.id, actorUid: decoded.uid, actorRole: role, action: "absence.create", targetType: "absence", targetId: ref.id, reason: note,
      before: null, after: { ...record, startAt: new Date(span.start).toISOString(), endAt: new Date(span.end).toISOString(), createdAt: null }, requestId: requestIdOf(req),
    }, batch);
    await batch.commit();
    const entitlement = sickEntitlementOn({ ...input, sickDates: [...input.sickDates, date] });
    return json({ id: ref.id, date, startTime, endTime, shiftId, hours: (span.end - span.start) / HOUR, beyondEntitlement, entitlement });
  });
}

// DELETE /api/[slug]/absences?id=<id>[&reason=…] — void a sick shift (same rule as recording one).
export async function DELETE(req: NextRequest, { params }: Ctx) {
  const { slug } = await params;
  return handle("absences DELETE", { slug }, async () => {
    const access = await verifyCompanyRole(req, slug, "manager");
    if (isAccessError(access)) return accessFail(access);
    const { company, decoded, role } = access;
    const url = new URL(req.url);
    const id = url.searchParams.get("id");
    if (!isDocId(id)) return fail("invalid_id", 400);
    const reason = cleanStr(url.searchParams.get("reason"), 300);
    const ref = absencesCol(company.id).doc(id);
    const snap = await ref.get();
    if (!snap.exists) return fail("not_found", 404);
    const a = absenceFromDoc(snap.id, snap.data()!);
    if (a.status === "void") return json({ id, status: "void" });
    const target = await staffCol(company.id).doc(a.uid).get();
    const targetRole: Role = target.exists && isRole(target.data()!.role) ? target.data()!.role : "staff";
    if (!canActFor(role, targetRole)) return fail("forbidden", 403);
    await assertNotLocked(company.id, [periodContaining(a.startAt).key, periodContaining(a.endAt - 1).key]);
    const batch = adminDb.batch();
    batch.update(ref, { status: "void", voidedBy: decoded.uid, voidedAt: new Date().toISOString(), voidReason: reason || null });
    writeAudit({
      companyId: company.id, actorUid: decoded.uid, actorRole: role, action: "absence.void", targetType: "absence", targetId: id, reason,
      before: a, after: { ...a, status: "void" }, requestId: requestIdOf(req),
    }, batch);
    await batch.commit();
    return json({ id, status: "void" });
  });
}
