import { NextRequest } from "next/server";
import { FieldValue } from "firebase-admin/firestore";
import { adminDb } from "@/lib/firebase-admin";
import { isAccessError, verifyCompanyRole } from "@/lib/auth";
import { requestIdOf, writeAudit } from "@/lib/audit";
import { WAGE_CLASSES, type WageClass } from "@/lib/payroll/agreements";
import { bulkReason, minimumTermsFor, type BulkCandidate, type BulkDefaults, type BulkRow } from "@/lib/payroll/terms-bulk";
import { parseTermsInput } from "@/lib/payroll/terms-input";
import { accessFail, fail, handle, json } from "@/lib/server/http";
import { punchCol, staffCol, termsCol } from "@/lib/server/refs";
import { loadTermsByUid } from "@/lib/server/terms-store";
import { birthDateFromKennitala, cleanStr, isDate, isDocId, isEnum, isNumberIn, readJsonObject } from "@/lib/validation";

type Ctx = { params: Promise<{ slug: string }> };
const today = () => new Date().toISOString().slice(0, 10);
const MAX_ROWS = 200;

/** Approved employees with no employment terms at all, with the date of their first punch. */
async function candidates(companyId: string): Promise<BulkCandidate[]> {
  const [staffSnap, terms] = await Promise.all([staffCol(companyId).where("status", "==", "approved").get(), loadTermsByUid(companyId)]);
  const without = staffSnap.docs.filter((d) => !(terms.get(d.id) ?? []).some((t) => t.status !== "void"));
  const firsts = await Promise.all(without.map((d) => punchCol(companyId).where("uid", "==", d.id).orderBy("timestamp", "asc").limit(1).get()));
  return without
    .map((d, i) => ({
      uid: d.id, name: d.data().name || "", kennitala: d.data().ssn || null,
      firstPunchDate: firsts[i].empty ? null : firsts[i].docs[0].data().timestamp.toDate().toISOString().slice(0, 10),
    }))
    .sort((a, b) => a.name.localeCompare(b.name, "is"));
}

// GET /api/[slug]/terms/bulk — who has no terms yet, and the default reason text (admin+).
export async function GET(req: NextRequest, { params }: Ctx) {
  const { slug } = await params;
  return handle("terms/bulk GET", { slug }, async () => {
    const access = await verifyCompanyRole(req, slug, "admin");
    if (isAccessError(access)) return accessFail(access);
    const date = today();
    const list = await candidates(access.company.id);
    return json({
      date, reason: bulkReason(date),
      candidates: list.map((c) => ({ uid: c.uid, name: c.name, hasKennitala: !!c.kennitala, birthDate: birthDateFromKennitala(c.kennitala), firstPunchDate: c.firstPunchDate })),
    });
  });
}

// POST /api/[slug]/terms/bulk — record minimum terms for the chosen employees (admin+).
// Body: { wageClass, workingArrangement, employmentPercentage?, reason?, rows: [{ uid, wageClass?, employerStartDate? }] }.
// Anyone who already has terms is skipped: these are starting terms, never a change.
export async function POST(req: NextRequest, { params }: Ctx) {
  const { slug } = await params;
  return handle("terms/bulk POST", { slug }, async () => {
    const access = await verifyCompanyRole(req, slug, "admin");
    if (isAccessError(access)) return accessFail(access);
    const body = await readJsonObject(req);
    if (!body) return fail("invalid_body", 400);
    const date = today();
    const wageClass = WAGE_CLASSES.find((c) => c === body.wageClass);
    if (!wageClass) return fail("wageClass:6_or_7", 400);
    if (!isEnum(body.workingArrangement, ["shift", "casual", "day"] as const)) return fail("workingArrangement:required", 400);
    const pct = body.employmentPercentage === undefined || body.employmentPercentage === null ? 100 : body.employmentPercentage;
    if (!isNumberIn(pct, 1, 100)) return fail("employmentPercentage:1-100", 400);
    const reason = cleanStr(body.reason, 300) || bulkReason(date);
    if (!Array.isArray(body.rows) || body.rows.length === 0 || body.rows.length > MAX_ROWS) return fail("rows:1-200", 400);
    const rows: BulkRow[] = [];
    for (const r of body.rows as Record<string, unknown>[]) {
      if (!r || !isDocId(r.uid)) return fail("rows:invalid_uid", 400);
      const cls = r.wageClass === undefined || r.wageClass === null ? null : WAGE_CLASSES.find((c) => c === r.wageClass);
      if (cls === undefined) return fail("rows:wageClass:6_or_7", 400);
      const start = r.employerStartDate === undefined || r.employerStartDate === null || r.employerStartDate === "" ? null : r.employerStartDate;
      if (start !== null && !isDate(start)) return fail("rows:employerStartDate:invalid_date", 400);
      rows.push({ uid: r.uid, wageClass: cls as WageClass | null, employerStartDate: start });
    }
    const defaults: BulkDefaults = { wageClass, workingArrangement: body.workingArrangement, employmentPercentage: pct, reason };

    const byUid = new Map((await candidates(access.company.id)).map((c) => [c.uid, c]));
    const created: { uid: string; name: string; id: string; effectiveFrom: string; employerStartDate: string | null; wageClass: WageClass | null; birthDate: string | null }[] = [];
    const skipped: { uid: string; reason: string }[] = [];
    const batch = adminDb.batch();
    const requestId = requestIdOf(req);
    for (const row of rows) {
      const c = byUid.get(row.uid);
      if (!c) { skipped.push({ uid: row.uid, reason: "has_terms" }); continue; }
      byUid.delete(row.uid); // a uid listed twice is created once
      const parsed = parseTermsInput(minimumTermsFor(c, defaults, row, date) as unknown as Record<string, unknown>);
      if (!parsed.ok) { skipped.push({ uid: row.uid, reason: parsed.errors.join(",") }); continue; }
      const v = parsed.value;
      const ref = termsCol(access.company.id).doc();
      batch.set(ref, { ...v, status: "active", recordedAt: FieldValue.serverTimestamp(), recordedBy: access.decoded.uid, legacy: null });
      writeAudit({
        companyId: access.company.id, actorUid: access.decoded.uid, actorRole: access.role, action: "terms.create",
        targetType: "employmentTerms", targetId: ref.id, reason: v.reason, before: null, after: { ...v, id: ref.id }, requestId,
        versions: { supersedes: null, bulk: true },
      }, batch);
      created.push({ uid: c.uid, name: c.name, id: ref.id, effectiveFrom: v.effectiveFrom, employerStartDate: v.employerStartDate, wageClass: v.wageClass, birthDate: v.birthDate });
    }
    if (created.length) await batch.commit();
    return json({ created, skipped });
  });
}
