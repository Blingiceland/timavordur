import { NextRequest } from "next/server";
import { FieldValue } from "firebase-admin/firestore";
import { adminDb } from "@/lib/firebase-admin";
import { isAccessError, verifyCompanyRole } from "@/lib/auth";
import { requestIdOf, writeAudit } from "@/lib/audit";
import { canClaim, type ShiftLite } from "@/lib/open-shifts";
import { accessFail, fail, handle, HttpError, json } from "@/lib/server/http";
import { pushToStaff } from "@/lib/server/notify";
import { shiftsCol } from "@/lib/server/refs";
import { addDays, loadSchedule } from "@/lib/server/schedule-service";
import { isDocId, readJsonObject } from "@/lib/validation";

// POST /api/[slug]/schedule/claim { shiftId } — take an open shift. First come,
// first served: the assignment happens in a transaction, so a second person gets
// 409 shift_taken. The rule (not started, no overlap, break or proper rest to
// the person's other shifts) is canClaim in lib/open-shifts.ts. Managers hear.

type Ctx = { params: Promise<{ slug: string }> };
const dm = (d: string) => `${Number(d.slice(8, 10))}.${Number(d.slice(5, 7))}.`;

export async function POST(req: NextRequest, { params }: Ctx) {
  const { slug } = await params;
  return handle("schedule claim", { slug }, async () => {
    const access = await verifyCompanyRole(req, slug, "staff");
    if (isAccessError(access)) return accessFail(access);
    const { company, decoded, staff, role } = access;
    const body = await readJsonObject(req);
    if (!body || !isDocId(body.shiftId)) return fail("shiftId_required", 400);
    if (body.shiftId.startsWith("tmpl_")) return fail("shift_not_claimable", 400);
    const ref = shiftsCol(company.id).doc(body.shiftId);
    const first = await ref.get();
    if (!first.exists) return fail("shift_not_found", 404);
    const date = first.data()!.date as string;
    // The person's own plan around the shift (templates included), outside the transaction.
    const mine = (await loadSchedule(company.id, addDays(date, -1), addDays(date, 1))).filter((s) => s.uid === decoded.uid);
    const now = Date.now();

    const shift = await adminDb.runTransaction(async (tx) => {
      const snap = await tx.get(ref);
      if (!snap.exists) throw new HttpError(404, "shift_not_found");
      const d = snap.data()!;
      const lite: ShiftLite = { id: snap.id, uid: d.uid ?? "", date: d.date, startTime: d.startTime, endTime: d.endTime, status: d.status ?? "scheduled" };
      if (lite.uid !== "" && lite.status !== "open") throw new HttpError(409, "shift_taken", { by: d.name ?? "" });
      const check = canClaim({ shift: lite, mine, now });
      if (!check.ok) throw new HttpError(409, check.error, check.detail ? { detail: check.detail } : {});
      tx.update(ref, { uid: decoded.uid, name: staff.name || "", status: "scheduled", claimedBy: decoded.uid, claimedAt: FieldValue.serverTimestamp(), updatedAt: FieldValue.serverTimestamp() });
      return lite;
    });

    await writeAudit({
      companyId: company.id, actorUid: decoded.uid, actorRole: role, action: "schedule.claim", targetType: "shift", targetId: ref.id,
      before: { uid: "", status: "open" }, after: { uid: decoded.uid, name: staff.name || "", date: shift.date, startTime: shift.startTime, endTime: shift.endTime }, requestId: requestIdOf(req),
    });
    void pushToStaff(company, {
      title: company.name, minRole: "manager", exceptUid: decoded.uid, tag: `claim_${ref.id}`,
      body: `${staff.name || "Starfsmaður"} greip lausu vaktina ${dm(shift.date)} ${shift.startTime}–${shift.endTime}.`,
      url: `/${company.slug}/schedule`,
    });
    return json({ ok: true, shift: { id: ref.id, date: shift.date, startTime: shift.startTime, endTime: shift.endTime } });
  });
}
