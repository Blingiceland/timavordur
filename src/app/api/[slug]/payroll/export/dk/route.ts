import { NextRequest } from "next/server";
import { isAccessError, verifyCompanyRole } from "@/lib/auth";
import { requestIdOf, writeAudit } from "@/lib/audit";
import { buildDkCsv, encodeDkCsv, type DkEncoding, type DkWageItems } from "@/lib/payroll/dk-csv";
import { summarizeLines } from "@/lib/payroll/hours-summary";
import { isPeriodKey } from "@/lib/payroll/punches";
import { isActiveEntry } from "@/lib/skriftir";
import { accessFail, fail, handle } from "@/lib/server/http";
import { readPeriod } from "@/lib/server/payroll-service";
import { loadPeriodEntries } from "@/lib/server/skriftir-store";

// GET /api/[slug]/payroll/export/dk?period=YYYY-MM[&draft=1][&force=1][&enc=utf8|ansi] (admin+)
// The import file for dk Laun: one row per employee, one column per launaliður
// (the company's dkWageItems mapping). Like the CSV export, only a LOCKED period
// unless draft=1. Rows without a launaliðanúmer and people without a kennitala
// are reported with 409 dk_export_incomplete until the caller says force=1.
export async function GET(req: NextRequest, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  return handle("payroll export dk", { slug }, async () => {
    const access = await verifyCompanyRole(req, slug, "admin");
    if (isAccessError(access)) return accessFail(access);
    const url = new URL(req.url);
    const key = url.searchParams.get("period");
    const draft = url.searchParams.get("draft") === "1";
    const force = url.searchParams.get("force") === "1";
    const enc: DkEncoding = url.searchParams.get("enc") === "ansi" ? "ansi" : "utf8";
    if (!isPeriodKey(key)) return fail("invalid_period", 400);
    const items: DkWageItems = (access.company.dkWageItems ?? {}) as DkWageItems;
    if (Object.keys(items).length === 0) return fail("dk_items_not_configured", 409);

    const [view, entries] = await Promise.all([readPeriod(access.company, key), loadPeriodEntries(access.company.id, key)]);
    if (view.status !== "locked" && !draft) return fail("period_not_locked", 409);
    const skriftir = new Map<string, number>();
    for (const e of entries) if (isActiveEntry(e)) skriftir.set(e.uid, (skriftir.get(e.uid) ?? 0) + e.amountCents);

    const result = buildDkCsv({
      items, department: access.company.dkDepartment ?? "",
      employees: view.employees.map((e) => ({ uid: e.uid, name: e.name, kennitala: e.kennitala, summary: summarizeLines(e.calc.lines), skriftirCents: skriftir.get(e.uid) ?? 0 })),
    });
    if ((result.unmapped.length > 0 || result.missingKennitala.length > 0) && !force) {
      return fail("dk_export_incomplete", 409, { unmapped: result.unmapped, missingKennitala: result.missingKennitala, columns: result.columns, rows: result.rows });
    }

    await writeAudit({
      companyId: access.company.id, actorUid: access.decoded.uid, actorRole: access.role, action: "payroll.export.dk",
      targetType: "payrollPeriod", targetId: key,
      after: { status: view.status, rows: result.rows, columns: result.columns, enc, forced: force, unmapped: result.unmapped.map((u) => u.key), missingKennitala: result.missingKennitala.length },
      requestId: requestIdOf(req),
    });
    const name = `dk_${access.company.slug}_${key}${view.status === "locked" ? "" : "_DROG"}.csv`;
    return new Response(encodeDkCsv(result.csv, enc), {
      headers: {
        "Content-Type": enc === "ansi" ? "text/csv; charset=windows-1252" : "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="${name}"`,
        "Cache-Control": "no-store",
        "X-Dk-Rows": String(result.rows),
      },
    });
  });
}
