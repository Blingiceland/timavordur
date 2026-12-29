import { NextRequest } from "next/server";
import { isAccessError, verifyCompanyRole } from "@/lib/auth";
import { requestIdOf, writeAudit } from "@/lib/audit";
import { isPeriodKey } from "@/lib/payroll/punches";
import { buildPayrollXlsx, xlsxFileName } from "@/lib/payroll/xlsx-export";
import { accessFail, fail, handle } from "@/lib/server/http";
import { readPeriod } from "@/lib/server/payroll-service";

// GET /api/[slug]/payroll/export/xlsx?period=YYYY-MM[&draft=1] (admin+)
// The bookkeeper's Excel workbook (sheets „Samantekt“ and „Vaktir“). Like the CSV:
// only a LOCKED period (from its snapshot) unless draft=1, and a draft is labelled so.
export async function GET(req: NextRequest, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  return handle("payroll export xlsx", { slug }, async () => {
    const access = await verifyCompanyRole(req, slug, "admin");
    if (isAccessError(access)) return accessFail(access);
    const url = new URL(req.url);
    const key = url.searchParams.get("period");
    const draft = url.searchParams.get("draft") === "1";
    if (!isPeriodKey(key)) return fail("invalid_period", 400);
    const view = await readPeriod(access.company, key);
    if (view.status !== "locked" && !draft) return fail("period_not_locked", 409);

    const status = view.status === "locked" ? "locked" : "draft";
    const employees = view.employees.filter((e) => e.calc.lines.length > 0);
    const bytes = await buildPayrollXlsx({ companyName: access.company.name, periodKey: key, status, lockedAt: view.lockedAt }, employees);
    await writeAudit({
      companyId: access.company.id, actorUid: access.decoded.uid, actorRole: access.role, action: "payroll.export",
      targetType: "payrollPeriod", targetId: key, after: { format: "xlsx", status: view.status, employees: employees.length }, requestId: requestIdOf(req),
    });
    const name = xlsxFileName(access.company.name, key, status);
    return new Response(bytes, {
      headers: {
        "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": `attachment; filename="${name}"`,
        "Cache-Control": "no-store",
      },
    });
  });
}
