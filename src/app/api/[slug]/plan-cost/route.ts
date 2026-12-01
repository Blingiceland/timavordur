import { NextRequest } from "next/server";
import { isAccessError, verifyCompanyRole } from "@/lib/auth";
import { accessFail, fail, handle, json } from "@/lib/server/http";
import { planCostRange } from "@/lib/server/plan-cost-service";
import { isDateRange } from "@/lib/validation";

// GET /api/[slug]/plan-cost?from&to — labour cost of the range, planned and
// actual, per day and per person. Pay figures for everyone: admin and owner only
// (a manager sees attendance, not pay).

type Ctx = { params: Promise<{ slug: string }> };
const MAX_RANGE_DAYS = 35;

export async function GET(req: NextRequest, { params }: Ctx) {
  const { slug } = await params;
  return handle("plan-cost GET", { slug }, async () => {
    const access = await verifyCompanyRole(req, slug, "admin");
    if (isAccessError(access)) return accessFail(access);
    const url = new URL(req.url);
    const from = url.searchParams.get("from");
    const to = url.searchParams.get("to") ?? from;
    if (!isDateRange(from, to, MAX_RANGE_DAYS)) return fail("invalid_range", 400);
    return json(await planCostRange(access.company, from as string, to as string));
  });
}
