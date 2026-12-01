import { createHash, timingSafeEqual } from "crypto";
import { NextRequest } from "next/server";
import { fail, handle, json } from "@/lib/server/http";
import { runReminderTick } from "@/lib/server/reminder-service";

// The reminder job. Called every few minutes by Vercel Cron (vercel.json), which
// sends `Authorization: Bearer <CRON_SECRET>`; any other scheduler can call it
// the same way. Without CRON_SECRET the job refuses to run.

export const maxDuration = 60;

const digest = (s: string) => createHash("sha256").update(s).digest();

function authorized(req: NextRequest, secret: string): boolean {
  const header = req.headers.get("authorization") ?? "";
  const given = header.startsWith("Bearer ") ? header.slice(7) : req.headers.get("x-cron-secret") ?? "";
  return given.length > 0 && timingSafeEqual(digest(given), digest(secret));
}

export async function GET(req: NextRequest) {
  return handle("cron reminders", {}, async () => {
    const secret = process.env.CRON_SECRET;
    if (!secret) return fail("cron_not_configured", 503);
    if (!authorized(req, secret)) return fail("unauthorized", 401);
    return json(await runReminderTick());
  });
}

export const POST = GET;
