import { NextRequest } from "next/server";
import { atLeast, isAccessError, verifyCompanyRole } from "@/lib/auth";
import { pairPunches } from "@/lib/payroll/punches";
import { loadAbsences } from "@/lib/server/absences-store";
import { accessFail, fail, handle, json } from "@/lib/server/http";
import { loadPunches } from "@/lib/server/payroll-service";
import { staffCol } from "@/lib/server/refs";
import { isDateRange } from "@/lib/validation";

// GET /api/[slug]/attendance?from=YYYY-MM-DD&to=YYYY-MM-DD — viðvera: the shifts actually
// clocked (paired punches) and the sick shifts in a date range, times only, no pay.
// Everyone sees their own; a manager+ sees the whole team's (they correct the shifts of
// those below them, so they may see them). Pay stays in the timesheets (admin+).
type Ctx = { params: Promise<{ slug: string }> };
const DAY = 86_400_000;
const MAX_RANGE_DAYS = 62;

export async function GET(req: NextRequest, { params }: Ctx) {
  const { slug } = await params;
  return handle("attendance GET", { slug }, async () => {
    const access = await verifyCompanyRole(req, slug, "staff");
    if (isAccessError(access)) return accessFail(access);
    const { company, decoded, role } = access;
    const url = new URL(req.url);
    const from = url.searchParams.get("from") || new Date().toISOString().slice(0, 10);
    const to = url.searchParams.get("to") || from;
    if (!isDateRange(from, to, MAX_RANGE_DAYS)) return fail("invalid_range", 400);
    const fromMs = Date.parse(`${from}T00:00:00Z`);
    const toMs = Date.parse(`${to}T00:00:00Z`) + DAY; // exclusive
    const uids = atLeast(role, "manager") ? undefined : [decoded.uid];
    const now = Date.now();

    const [staffSnap, punches, absences] = await Promise.all([
      staffCol(company.id).get(),
      loadPunches(company.id, fromMs - DAY, toMs + DAY, uids),
      loadAbsences(company.id, fromMs, toMs, uids),
    ]);
    const names = new Map(staffSnap.docs.map((d) => [d.id, (d.data().name as string) || ""]));
    const shifts = [];
    for (const [uid, ps] of punches) {
      for (const s of pairPunches(ps, now).shifts) {
        if (s.start < fromMs || s.start >= toMs) continue; // a shift belongs to the day it started
        shifts.push({ uid, name: names.get(uid) ?? "", date: new Date(s.start).toISOString().slice(0, 10), start: new Date(s.start).toISOString(), end: new Date(s.end).toISOString(), open: s.open, punchIds: s.punchIds });
      }
    }
    shifts.sort((a, b) => a.start.localeCompare(b.start) || a.name.localeCompare(b.name, "is"));
    const sick = [...absences.values()].flat().filter((a) => a.startAt >= fromMs && a.startAt < toMs).map((a) => ({
      id: a.id, uid: a.uid, name: a.name || names.get(a.uid) || "", date: a.date, startTime: a.startTime, endTime: a.endTime,
      start: new Date(a.startAt).toISOString(), end: new Date(a.endAt).toISOString(), note: a.note, shiftId: a.shiftId, beyondEntitlement: a.beyondEntitlement,
    })).sort((a, b) => a.start.localeCompare(b.start));
    return json({ from, to, shifts, absences: sick, myRole: role });
  });
}
