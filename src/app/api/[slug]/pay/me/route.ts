import { NextRequest } from "next/server";
import { isAccessError, verifyCompanyRole } from "@/lib/auth";
import { isPeriodKey, periodContaining } from "@/lib/payroll/punches";
import { issueText, orlofBpOf, payRows, projectPay } from "@/lib/payroll/pay-summary";
import { accessFail, fail, handle, json } from "@/lib/server/http";
import { readPeriod } from "@/lib/server/payroll-service";
import { estimateShift, loadSchedule, shiftInterval } from "@/lib/server/schedule-service";
import { loadTermsByUid } from "@/lib/server/terms-store";

// GET /api/[slug]/pay/me?period=YYYY-MM — the caller's OWN pay for a period:
// gross so far (before tax) folded into payslip rows, holiday pay apart, and
// what the planned shifts still ahead in the period would add. Never anyone
// else's; the employer's cost figures are not included.

type Ctx = { params: Promise<{ slug: string }> };

export async function GET(req: NextRequest, { params }: Ctx) {
  const { slug } = await params;
  return handle("pay/me GET", { slug }, async () => {
    const access = await verifyCompanyRole(req, slug, "staff");
    if (isAccessError(access)) return accessFail(access);
    const { company, decoded } = access;
    const now = Date.now();
    const url = new URL(req.url);
    const key = url.searchParams.get("period") || periodContaining(now).key;
    if (!isPeriodKey(key)) return fail("invalid_period", 400);

    const view = await readPeriod(company, key, { uids: [decoded.uid] });
    const me = view.employees.find((e) => e.uid === decoded.uid);
    const lines = me?.calc.lines ?? [];
    const issues = (me?.calc.issues ?? []).map((i) => ({ code: i.code, severity: i.severity, textIs: issueText(i.code, "is"), textEn: issueText(i.code, "en") }));

    // Planned shifts from now to the end of the period, priced on their own dates.
    let projected = projectPay([]);
    if (now < view.period.end && !view.fromSnapshot) {
      const from = new Date(Math.max(now, view.period.start)).toISOString().slice(0, 10);
      const [shifts, terms] = await Promise.all([loadSchedule(company.id, from, view.period.endDateInclusive), loadTermsByUid(company.id, [decoded.uid])]);
      const mine = shifts.filter((s) => s.uid === decoded.uid && shiftInterval(s)[0] > now);
      projected = projectPay(mine.map((s) => estimateShift(s, terms.get(decoded.uid) ?? [], company.businessType ?? "bar")));
    }

    const unpriced = lines.some((l) => l.amountCents === null);
    return json({
      period: { key: view.key, startDate: view.period.startDate, endDateInclusive: view.period.endDateInclusive },
      periodStatus: view.status,
      fromSnapshot: view.fromSnapshot,
      status: me?.calc.status ?? "complete",
      hours: me?.calc.totals.hours ?? 0,
      absenceHours: me?.calc.totals.absenceHours ?? 0,
      grossCents: me && !unpriced ? me.calc.totals.grossCents : me ? null : 0,
      orlofCents: me && !unpriced ? me.calc.cost?.orlofCents ?? null : null,
      orlofBp: orlofBpOf(lines),
      rows: payRows(lines),
      issues,
      projected,
    });
  });
}
