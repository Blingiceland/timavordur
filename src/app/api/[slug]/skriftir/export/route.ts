import { NextRequest } from "next/server";
import { isAccessError, verifyCompanyRole } from "@/lib/auth";
import { requestIdOf, writeAudit } from "@/lib/audit";
import { isPeriodKey } from "@/lib/payroll/punches";
import { buildSkriftirCsv } from "@/lib/skriftir";
import { accessFail, fail, handle } from "@/lib/server/http";
import { staffCol } from "@/lib/server/refs";
import { loadPeriodEntries } from "@/lib/server/skriftir-store";

// GET /api/[slug]/skriftir/export?period=YYYY-MM — CSV of the period's standing
// entries with a total per employee, for the bookkeeper (admin+).
export async function GET(req: NextRequest, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  return handle("skriftir export", { slug }, async () => {
    const access = await verifyCompanyRole(req, slug, "admin");
    if (isAccessError(access)) return accessFail(access);
    const { company, decoded, role } = access;
    const key = new URL(req.url).searchParams.get("period");
    if (!isPeriodKey(key)) return fail("invalid_period", 400);

    const [entries, staffSnap] = await Promise.all([loadPeriodEntries(company.id, key), staffCol(company.id).get()]);
    const staff = new Map(staffSnap.docs.map((d) => [d.id, { name: d.data().name || "", kennitala: d.data().ssn || "" }]));
    const uids = [...new Set(entries.map((e) => e.uid))];
    const rows = uids.map((uid) => ({ uid, name: staff.get(uid)?.name || entries.find((e) => e.uid === uid)?.name || uid, kennitala: staff.get(uid)?.kennitala || "", entries: entries.filter((e) => e.uid === uid) }))
      .sort((a, b) => a.name.localeCompare(b.name, "is"));
    const csv = buildSkriftirCsv(key, rows);
    await writeAudit({ companyId: company.id, actorUid: decoded.uid, actorRole: role, action: "skriftir.export", targetType: "payrollPeriod", targetId: key, after: { employees: rows.length, entries: entries.length }, requestId: requestIdOf(req) });
    return new Response(csv, {
      headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="skriftir_${company.slug}_${key}.csv"`, "Cache-Control": "no-store" },
    });
  });
}
