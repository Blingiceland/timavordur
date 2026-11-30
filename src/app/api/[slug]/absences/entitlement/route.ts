import { NextRequest } from "next/server";
import { atLeast, isAccessError, verifyCompanyRole } from "@/lib/auth";
import { sickEntitlementFor } from "@/lib/server/sick-entitlement-service";
import { accessFail, fail, handle, json } from "@/lib/server/http";
import { isDate, isDocId } from "@/lib/validation";

// GET /api/[slug]/absences/entitlement?uid=<uid>&date=YYYY-MM-DD — veikindaréttur on a
// day (default today): the accrued days, those paid in the 12 months before, what is
// left. Everyone may see their own; someone else's needs a manager.
export async function GET(req: NextRequest, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  return handle("absences entitlement GET", { slug }, async () => {
    const access = await verifyCompanyRole(req, slug, "staff");
    if (isAccessError(access)) return accessFail(access);
    const { company, decoded, role } = access;
    const url = new URL(req.url);
    const uid = url.searchParams.get("uid") || decoded.uid;
    if (!isDocId(uid)) return fail("invalid_uid", 400);
    if (uid !== decoded.uid && !atLeast(role, "manager")) return fail("manager_required", 403);
    const date = url.searchParams.get("date") || new Date().toISOString().slice(0, 10);
    if (!isDate(date)) return fail("invalid_date", 400);
    const { entitlement } = await sickEntitlementFor(company.id, uid, date);
    return json({ uid, entitlement });
  });
}
