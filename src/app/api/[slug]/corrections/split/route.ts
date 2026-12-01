import { NextRequest } from "next/server";
import { FieldValue, Timestamp } from "firebase-admin/firestore";
import { adminDb } from "@/lib/firebase-admin";
import { ROLE_LEVEL, atLeast, isAccessError, verifyCompanyRole } from "@/lib/auth";
import { requestIdOf, writeAudit } from "@/lib/audit";
import { planBreak } from "@/lib/payroll/corrections";
import { shiftsOnDay } from "@/lib/payroll/punches";
import { isRole } from "@/lib/staff-policy";
import { applyCorrectionSteps, dayShiftJson, loadDayPunches } from "@/lib/server/correction-service";
import { accessFail, fail, handle, json } from "@/lib/server/http";
import { correctionsCol, staffCol } from "@/lib/server/refs";
import { cleanStr, isDate, isDocId, isTime, readJsonObject } from "@/lib/validation";
import type { Role } from "@/lib/types";

// POST /api/[slug]/corrections/split — Setja inn hlé: { uid, date, punchIds, breakStart, breakEnd, reason? }.
// An unpaid break inside a recorded shift splits it in two corrections applied together:
// in → break start (replacing the shift) and break end → out. Each part is then priced on
// its own windows and the break is not paid. Only a direct edit may split (a manager for
// those below them, the owner for anyone): a request cannot describe two shifts.
type Ctx = { params: Promise<{ slug: string }> };
const DAY = 86_400_000;
const HOUR = 3_600_000;
const hhmm = (ms: number) => new Date(ms).toISOString().slice(11, 16);

export async function POST(req: NextRequest, { params }: Ctx) {
  const { slug } = await params;
  return handle("corrections/split POST", { slug }, async () => {
    const access = await verifyCompanyRole(req, slug, "manager");
    if (isAccessError(access)) return accessFail(access);
    const { company, decoded, role } = access;
    const body = await readJsonObject(req);
    if (!body) return fail("invalid_body", 400);
    const { uid, date, punchIds, breakStart, breakEnd } = body;
    if (!isDocId(uid)) return fail("invalid_uid", 400);
    if (!isDate(date)) return fail("invalid_date", 400);
    if (!Array.isArray(punchIds) || punchIds.length === 0 || punchIds.length > 50 || !punchIds.every(isDocId)) return fail("invalid_replaces", 400);
    if (!isTime(breakStart) || !isTime(breakEnd)) return fail("invalid_break", 400);
    const reason = cleanStr(body.reason, 300);

    const target = await staffCol(company.id).doc(uid).get();
    if (!target.exists || target.data()!.status !== "approved") return fail("staff_not_found", 404);
    const name: string = target.data()!.name || "";
    const targetRole: Role = uid === decoded.uid ? role : isRole(target.data()!.role) ? target.data()!.role : "staff";
    const direct = atLeast(role, "manager") && (role === "owner" || ROLE_LEVEL[role] > ROLE_LEVEL[targetRole]);
    if (!direct) return fail("direct_required", 403);

    // The chosen shift: a whole closed shift of that day.
    const punches = await loadDayPunches(company.id, uid, date);
    const chosen = new Set(punchIds as string[]);
    const shift = shiftsOnDay(punches, date, undefined, Date.now()).find((s) => s.punchIds.some((id) => chosen.has(id)));
    if (!shift) return fail("replace_not_on_day", 400);
    if (shift.punchIds.length !== chosen.size || !shift.punchIds.every((id) => chosen.has(id))) return fail("replace_partial_shift", 400);
    const plan = planBreak({ shift, date, breakStart, breakEnd });
    if (!plan.ok) return fail(plan.error, 400);
    if (Date.now() - shift.inAt! > 62 * DAY) return fail("too_old", 400);

    const [ref1, ref2] = [correctionsCol(company.id).doc(), correctionsCol(company.id).doc()];
    const steps = [
      { correctionId: ref1.id, inAt: plan.first.inAt, outAt: plan.first.outAt, inTime: hhmm(plan.first.inAt), outTime: breakStart, replaces: shift.punchIds },
      { correctionId: ref2.id, inAt: plan.second.inAt, outAt: plan.second.outAt, inTime: breakEnd, outTime: hhmm(plan.second.outAt), replaces: [] as string[] },
    ];
    await adminDb.runTransaction(async (tx) => {
      const applied = await applyCorrectionSteps(tx, { companyId: company.id, uid, name, date, actorUid: decoded.uid }, steps);
      const nowIso = new Date().toISOString();
      [ref1, ref2].forEach((ref, i) => {
        const s = steps[i];
        tx.create(ref, {
          uid, name, date, inTime: s.inTime, outTime: s.outTime, inAt: Timestamp.fromMillis(s.inAt), outAt: Timestamp.fromMillis(s.outAt),
          reason, status: "approved", direct: true, replaced: applied[i].replacedIds, splitWith: i === 0 ? ref2.id : ref1.id,
          createdBy: decoded.uid, createdAt: FieldValue.serverTimestamp(), resolvedBy: decoded.uid, resolvedAt: nowIso,
        });
      });
      writeAudit({
        companyId: company.id, actorUid: decoded.uid, actorRole: role, action: "punch.correction.split", targetType: "correction", targetId: ref1.id, reason,
        before: { uid, date, shifts: [dayShiftJson(shift)] },
        after: { break: { start: breakStart, end: breakEnd }, corrections: [ref1.id, ref2.id], punches: applied.flatMap((a) => a.created) },
        requestId: requestIdOf(req),
      }, tx);
    });
    return json({
      ids: [ref1.id, ref2.id], applied: true,
      hours: { first: (plan.first.outAt - plan.first.inAt) / HOUR, second: (plan.second.outAt - plan.second.inAt) / HOUR, break: (plan.breakEndAt - plan.breakStartAt) / HOUR },
    });
  });
}
