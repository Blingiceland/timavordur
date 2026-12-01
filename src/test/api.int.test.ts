import { beforeEach, describe, expect, it } from "vitest";
import { adminDb } from "@/lib/firebase-admin";
import * as portal from "@/app/api/[slug]/portal/route";
import * as login from "@/app/api/[slug]/staff/login/route";
import * as signup from "@/app/api/[slug]/staff/signup/route";
import * as register from "@/app/api/[slug]/staff/register/route";
import * as schedule from "@/app/api/[slug]/schedule/route";
import * as templates from "@/app/api/[slug]/shift-templates/route";
import * as timesheets from "@/app/api/[slug]/timesheets/route";
import * as timesheetExport from "@/app/api/[slug]/timesheets/export/route";
import * as settings from "@/app/api/[slug]/admin/settings/route";
import * as corrections from "@/app/api/[slug]/corrections/route";
import * as swaps from "@/app/api/[slug]/swaps/route";
import * as payroll from "@/app/api/[slug]/payroll/route";
import * as exportRoute from "@/app/api/[slug]/payroll/export/route";
import * as skriftir from "@/app/api/[slug]/skriftir/route";
import * as skriftirExport from "@/app/api/[slug]/skriftir/export/route";
import * as preview from "@/app/api/[slug]/payroll/preview/route";
import * as terms from "@/app/api/[slug]/terms/route";
import * as bulkTerms from "@/app/api/[slug]/terms/bulk/route";
import * as absences from "@/app/api/[slug]/absences/route";
import * as entitlement from "@/app/api/[slug]/absences/entitlement/route";
import * as attendance from "@/app/api/[slug]/attendance/route";
import * as splitRoute from "@/app/api/[slug]/corrections/split/route";
import * as pushRoute from "@/app/api/[slug]/push/route";
import * as cronRoute from "@/app/api/cron/reminders/route";
import * as payMe from "@/app/api/[slug]/pay/me/route";
import * as planCost from "@/app/api/[slug]/plan-cost/route";
import * as dkExport from "@/app/api/[slug]/payroll/export/dk/route";
import * as claimRoute from "@/app/api/[slug]/schedule/claim/route";
import * as superCompany from "@/app/api/superadmin/company/route";
import { NextRequest } from "next/server";
import { Timestamp } from "firebase-admin/firestore";
import { runReminderTick } from "@/lib/server/reminder-service";
import { periodContaining, periodFromKey, shiftPeriodKey } from "@/lib/payroll/punches";
import { call, exchangeCustomToken, googleUser, key, resetEmulator, seedCompany, seedPunch, seedStaff, seedTerms } from "./emulator";

const A = "compA", B = "compB";
// The most recent pay period that has already ended, and dates inside it.
const LAST = shiftPeriodKey(periodContaining(Date.now()).key, -1);
const P = periodFromKey(LAST);
const dayIn = (n: number) => new Date(P.start + n * 86_400_000).toISOString().slice(0, 10);
const recent = new Date(Date.now() - 3 * 86_400_000).toISOString().slice(0, 10);
let owner: { uid: string; token: string };
let admin: { uid: string; token: string };
let manager: { uid: string; token: string };
let staff: { uid: string; token: string };
let outsider: { uid: string; token: string };

async function pinAccount(slug: string, companyId: string, username: string, pin = "4826", role = "staff", groupId = companyId) {
  const { hashPassword } = await import("@/lib/password");
  const { hash, salt } = hashPassword(pin);
  const uid = `pw_${username}`;
  await adminDb.doc(`tv_groups/${groupId}/pinAccounts/${uid}`).set({ uid, username, name: username, passwordHash: hash, passwordSalt: salt, pinVersion: 0 });
  await adminDb.doc(`tv_groups/${groupId}/usernames/${username}`).set({ uid });
  await seedStaff(companyId, uid, { username, authType: "password", role });
  const r = await call(login.POST, { slug, method: "POST", body: { username, password: pin } });
  return { uid, token: await exchangeCustomToken(r.body.token as string) };
}

/** New staff register with their Google account (the only self-registration). */
async function googleRegister(slug: string, email: string, body: Record<string, unknown>) {
  const g = await googleUser(email);
  const res = await call(register.POST, { slug, method: "POST", token: g.token, body });
  return { ...g, res };
}

/** The last PIN e-mailed to an address (emulator test mailbox). */
async function mailedPin(to: string) {
  const snap = await adminDb.collection("tv_test_mail").where("to", "==", to).get();
  const last = snap.docs.map((d) => d.data()).sort((a, b) => b.at.toMillis() - a.at.toMillis())[0];
  return { pin: /PIN: (\d{4})/.exec(last.text)![1], mail: last };
}

beforeEach(async () => {
  await resetEmulator();
  await seedCompany(A, "alpha");
  await seedCompany(B, "beta");
  owner = await googleUser("owner@a.is"); admin = await googleUser("admin@a.is"); manager = await googleUser("mgr@a.is");
  staff = await googleUser("staff@a.is"); outsider = await googleUser("b@b.is");
  await seedStaff(A, owner.uid, { role: "owner", email: "owner@a.is", authType: "google" });
  await seedStaff(A, admin.uid, { role: "admin", email: "admin@a.is", authType: "google" });
  await seedStaff(A, manager.uid, { role: "manager", email: "mgr@a.is", authType: "google" });
  await seedStaff(A, staff.uid, { role: "staff", email: "staff@a.is", authType: "google" });
  await seedStaff(B, outsider.uid, { role: "owner", email: "b@b.is", authType: "google" });
});

describe("tenant isolation and membership status", () => {
  it("a member of B gets no data from A", async () => {
    for (const [h, path] of [[schedule.GET, "schedule"], [timesheets.GET, "timesheets"], [templates.GET, "shift-templates"], [terms.GET, "terms"]] as const) {
      const r = await call(h, { slug: "alpha", path, token: outsider.token, query: "from=2026-03-01&to=2026-03-02" });
      expect(r.status, path).toBe(403);
      expect(r.body.error).toBe("not_registered");
    }
  });
  it("a PIN session from A is refused on B even with a same-uid doc", async () => {
    const pin = await pinAccount("alpha", A, "anna");
    await seedStaff(B, pin.uid, { role: "owner", authType: "password" });
    const r = await call(schedule.GET, { slug: "beta", path: "schedule", token: pin.token });
    expect(r.status).toBe(403);
    expect(r.body.error).toBe("wrong_tenant");
  });
  it("pending, rejected and status-less members are refused everywhere", async () => {
    for (const status of ["pending", "rejected", undefined]) {
      await adminDb.collection("tv_companies").doc(A).collection("staff").doc(staff.uid).set({ uid: staff.uid, role: "staff", ...(status ? { status } : {}) });
      const r1 = await call(schedule.GET, { slug: "alpha", path: "schedule", token: staff.token });
      const r2 = await call(portal.POST, { slug: "alpha", method: "POST", token: staff.token, body: { action: "in", idempotencyKey: key() } });
      expect(r1.status).toBe(403); expect(r2.status).toBe(403);
      expect(r1.body.error).toBe(status ?? "status_missing");
    }
  });
});

describe("role management", () => {
  it("rejects role injection through a profile update", async () => {
    const r = await call(portal.PATCH, { slug: "alpha", method: "PATCH", token: admin.token, body: { uid: staff.uid, action: "update", updates: { name: "X", role: "owner" } } });
    expect(r.status).toBe(400);
    const doc = await adminDb.collection("tv_companies").doc(A).collection("staff").doc(staff.uid).get();
    expect(doc.data()!.role).toBe("staff");
  });
  it("admin cannot create an owner or change roles; owner can", async () => {
    const put = await call(portal.PUT, { slug: "alpha", method: "PUT", token: admin.token, body: { username: "boss", password: "4826", role: "owner" } });
    expect(put.status).toBe(403);
    const sr = await call(portal.PATCH, { slug: "alpha", method: "PATCH", token: admin.token, body: { uid: staff.uid, action: "set-role", role: "manager" } });
    expect(sr.status).toBe(403);
    const ok = await call(portal.PATCH, { slug: "alpha", method: "PATCH", token: owner.token, body: { uid: staff.uid, action: "set-role", role: "manager" } });
    expect(ok.status).toBe(200);
  });
  it("admin cannot reset the PIN of, or delete, an owner/admin", async () => {
    const r1 = await call(portal.PATCH, { slug: "alpha", method: "PATCH", token: admin.token, body: { uid: owner.uid, action: "delete" } });
    const r2 = await call(portal.PATCH, { slug: "alpha", method: "PATCH", token: admin.token, body: { uid: owner.uid, action: "reset-pin", pin: "4826" } });
    expect(r1.status).toBe(403); expect(r2.status).toBe(403);
  });
  it("protects the last owner", async () => {
    const demote = await call(portal.PATCH, { slug: "alpha", method: "PATCH", token: owner.token, body: { uid: owner.uid, action: "set-role", role: "admin" } });
    const del = await call(portal.PATCH, { slug: "alpha", method: "PATCH", token: owner.token, body: { uid: owner.uid, action: "delete" } });
    expect(demote.status).toBe(409); expect(del.status).toBe(409);
  });
  it("a PIN account can never be given admin rights, and a stored admin role is capped", async () => {
    const pin = await pinAccount("alpha", A, "bjorn");
    const r = await call(portal.PATCH, { slug: "alpha", method: "PATCH", token: owner.token, body: { uid: pin.uid, action: "set-role", role: "admin" } });
    expect(r.status).toBe(400);
    await adminDb.collection("tv_companies").doc(A).collection("staff").doc(pin.uid).update({ role: "owner" }); // legacy data
    const s = await call(settings.PATCH, { slug: "alpha", method: "PATCH", token: pin.token, body: { businessType: "restaurant" } });
    expect(s.status).toBe(403);
  });
  it("settings are owner-only and validate the IP list", async () => {
    expect((await call(settings.PATCH, { slug: "alpha", method: "PATCH", token: admin.token, body: { businessType: "restaurant" } })).status).toBe(403);
    expect((await call(settings.PATCH, { slug: "alpha", method: "PATCH", token: owner.token, body: { ipRestriction: { enabled: true, allowedIPs: ["1.2.3"] } } })).status).toBe(400);
    expect((await call(settings.PATCH, { slug: "alpha", method: "PATCH", token: owner.token, body: { ipRestriction: { enabled: true, allowedIPs: [] } } })).status).toBe(400);
    expect((await call(settings.PATCH, { slug: "alpha", method: "PATCH", token: owner.token, body: { wageCategories: [] } })).status).toBe(400);
  });
  it("owner invite: verified Google email on adminEmails becomes owner once; removal demotes", async () => {
    await adminDb.collection("tv_companies").doc(A).update({ adminEmails: ["new@a.is"] });
    const nu = await googleUser("new@a.is");
    const r = await call(portal.GET, { slug: "alpha", token: nu.token });
    expect(r.body.role).toBe("owner");
    await adminDb.collection("tv_users").doc("su").set({ role: "superadmin" });
    // superadmin token: a google user whose uid we map
    const su = await googleUser("su@x.is");
    await adminDb.collection("tv_users").doc(su.uid).set({ role: "superadmin" });
    const { NextRequest } = await import("next/server");
    const req = new NextRequest("http://localhost/api/superadmin/company", { method: "PATCH", headers: { Authorization: `Bearer ${su.token}`, "Content-Type": "application/json" }, body: JSON.stringify({ slug: "alpha", removEmail: "new@a.is" }) });
    const res = await superCompany.PATCH(req);
    expect(res.status).toBe(200);
    const doc = await adminDb.collection("tv_companies").doc(A).collection("staff").doc(nu.uid).get();
    expect(doc.data()!.role).toBe("staff");
  });
});

describe("PIN login", () => {
  it("rate-limits failed attempts persistently and refuses even the right PIN while locked", async () => {
    await pinAccount("alpha", A, "gudrun", "4831");
    for (let i = 0; i < 4; i++) expect((await call(login.POST, { slug: "alpha", method: "POST", body: { username: "gudrun", password: "0000" } })).status).toBe(401);
    expect((await call(login.POST, { slug: "alpha", method: "POST", body: { username: "gudrun", password: "0000" } })).status).toBe(429);
    const right = await call(login.POST, { slug: "alpha", method: "POST", body: { username: "gudrun", password: "4831" } });
    expect(right.status).toBe(429);
    expect(right.headers.get("Retry-After")).toBeTruthy();
  });
  it("PIN reset revokes existing sessions", async () => {
    const pin = await pinAccount("alpha", A, "helgi", "5917");
    expect((await call(schedule.GET, { slug: "alpha", path: "schedule", token: pin.token })).status).toBe(200);
    expect((await call(portal.PATCH, { slug: "alpha", method: "PATCH", token: admin.token, body: { uid: pin.uid, action: "reset-pin", pin: "6284" } })).status).toBe(200);
    const after = await call(schedule.GET, { slug: "alpha", path: "schedule", token: pin.token });
    expect(after.status).toBe(401);
    expect(["session_revoked", "unauthorized"]).toContain(after.body.error);
  });
  it("bumping pinVersion alone invalidates the session (no refresh-token revocation needed)", async () => {
    const pin = await pinAccount("alpha", A, "ingi", "5917");
    await adminDb.doc(`tv_groups/${A}/pinAccounts/${pin.uid}`).update({ pinVersion: 1 });
    const r = await call(schedule.GET, { slug: "alpha", path: "schedule", token: pin.token });
    expect(r.status).toBe(401);
    expect(r.body.error).toBe("session_revoked");
  });
  it("sign-up without Google is gone", async () => {
    const r = await call(signup.POST, { slug: "alpha", method: "POST", body: { username: "sama", email: "sama@x.is", name: "Sama" } });
    expect(r.status).toBe(410);
    expect(r.body.error).toBe("google_signup_required");
  });
  it("registration is always staff + pending and usernames are unique under concurrency", async () => {
    const rs = await Promise.all([1, 2, 3].map((i) => googleRegister("alpha", `sama${i}@x.is`, { username: "sama", name: "Sama" })));
    expect(rs.filter((r) => r.res.status === 200)).toHaveLength(1);
    expect(rs.filter((r) => r.res.status === 409).every((r) => r.res.body.error === "username_taken")).toBe(true);
    const docs = await adminDb.collection("tv_companies").doc(A).collection("staff").where("username", "==", "sama").get();
    expect(docs.size).toBe(1);
    expect(docs.docs[0].data()).toMatchObject({ role: "staff", status: "pending" });
  });
  it("Google self-registration cannot set role or status", async () => {
    const g = await googleUser("reg@a.is");
    const r = await call(register.POST, { slug: "alpha", method: "POST", token: g.token, body: { username: "reg", name: "Reg", role: "owner" } });
    expect(r.status).toBe(400);
    const noUser = await call(register.POST, { slug: "alpha", method: "POST", token: g.token, body: { name: "Reg" } });
    expect(noUser.body.error).toBe("invalid_username");
  });
  it("only a Google account can register; a PIN session cannot", async () => {
    const pin = await pinAccount("alpha", A, "pinni");
    await adminDb.doc(`tv_companies/${A}/staff/${pin.uid}`).delete();
    const r = await call(register.POST, { slug: "alpha", method: "POST", token: pin.token, body: { username: "pinni2", name: "P" } });
    expect(r.status).toBeGreaterThanOrEqual(400);
  });
  it("a Google owner signing in with their PIN is capped at manager", async () => {
    const { hashPassword } = await import("@/lib/password");
    const { hash, salt } = hashPassword("4826");
    await adminDb.doc(`tv_groups/${A}/pinAccounts/${owner.uid}`).set({ uid: owner.uid, username: "adminpin", name: "A", passwordHash: hash, passwordSalt: salt, pinVersion: 0 });
    await adminDb.doc(`tv_groups/${A}/usernames/adminpin`).set({ uid: owner.uid });
    const l = await call(login.POST, { slug: "alpha", method: "POST", body: { username: "adminpin", password: "4826" } });
    expect(l.status).toBe(200);
    const token = await exchangeCustomToken(l.body.token as string);
    expect((await call(settings.PATCH, { slug: "alpha", method: "PATCH", token, body: { businessType: "restaurant" } })).status).toBe(403);
    expect((await call(settings.PATCH, { slug: "alpha", method: "PATCH", token: owner.token, body: { businessType: "restaurant" } })).status).toBe(200);
  });
});

describe("wage data is filtered on the server", () => {
  it("staff see no pay estimates for colleagues; managers do; templates carry no rates", async () => {
    await seedTerms(A, staff.uid); await seedTerms(A, manager.uid);
    await adminDb.collection("tv_companies").doc(A).collection("shifts").add({ uid: manager.uid, name: "m", date: "2026-03-26", startTime: "18:00", endTime: "02:00", status: "scheduled" });
    await adminDb.collection("tv_companies").doc(A).collection("shifts").add({ uid: staff.uid, name: "s", date: "2026-03-26", startTime: "10:00", endTime: "14:00", status: "scheduled" });
    await adminDb.collection("tv_companies").doc(A).collection("shiftTemplates").add({ uid: manager.uid, name: "m", daysOfWeek: [1], startTime: "08:00", endTime: "16:00", active: true, hourlyRate: 9999, wageEstimate: 1 });
    const s = await call(schedule.GET, { slug: "alpha", path: "schedule", token: staff.token, query: "from=2026-03-26&to=2026-03-26" });
    const shifts = s.body.shifts as Record<string, unknown>[];
    expect(shifts.find((x) => x.uid === manager.uid)!.estimate).toBeUndefined();
    expect(shifts.find((x) => x.uid === staff.uid)!.estimate).toBeDefined();
    const m = await call(schedule.GET, { slug: "alpha", path: "schedule", token: manager.token, query: "from=2026-03-26&to=2026-03-26" });
    expect((m.body.shifts as Record<string, unknown>[]).every((x) => x.estimate)).toBe(true);
    const t = await call(templates.GET, { slug: "alpha", path: "shift-templates", token: staff.token });
    expect(t.text).not.toContain("9999");
    expect(t.text).not.toContain("hourlyRate");
  });
  it("staff cannot read colleagues' timesheets or terms; managers cannot read pay either", async () => {
    expect((await call(timesheets.GET, { slug: "alpha", path: "timesheets", token: staff.token, query: "uid=all" })).status).toBe(403);
    expect((await call(timesheets.GET, { slug: "alpha", path: "timesheets", token: manager.token, query: `uid=${staff.uid}` })).status).toBe(403);
    expect((await call(terms.GET, { slug: "alpha", path: "terms", token: staff.token, query: `uid=${manager.uid}` })).status).toBe(403);
  });
});

describe("punching", () => {
  it("concurrent punches with different keys create exactly one punch", async () => {
    const rs = await Promise.all(Array.from({ length: 5 }, () => call(portal.POST, { slug: "alpha", method: "POST", token: staff.token, body: { action: "in", idempotencyKey: key() } })));
    expect(rs.filter((r) => r.status === 200)).toHaveLength(1);
    expect(rs.filter((r) => r.status === 409)).toHaveLength(4); // already_punched_in or concurrent_request
    const n = await adminDb.collection("tv_companies").doc(A).collection("punchRecords").where("uid", "==", staff.uid).get();
    expect(n.size).toBe(1);
  });
  it("a resent request (same key) returns the first result and never flips direction", async () => {
    const k = key();
    const a = await call(portal.POST, { slug: "alpha", method: "POST", token: staff.token, body: { action: "in", idempotencyKey: k } });
    const b = await call(portal.POST, { slug: "alpha", method: "POST", token: staff.token, body: { action: "in", idempotencyKey: k } });
    expect(a.status).toBe(200); expect(b.status).toBe(200);
    expect(b.body.punchId).toBe(a.body.punchId);
    expect(b.body.replay).toBe(true);
    const out = await call(portal.POST, { slug: "alpha", method: "POST", token: staff.token, body: { action: "in", idempotencyKey: key() } });
    expect(out.status).toBe(409);
    expect(out.body.error).toBe("already_punched_in");
  });
  it("requires an explicit action", async () => {
    expect((await call(portal.POST, { slug: "alpha", method: "POST", token: staff.token, body: {} })).status).toBe(400);
  });
  it("IP restriction: allowed CIDR passes, other address and unknown address are refused", async () => {
    await adminDb.collection("tv_companies").doc(A).update({ ipRestriction: { enabled: true, allowedIPs: ["203.0.113.0/24", "2001:db8::/32"] } });
    const bad = await call(portal.POST, { slug: "alpha", method: "POST", token: staff.token, headers: { "x-forwarded-for": "203.0.11.5" }, body: { action: "in", idempotencyKey: key() } });
    expect(bad.status).toBe(403); expect(bad.body.error).toBe("ip_restricted");
    const none = await call(portal.POST, { slug: "alpha", method: "POST", token: staff.token, body: { action: "in", idempotencyKey: key() } });
    expect(none.body.error).toBe("client_ip_unknown");
    const v6 = await call(portal.POST, { slug: "alpha", method: "POST", token: staff.token, headers: { "x-forwarded-for": "2001:db8::42" }, body: { action: "in", idempotencyKey: key() } });
    expect(v6.status).toBe(200);
  });
});

describe("corrections and swaps", () => {
  it("two simultaneous approvals create the punches once", async () => {
    const c = await call(corrections.POST, { slug: "alpha", method: "POST", token: staff.token, body: { date: recent, inTime: "18:00", outTime: "23:00", reason: "gleymdi" } });
    expect(c.status).toBe(200);
    const rs = await Promise.all([owner, manager].map((u) => call(corrections.PATCH, { slug: "alpha", method: "PATCH", token: u.token, body: { id: c.body.id, action: "approve" } })));
    expect(rs.map((r) => r.status).sort()).toEqual([200, 409]);
    const n = await adminDb.collection("tv_companies").doc(A).collection("punchRecords").where("uid", "==", staff.uid).get();
    expect(n.size).toBe(2);
  });
  it("approval is refused when the punches changed after the request", async () => {
    const c = await call(corrections.POST, { slug: "alpha", method: "POST", token: staff.token, body: { date: recent, inTime: "18:00", outTime: "23:00", reason: "x" } });
    await seedPunch(A, staff.uid, "in", `${recent}T17:00:00Z`);
    const r = await call(corrections.PATCH, { slug: "alpha", method: "PATCH", token: manager.token, body: { id: c.body.id, action: "approve" } });
    expect(r.status).toBe(409); expect(r.body.error).toBe("punches_changed_since_request");
  });
  it("swap requests use server-side shifts and ownership", async () => {
    const future = new Date(Date.now() + 5 * 86_400_000).toISOString().slice(0, 10);
    const mine = await adminDb.collection("tv_companies").doc(A).collection("shifts").add({ uid: staff.uid, name: "s", date: future, startTime: "10:00", endTime: "14:00", status: "scheduled" });
    const theirs = await adminDb.collection("tv_companies").doc(A).collection("shifts").add({ uid: manager.uid, name: "m", date: future, startTime: "16:00", endTime: "20:00", status: "scheduled" });
    const steal = await call(swaps.POST, { slug: "alpha", method: "POST", token: staff.token, body: { type: "cover", fromShift: { id: theirs.id, uid: staff.uid, date: future, startTime: "00:00", endTime: "01:00" } } });
    expect(steal.status).toBe(403);
    const cover = await call(swaps.POST, { slug: "alpha", method: "POST", token: staff.token, body: { type: "cover", fromShiftId: mine.id } });
    expect(cover.status).toBe(200);
    expect((await call(swaps.PATCH, { slug: "alpha", method: "PATCH", token: admin.token, body: { id: cover.body.id, action: "claim" } })).status).toBe(200);
    // shift changed after the request → approval refused
    await mine.update({ startTime: "11:00" });
    const r = await call(swaps.PATCH, { slug: "alpha", method: "PATCH", token: owner.token, body: { id: cover.body.id, action: "approve" } });
    expect(r.status).toBe(409);
    await mine.update({ startTime: "10:00" });
    const rs = await Promise.all([owner, manager].map((u) => call(swaps.PATCH, { slug: "alpha", method: "PATCH", token: u.token, body: { id: cover.body.id, action: "approve" } })));
    expect(rs.map((x) => x.status).sort()).toEqual([200, 409]);
    expect((await mine.get()).data()!.uid).toBe(admin.uid);
  });
});

describe("corrections replace the day's recorded shift", () => {
  const dayAfter = new Date(Date.parse(recent) + 86_400_000).toISOString().slice(0, 10);
  const daysBefore = new Date(Date.parse(recent) - 2 * 86_400_000).toISOString().slice(0, 10);
  const punchCol = () => adminDb.collection("tv_companies").doc(A).collection("punchRecords");
  /** The punches that still count, as "type HH:MM". */
  const live = async (uid: string) =>
    (await punchCol().where("uid", "==", uid).get()).docs.filter((d) => !d.data().supersededBy).map((d) => `${d.data().type} ${d.data().displayTime}`).sort();
  const sheet = async (uid: string) => {
    const r = await call(timesheets.GET, { slug: "alpha", path: "timesheets", token: owner.token, query: `period=${periodContaining(Date.parse(recent)).key}&uid=${uid}` });
    const s = (r.body.summaries as { totalHours: number; issues: { code: string }[] }[])[0];
    return { hours: s?.totalHours ?? 0, punchIssues: (s?.issues ?? []).map((i) => i.code).filter((c) => c.startsWith("punch_")) };
  };
  const dayShifts = async (token: string, uid: string, date: string) =>
    call(corrections.GET, { slug: "alpha", path: "corrections", token, query: `uid=${uid}&date=${date}` });
  const edit = (token: string, body: Record<string, unknown>) => call(corrections.POST, { slug: "alpha", method: "POST", token, body });

  it("approving a request for a day with a forgotten clock-out replaces that shift", async () => {
    const forgotten = await seedPunch(A, staff.uid, "in", `${recent}T18:02:00Z`);
    const c = await edit(staff.token, { date: recent, inTime: "18:00", outTime: "23:00", reason: "gleymdi að stimpla út" });
    const list = await call(corrections.GET, { slug: "alpha", path: "corrections", token: manager.token });
    const pending = (list.body.corrections as { id: string; replaces: unknown }[]).find((x) => x.id === c.body.id)!;
    expect(pending.replaces).toEqual([{ punchIds: [forgotten], inAt: `${recent}T18:02:00.000Z`, outAt: null }]);
    const r = await call(corrections.PATCH, { slug: "alpha", method: "PATCH", token: manager.token, body: { id: c.body.id, action: "approve" } });
    expect(r.status).toBe(200);
    expect(await live(staff.uid)).toEqual(["in 18:00", "out 23:00"]);
    expect(await sheet(staff.uid)).toEqual({ hours: 5, punchIssues: [] });
    expect((await punchCol().doc(forgotten).get()).data()!.supersededBy).toBe(c.body.id);
  });

  it("the approver can keep the day's shift and add the request as a second shift", async () => {
    await seedPunch(A, staff.uid, "in", `${recent}T10:00:00Z`);
    await seedPunch(A, staff.uid, "out", `${recent}T14:00:00Z`);
    const c = await edit(staff.token, { date: recent, inTime: "18:00", outTime: "23:00", reason: "seinni vakt" });
    const r = await call(corrections.PATCH, { slug: "alpha", method: "PATCH", token: manager.token, body: { id: c.body.id, action: "approve", replaces: [] } });
    expect(r.status).toBe(200);
    expect(await live(staff.uid)).toEqual(["in 10:00", "in 18:00", "out 14:00", "out 23:00"]);
    expect(await sheet(staff.uid)).toEqual({ hours: 9, punchIssues: [] });
  });

  it("a manager fixes another employee's double-recorded day directly", async () => {
    await seedPunch(A, staff.uid, "in", `${recent}T17:02:00Z`);
    await seedPunch(A, staff.uid, "out", `${recent}T23:58:00Z`);
    await seedPunch(A, staff.uid, "in", `${recent}T17:00:00Z`);
    await seedPunch(A, staff.uid, "out", `${dayAfter}T00:10:00Z`);
    expect((await sheet(staff.uid)).punchIssues.sort()).toEqual(["punch_missing_out", "punch_orphan_out"]);
    const day = await dayShifts(manager.token, staff.uid, recent);
    expect(day.status).toBe(200);
    const ids = (day.body.shifts as { punchIds: string[] }[]).flatMap((s) => s.punchIds);
    expect(ids).toHaveLength(4);

    const r = await edit(manager.token, { uid: staff.uid, date: recent, inTime: "17:00", outTime: "00:10", reason: "tvískráð", replaces: ids });
    expect(r.status).toBe(200);
    expect(r.body.applied).toBe(true);
    expect(await live(staff.uid)).toEqual(["in 17:00", "out 00:10"]);
    expect(await sheet(staff.uid)).toEqual({ hours: 7.17, punchIssues: [] });
    const corr = (await adminDb.collection("tv_companies").doc(A).collection("punchCorrections").doc(r.body.id as string).get()).data()!;
    expect(corr).toMatchObject({ uid: staff.uid, status: "approved", createdBy: manager.uid, resolvedBy: manager.uid });
    const audit = await adminDb.collection("tv_companies").doc(A).collection("auditLog").where("action", "==", "punch.correction.direct").get();
    expect(audit.docs.map((d) => d.data().actorUid)).toEqual([manager.uid]);
  });

  it("a manager removes an accidental punch-in and the employee can clock in again", async () => {
    const stray = await seedPunch(A, staff.uid, "in", `${recent}T12:00:00Z`);
    const r = await edit(manager.token, { uid: staff.uid, date: recent, replaces: [stray], reason: "stimplaði óvart" });
    expect(r.status).toBe(200);
    expect(await live(staff.uid)).toEqual([]);
    const punch = await call(portal.POST, { slug: "alpha", method: "POST", token: staff.token, body: { action: "in", idempotencyKey: key() } });
    expect(punch.status).toBe(200);
  });

  it("a manager's own shift is not edited directly: it becomes a request", async () => {
    const r = await edit(manager.token, { uid: manager.uid, date: recent, inTime: "18:00", outTime: "23:00", reason: "x" });
    expect(r.status).toBe(200);
    expect(r.body.applied).toBe(false);
    expect(await live(manager.uid)).toEqual([]);
    const own = await call(corrections.PATCH, { slug: "alpha", method: "PATCH", token: manager.token, body: { id: r.body.id, action: "approve" } });
    expect(own.body.error).toBe("cannot_approve_own");
  });

  it("staff cannot see or edit another employee's shifts", async () => {
    expect((await dayShifts(staff.token, manager.uid, recent)).status).toBe(403);
    const r = await edit(staff.token, { uid: manager.uid, date: recent, inTime: "18:00", outTime: "23:00", reason: "x" });
    expect(r.status).toBe(403);
    expect(r.body.error).toBe("manager_required");
  });

  it("only whole shifts of that employee's day can be replaced", async () => {
    const other = await seedPunch(A, staff.uid, "in", `${daysBefore}T18:00:00Z`);
    await seedPunch(A, staff.uid, "out", `${daysBefore}T23:00:00Z`);
    const half = await seedPunch(A, staff.uid, "in", `${recent}T18:00:00Z`);
    await seedPunch(A, staff.uid, "out", `${recent}T23:00:00Z`);
    const notToday = await edit(manager.token, { uid: staff.uid, date: recent, inTime: "18:00", outTime: "22:00", replaces: [other] });
    expect(notToday.status).toBe(400); expect(notToday.body.error).toBe("replace_not_on_day");
    const partial = await edit(manager.token, { uid: staff.uid, date: recent, inTime: "18:00", outTime: "22:00", replaces: [half] });
    expect(partial.status).toBe(400); expect(partial.body.error).toBe("replace_partial_shift");
    expect(await live(staff.uid)).toHaveLength(4);
  });

  it("an out time alone completes a forgotten clock-out, also after midnight", async () => {
    await seedPunch(A, staff.uid, "in", `${recent}T20:00:00Z`);
    const c = await edit(staff.token, { date: recent, outTime: "02:30", reason: "gleymdi að stimpla út" });
    expect(c.status).toBe(200);
    expect((await call(corrections.PATCH, { slug: "alpha", method: "PATCH", token: manager.token, body: { id: c.body.id, action: "approve" } })).status).toBe(200);
    expect(await live(staff.uid)).toEqual(["in 20:00", "out 02:30"]);
    expect(await sheet(staff.uid)).toEqual({ hours: 6.5, punchIssues: [] });
  });

  it("an in time alone moves the start and keeps the clock-out", async () => {
    await seedPunch(A, staff.uid, "in", `${recent}T19:00:00Z`);
    await seedPunch(A, staff.uid, "out", `${recent}T23:00:00Z`);
    const c = await edit(staff.token, { date: recent, inTime: "17:00", reason: "gleymdi að stimpla inn" });
    expect((await call(corrections.PATCH, { slug: "alpha", method: "PATCH", token: manager.token, body: { id: c.body.id, action: "approve" } })).status).toBe(200);
    expect(await live(staff.uid)).toEqual(["in 17:00", "out 23:00"]);
    expect(await sheet(staff.uid)).toEqual({ hours: 6, punchIssues: [] });
    const punch = await call(portal.POST, { slug: "alpha", method: "POST", token: staff.token, body: { action: "in", idempotencyKey: key() } });
    expect(punch.status).toBe(200);
  });

  it("a correction that would leave a punch without its pair is refused when it is sent", async () => {
    const r = await edit(staff.token, { date: recent, outTime: "23:30", reason: "x" });
    expect(r.status).toBe(409); expect(r.body.error).toBe("correction_overlaps");
  });

  it("the shift being worked right now is marked as such", async () => {
    const started = new Date(Date.now() - 10 * 60_000).toISOString();
    await seedPunch(A, staff.uid, "in", started);
    const day = await dayShifts(manager.token, staff.uid, started.slice(0, 10));
    expect(day.body.shifts).toEqual([{ punchIds: [expect.any(String)], inAt: new Date(Date.parse(started)).toISOString(), outAt: null, inProgress: true }]);
  });

  it("a manager's edit of the owner's shift becomes a request that manager cannot approve", async () => {
    const r = await edit(manager.token, { uid: owner.uid, date: recent, inTime: "18:00", outTime: "23:00", reason: "x" });
    expect(r.status).toBe(200);
    expect(r.body.applied).toBe(false);
    expect((await call(corrections.PATCH, { slug: "alpha", method: "PATCH", token: manager.token, body: { id: r.body.id, action: "approve" } })).body.error).toBe("cannot_approve_own");
    expect((await call(corrections.PATCH, { slug: "alpha", method: "PATCH", token: admin.token, body: { id: r.body.id, action: "approve" } })).status).toBe(200);
    expect(await live(owner.uid)).toEqual(["in 18:00", "out 23:00"]);
  });

  it("the owner edits their own shift directly", async () => {
    const r = await edit(owner.token, { uid: owner.uid, date: recent, inTime: "18:00", outTime: "23:00", reason: "x" });
    expect(r.body.applied).toBe(true);
    expect(await live(owner.uid)).toEqual(["in 18:00", "out 23:00"]);
  });

  it("a request cannot be approved after a manager changed that day directly", async () => {
    const stray = await seedPunch(A, staff.uid, "in", `${recent}T18:02:00Z`);
    const c = await edit(staff.token, { date: recent, inTime: "18:00", outTime: "23:00", reason: "x" });
    expect((await edit(manager.token, { uid: staff.uid, date: recent, replaces: [stray] })).status).toBe(200);
    const r = await call(corrections.PATCH, { slug: "alpha", method: "PATCH", token: owner.token, body: { id: c.body.id, action: "approve" } });
    expect(r.status).toBe(409); expect(r.body.error).toBe("punches_changed_since_request");
  });
  it("approving one day's request does not make the next day's request stale", async () => {
    // Someone who never clocked in files a request per shift; the manager approves them one by one.
    const fri = await edit(staff.token, { date: recent, inTime: "16:30", outTime: "03:15", reason: "x" });
    const sat = await edit(staff.token, { date: dayAfter, inTime: "16:00", outTime: "03:25", reason: "x" });
    expect((await call(corrections.PATCH, { slug: "alpha", method: "PATCH", token: manager.token, body: { id: fri.body.id, action: "approve" } })).status).toBe(200);
    const r = await call(corrections.PATCH, { slug: "alpha", method: "PATCH", token: manager.token, body: { id: sat.body.id, action: "approve" } });
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    const n = await adminDb.collection("tv_companies").doc(A).collection("punchRecords").where("uid", "==", staff.uid).get();
    expect(n.size).toBe(4);
  });
});

describe("skriftir — the staff bar tab", () => {
  const post = (token: string, body: Record<string, unknown>) => call(skriftir.POST, { slug: "alpha", method: "POST", token, body });
  const NOW_KEY = periodContaining(Date.now()).key;

  it("own entries are recorded, corrected the same day and summed; another person's need a manager", async () => {
    const a = await post(staff.token, { item: "Bjór", amountKr: 1200 });
    expect(a.status).toBe(200);
    expect((await post(staff.token, { item: "Bjór", amountKr: 1200, uid: manager.uid })).status).toBe(403);
    expect((await post(manager.token, { item: "Pizza", amountKr: 2490, uid: staff.uid })).status).toBe(200);
    expect((await post(staff.token, { item: "", amountKr: 100 })).status).toBe(400);
    expect((await post(staff.token, { item: "Kók", amountKr: 0 })).status).toBe(400);

    const fix = await call(skriftir.PATCH, { slug: "alpha", method: "PATCH", token: staff.token, body: { id: a.body.id, amountKr: 1500 } });
    expect(fix.status).toBe(200);
    expect((await call(skriftir.PATCH, { slug: "alpha", method: "PATCH", token: staff.token, body: { id: a.body.id, amountKr: 1 } })).status).toBe(409);

    const mine = await call(skriftir.GET, { slug: "alpha", path: "skriftir", token: staff.token });
    expect(mine.status).toBe(200);
    expect(mine.body.totals).toEqual([{ uid: staff.uid, name: expect.any(String), count: 2, amountCents: 399_000, amountKr: 3990 }]);
    expect((mine.body.entries as { supersededBy: string | null }[]).filter((e) => e.supersededBy)).toHaveLength(1);
    expect((await call(skriftir.GET, { slug: "alpha", path: "skriftir", token: staff.token, query: "uid=all" })).status).toBe(403);
    expect((await call(skriftir.GET, { slug: "alpha", path: "skriftir", token: manager.token, query: "uid=all" })).status).toBe(200);

    const gone = await call(skriftir.DELETE, { slug: "alpha", method: "DELETE", token: owner.token, body: { id: fix.body.id } });
    expect(gone.status).toBe(200);
    const csv = await call(skriftirExport.GET, { slug: "alpha", path: "skriftir/export", token: admin.token, query: `period=${NOW_KEY}` });
    expect(csv.status).toBe(200);
    expect(csv.text).toContain(";Pizza;2490,00;");
    expect(csv.text).toContain(";SAMTALS;2490,00;");
    expect((await call(skriftirExport.GET, { slug: "alpha", path: "skriftir/export", token: manager.token, query: `period=${NOW_KEY}` })).status).toBe(403);
  });

  it("nothing can be added to, corrected in or removed from a locked period", async () => {
    await adminDb.collection("tv_companies").doc(A).collection("payrollPeriods").doc(LAST).set({ status: "locked" });
    const r = await post(staff.token, { item: "Bjór", amountKr: 1200, date: dayIn(1) });
    expect(r.status).toBe(409); expect(r.body.error).toBe("period_locked");
  });
});

describe("schedule edits", () => {
  it("a manager moves a shift to another employee and changes its times; staff may not", async () => {
    const created = await call(schedule.POST, { slug: "alpha", method: "POST", token: manager.token, body: { uid: staff.uid, date: "2026-12-10", startTime: "16:00", endTime: "23:00", notes: "bar" } });
    expect(created.status).toBe(200);
    expect((await call(schedule.PATCH, { slug: "alpha", method: "PATCH", token: staff.token, body: { shiftId: created.body.id, startTime: "17:00" } })).status).toBe(403);
    expect((await call(schedule.PATCH, { slug: "alpha", method: "PATCH", token: manager.token, body: { shiftId: created.body.id, startTime: "17:00", endTime: "17:00" } })).status).toBe(400);
    const r = await call(schedule.PATCH, { slug: "alpha", method: "PATCH", token: manager.token, body: { shiftId: created.body.id, uid: manager.uid, startTime: "18:00", endTime: "02:00" } });
    expect(r.status).toBe(200);
    const list = await call(schedule.GET, { slug: "alpha", path: "schedule", token: manager.token, query: "from=2026-12-10&to=2026-12-10" });
    const sh = (list.body.shifts as { id: string; uid: string; startTime: string; endTime: string }[]).find((x) => x.id === created.body.id)!;
    expect([sh.uid, sh.startTime, sh.endTime]).toEqual([manager.uid, "18:00", "02:00"]);
  });
});

describe("birth date from kennitala", () => {
  it("a missing birth date is taken from the employee's kennitala when terms are recorded and shown", async () => {
    await adminDb.collection("tv_companies").doc(A).collection("staff").doc(staff.uid).update({ ssn: "1506902399" });
    const ok = await call(terms.POST, { slug: "alpha", method: "POST", token: admin.token, body: { uid: staff.uid, effectiveFrom: "2026-10-01", reason: "Samningur", workingArrangement: "shift", payType: "hourly", employmentPercentage: 100, wageClass: 6, employerStartDate: "2026-09-01" } });
    expect(ok.status).toBe(200);
    const doc = await adminDb.collection("tv_companies").doc(A).collection("employmentTerms").doc(String(ok.body.id)).get();
    expect(doc.data()!.birthDate).toBe("1990-06-15");
    const all = await call(terms.GET, { slug: "alpha", path: "terms", token: admin.token, query: "uid=all&date=2026-10-15" });
    const row = (all.body.employees as { uid: string; birthDateFromKennitala: string | null; current: { issues: string[] } }[]).find((e) => e.uid === staff.uid)!;
    expect(row.birthDateFromKennitala).toBe("1990-06-15");
    expect(row.current.issues).not.toContain("missing_birth_date");
  });
});

describe("minimum terms for a group", () => {
  it("lists approved staff without terms, records minimum terms for the chosen ones and skips anyone who has terms", async () => {
    await adminDb.collection("tv_companies").doc(A).collection("staff").doc(staff.uid).update({ ssn: "1506902399" });
    await seedPunch(A, staff.uid, "in", `${dayIn(2)}T18:00:00Z`); await seedPunch(A, staff.uid, "out", `${dayIn(3)}T01:00:00Z`);
    await seedTerms(A, admin.uid);

    const list = await call(bulkTerms.GET, { slug: "alpha", path: "terms/bulk", token: owner.token });
    expect(list.status).toBe(200);
    const cands = list.body.candidates as { uid: string; firstPunchDate: string | null; birthDate: string | null; hasKennitala: boolean }[];
    expect(cands.map((c) => c.uid).sort()).toEqual([owner.uid, manager.uid, staff.uid].sort());
    expect(cands.find((c) => c.uid === staff.uid)).toMatchObject({ firstPunchDate: dayIn(2), birthDate: "1990-06-15", hasKennitala: true });
    expect(cands.find((c) => c.uid === manager.uid)).toMatchObject({ firstPunchDate: null, birthDate: null, hasKennitala: false });

    const res = await call(bulkTerms.POST, { slug: "alpha", method: "POST", token: owner.token, body: {
      wageClass: 6, workingArrangement: "shift", rows: [{ uid: staff.uid }, { uid: manager.uid, wageClass: 7, employerStartDate: "2024-01-01" }, { uid: admin.uid }],
    } });
    expect(res.status).toBe(200);
    const created = res.body.created as { uid: string; effectiveFrom: string; employerStartDate: string; wageClass: number; birthDate: string | null }[];
    expect(created.map((c) => c.uid).sort()).toEqual([manager.uid, staff.uid].sort());
    expect(created.find((c) => c.uid === staff.uid)).toMatchObject({ effectiveFrom: dayIn(2), employerStartDate: dayIn(2), wageClass: 6, birthDate: "1990-06-15" });
    expect(created.find((c) => c.uid === manager.uid)).toMatchObject({ effectiveFrom: "2024-01-01", employerStartDate: "2024-01-01", wageClass: 7, birthDate: null });
    expect(res.body.skipped).toEqual([{ uid: admin.uid, reason: "has_terms" }]);

    // The engine now prices both: the age-22 rule lifts the 1990-born new hire to the 1-year step.
    const all = await call(terms.GET, { slug: "alpha", path: "terms", token: owner.token, query: `uid=all&date=${dayIn(3)}` });
    const rows = all.body.employees as { uid: string; current: { ok: boolean; wageClass?: number; step?: string; issues: string[] } }[];
    expect(rows.find((r) => r.uid === staff.uid)!.current).toMatchObject({ ok: true, wageClass: 6, step: "y1" });
    expect(rows.find((r) => r.uid === manager.uid)!.current).toMatchObject({ ok: true, wageClass: 7 });
    expect(rows.find((r) => r.uid === staff.uid)!.current.issues).not.toContain("missing_birth_date");

    // Starting terms only: a second run creates nothing for them.
    const again = await call(bulkTerms.POST, { slug: "alpha", method: "POST", token: owner.token, body: { wageClass: 7, workingArrangement: "day", rows: [{ uid: staff.uid }] } });
    expect(again.body).toEqual({ created: [], skipped: [{ uid: staff.uid, reason: "has_terms" }] });
    const audit = await adminDb.collection("tv_companies").doc(A).collection("auditLog").where("action", "==", "terms.create").get();
    expect(audit.size).toBe(2);
    expect(audit.docs.every((d) => d.data().versions.bulk === true)).toBe(true);
  });

  it("managers may neither list nor create; the body is validated", async () => {
    expect((await call(bulkTerms.GET, { slug: "alpha", path: "terms/bulk", token: manager.token })).status).toBe(403);
    expect((await call(bulkTerms.POST, { slug: "alpha", method: "POST", token: manager.token, body: { wageClass: 6, workingArrangement: "shift", rows: [{ uid: staff.uid }] } })).status).toBe(403);
    expect((await call(bulkTerms.POST, { slug: "alpha", method: "POST", token: owner.token, body: { wageClass: 5, workingArrangement: "shift", rows: [{ uid: staff.uid }] } })).status).toBe(400);
    expect((await call(bulkTerms.POST, { slug: "alpha", method: "POST", token: owner.token, body: { wageClass: 6, workingArrangement: "shift", rows: [] } })).status).toBe(400);
    expect((await call(bulkTerms.POST, { slug: "alpha", method: "POST", token: owner.token, body: { wageClass: 6, workingArrangement: "shift", rows: [{ uid: staff.uid, employerStartDate: "2026-13-01" }] } })).status).toBe(400);
  });
});

describe("sick leave (veikindi) paid as if worked", () => {
  const post = (token: string, body: Record<string, unknown>) => call(absences.POST, { slug: "alpha", method: "POST", token, body });

  it("a manager records a sick shift for staff; it is priced like work, kept apart from worked hours, and can be voided", async () => {
    await seedTerms(A, staff.uid);
    await seedPunch(A, staff.uid, "in", `${dayIn(2)}T18:00:00Z`); await seedPunch(A, staff.uid, "out", `${dayIn(3)}T01:00:00Z`);
    // A year of weekly shifts before the period, so this two-year employee's veikindaréttur is not used up by one sick day.
    const ref = Date.parse(`${dayIn(4)}T12:00:00Z`);
    await Promise.all(Array.from({ length: 48 }, (_, i) => ref - (i + 3) * 7 * 86_400_000).flatMap((at) => [
      seedPunch(A, staff.uid, "in", new Date(at).toISOString()), seedPunch(A, staff.uid, "out", new Date(at + 6 * 3_600_000).toISOString()),
    ]));
    const res = await post(manager.token, { uid: staff.uid, date: dayIn(4), startTime: "18:00", endTime: "01:00", note: "Veik" });
    expect(res.status).toBe(200);
    expect(res.body.hours).toBe(7);

    // Staff list their own; everyone's needs a manager.
    const mine = await call(absences.GET, { slug: "alpha", path: "absences", token: staff.token, query: `period=${LAST}` });
    expect((mine.body.absences as { date: string; status: string; startTime: string }[]).map((a) => [a.date, a.startTime, a.status])).toEqual([[dayIn(4), "18:00", "active"]]);
    expect((await call(absences.GET, { slug: "alpha", path: "absences", token: staff.token, query: `period=${LAST}&uid=all` })).status).toBe(403);

    // Payroll: Veikindi lines priced by their windows, hours apart from the worked 7 h, pay included.
    type Line = { absence?: string | null; labelIs: string; amountCents: number | null };
    type S = { totalHours: number; absenceHours: number; grossCents: number; lines: Line[] };
    const ts = await call(timesheets.GET, { slug: "alpha", path: "timesheets", token: admin.token, query: `period=${LAST}&uid=${staff.uid}` });
    const s = (ts.body.summaries as S[])[0];
    expect(s.totalHours).toBe(7);
    expect(s.absenceHours).toBe(7);
    const sick = s.lines.filter((l) => l.absence === "sick");
    expect(sick.length).toBeGreaterThan(0);
    expect(sick.every((l) => l.labelIs.startsWith("Veikindi · ") && (l.amountCents ?? 0) > 0)).toBe(true);
    const workedPay = s.lines.filter((l) => !l.absence).reduce((a, l) => a + (l.amountCents ?? 0), 0);
    expect(s.grossCents).toBe(workedPay + sick.reduce((a, l) => a + (l.amountCents ?? 0), 0));

    // No double booking: not on top of the sick shift, not on top of hours worked.
    expect((await post(manager.token, { uid: staff.uid, date: dayIn(4), startTime: "20:00", endTime: "22:00" })).body.error).toBe("absence_overlaps");
    expect((await post(manager.token, { uid: staff.uid, date: dayIn(2), startTime: "17:00", endTime: "19:00" })).body.error).toBe("overlaps_shift");

    // Voided: out of the payroll, kept as a record, both steps in the audit log.
    const del = await call(absences.DELETE, { slug: "alpha", method: "DELETE", path: "absences", token: manager.token, query: `id=${res.body.id}&reason=Villa` });
    expect(del.status).toBe(200);
    const after = await call(timesheets.GET, { slug: "alpha", path: "timesheets", token: admin.token, query: `period=${LAST}&uid=${staff.uid}` });
    expect((after.body.summaries as S[])[0].absenceHours).toBe(0);
    expect((after.body.summaries as S[])[0].totalHours).toBe(7);
    const doc = await adminDb.collection("tv_companies").doc(A).collection("absences").doc(String(res.body.id)).get();
    expect(doc.data()!).toMatchObject({ status: "void", voidedBy: manager.uid, voidReason: "Villa", kind: "sick" });
    const audit = await adminDb.collection("tv_companies").doc(A).collection("auditLog").where("targetType", "==", "absence").get();
    expect(audit.docs.map((d) => d.data().action).sort()).toEqual(["absence.create", "absence.void"]);
  });

  it("staff may not record; a manager records only for those below them; the owner for anyone; the body is checked", async () => {
    const body = { uid: staff.uid, date: dayIn(1), startTime: "10:00", endTime: "14:00" };
    expect((await post(staff.token, body)).status).toBe(403);
    expect((await post(manager.token, { ...body, uid: admin.uid })).status).toBe(403);
    expect((await post(manager.token, { ...body, uid: manager.uid })).status).toBe(403);
    expect((await post(owner.token, { ...body, uid: owner.uid })).status).toBe(200);
    expect((await post(owner.token, { ...body, endTime: "10:00" })).body.error).toBe("too_long"); // 24 h
    expect((await post(owner.token, { ...body, startTime: "25:00" })).body.error).toBe("invalid_time");
    expect((await post(owner.token, { ...body, date: "2099-01-01" })).body.error).toBe("future_date");
    expect((await post(owner.token, { ...body, uid: "nobody" })).status).toBe(404);
  });

  it("veikindaréttur: the sick days paid in the last 12 months count against the accrued days; past them the manager must say yes", async () => {
    // Hired 44 days before the day, a six-hour shift every other day since: one full month → 2 days × (shifts a week ÷ 5).
    const day = dayIn(4);
    const t0 = Date.parse(`${day}T00:00:00Z`) - 44 * 86_400_000;
    const start = new Date(t0).toISOString().slice(0, 10);
    await seedTerms(A, staff.uid, { employerStartDate: start, effectiveFrom: start });
    await Promise.all(Array.from({ length: 22 }, (_, i) => t0 + i * 2 * 86_400_000 + 12 * 3_600_000).flatMap((at) => [
      seedPunch(A, staff.uid, "in", new Date(at).toISOString()), seedPunch(A, staff.uid, "out", new Date(at + 6 * 3_600_000).toISOString()),
    ]));

    type Ent = { ok: boolean; tier?: string; companyMonths?: number; avgDaysPerWeek?: number; entitledDays?: number; usedDays: number; remainingDays?: number; exhausted?: boolean; reason?: string };
    const ent = (token: string, uid: string, date: string) => call(entitlement.GET, { slug: "alpha", path: "absences/entitlement", token, query: `uid=${uid}&date=${date}` });
    const before = await ent(manager.token, staff.uid, day);
    expect(before.status).toBe(200);
    expect(before.body.entitlement as Ent).toMatchObject({ ok: true, tier: "first_year", companyMonths: 1, avgDaysPerWeek: 3.42, entitledDays: 1.37, usedDays: 0, exhausted: false });

    // The first sick day is within the right; the answer carries the state after it.
    const first = await post(manager.token, { uid: staff.uid, date: day, startTime: "12:00", endTime: "18:00" });
    expect(first.status).toBe(200);
    expect(first.body.beyondEntitlement).toBe(false);
    expect(first.body.entitlement as Ent).toMatchObject({ usedDays: 1, exhausted: true });

    // A second day: less than a whole day left → refused until the manager confirms, and the record says so.
    const next = dayIn(5);
    const refused = await post(manager.token, { uid: staff.uid, date: next, startTime: "12:00", endTime: "18:00" });
    expect(refused.status).toBe(409);
    expect(refused.body.error).toBe("entitlement_exhausted");
    expect(refused.body.entitlement as Ent).toMatchObject({ entitledDays: 1.4, usedDays: 1, remainingDays: 0.4, exhausted: true });
    const forced = await post(manager.token, { uid: staff.uid, date: next, startTime: "12:00", endTime: "18:00", overEntitlement: true });
    expect(forced.status).toBe(200);
    expect(forced.body.beyondEntitlement).toBe(true);
    const doc = await adminDb.collection("tv_companies").doc(A).collection("absences").doc(String(forced.body.id)).get();
    expect(doc.data()!.beyondEntitlement).toBe(true);
    // Another shift on a day already paid is not a new day.
    expect((await post(manager.token, { uid: staff.uid, date: next, startTime: "19:00", endTime: "21:00" })).status).toBe(200);

    // Staff see their own and nobody else's; without terms the right is unknown but the days are still counted.
    const mine = await ent(staff.token, staff.uid, next);
    expect(mine.body.entitlement as Ent).toMatchObject({ ok: true, usedDays: 2, exhausted: true });
    expect((await ent(staff.token, manager.uid, next)).status).toBe(403);
    expect((await ent(owner.token, manager.uid, next)).body.entitlement as Ent).toMatchObject({ ok: false, reason: "missing_employer_start_date", usedDays: 0 });
    expect((await ent(owner.token, staff.uid, "2026-13-01")).status).toBe(400);
  });
});

describe("week overview: attendance, and sick leave recorded for the planned shift", () => {
  type Sh = { uid: string; date: string; start: string; end: string; open: boolean; punchIds: string[] };
  const att = (token: string, query: string) => call(attendance.GET, { slug: "alpha", path: "attendance", token, query });

  it("attendance lists the clocked shifts of a date range, times only — own for staff, everyone's for a manager", async () => {
    await seedPunch(A, staff.uid, "in", `${dayIn(2)}T20:00:00Z`); await seedPunch(A, staff.uid, "out", `${dayIn(3)}T03:30:00Z`);
    await seedPunch(A, manager.uid, "in", `${dayIn(2)}T10:00:00Z`); await seedPunch(A, manager.uid, "out", `${dayIn(2)}T14:00:00Z`);
    const mine = await att(staff.token, `from=${dayIn(0)}&to=${dayIn(6)}`);
    expect(mine.status).toBe(200);
    expect((mine.body.shifts as Sh[]).map((s) => [s.uid, s.date, s.start.slice(11, 16), s.end.slice(11, 16), s.open, s.punchIds.length])).toEqual([[staff.uid, dayIn(2), "20:00", "03:30", false, 2]]);
    expect(JSON.stringify(mine.body)).not.toContain("Cents");
    const all = await att(manager.token, `from=${dayIn(0)}&to=${dayIn(6)}`);
    expect((all.body.shifts as Sh[]).map((s) => s.uid).sort()).toEqual([manager.uid, staff.uid].sort());
    // A shift belongs to the day it started: the night shift is not on the next day.
    expect((await att(manager.token, `from=${dayIn(3)}&to=${dayIn(3)}`)).body.shifts).toEqual([]);
    expect((await att(manager.token, `from=${dayIn(0)}&to=2030-01-01`)).status).toBe(400);
    expect((await att(outsider.token, `from=${dayIn(0)}&to=${dayIn(6)}`)).status).toBe(403);
  });

  it("sick leave for a planned shift takes the day and times from the plan, is priced by the shift's windows and keeps the split in the summary", async () => {
    await seedTerms(A, staff.uid);
    // A year of weekly shifts before the period, so the two-year employee's veikindaréttur covers two days.
    const ref = Date.parse(`${dayIn(4)}T12:00:00Z`);
    await Promise.all(Array.from({ length: 48 }, (_, i) => ref - (i + 3) * 7 * 86_400_000).flatMap((at) => [
      seedPunch(A, staff.uid, "in", new Date(at).toISOString()), seedPunch(A, staff.uid, "out", new Date(at + 6 * 3_600_000).toISOString()),
    ]));
    // In the plan: a one-off night shift and a recurring early shift on the weekday after it.
    const single = await call(schedule.POST, { slug: "alpha", method: "POST", token: manager.token, body: { uid: staff.uid, date: dayIn(4), startTime: "20:00", endTime: "03:00" } });
    expect(single.status).toBe(200);
    const dow = new Date(`${dayIn(5)}T00:00:00Z`).getUTCDay();
    const tmpl = await call(templates.POST, { slug: "alpha", method: "POST", token: manager.token, body: { uid: staff.uid, daysOfWeek: [dow], startTime: "18:00", endTime: "23:00" } });
    expect(tmpl.status).toBe(200);
    const tmplShiftId = `tmpl_${tmpl.body.id}_${dayIn(5)}`;
    const post = (token: string, body: Record<string, unknown>) => call(absences.POST, { slug: "alpha", method: "POST", token, body });

    // Only the shift id counts; times the client might send along are ignored.
    const r1 = await post(manager.token, { uid: staff.uid, shiftId: single.body.id, startTime: "09:00", endTime: "17:00", note: "Veik" });
    expect(r1.status).toBe(200);
    expect(r1.body).toMatchObject({ date: dayIn(4), startTime: "20:00", endTime: "03:00", shiftId: single.body.id, hours: 7 });
    const r2 = await post(manager.token, { uid: staff.uid, shiftId: tmplShiftId });
    expect(r2.status).toBe(200);
    expect(r2.body).toMatchObject({ date: dayIn(5), startTime: "18:00", endTime: "23:00", shiftId: tmplShiftId, hours: 5 });

    // Another employee's shift, an unknown shift, a bad id.
    expect((await post(owner.token, { uid: manager.uid, shiftId: single.body.id })).body.error).toBe("shift_not_employee");
    expect((await post(manager.token, { uid: staff.uid, shiftId: "nope" })).status).toBe(404);
    expect((await post(manager.token, { uid: staff.uid, shiftId: 42 })).body.error).toBe("invalid_shift_id");

    // Priced by the shift's windows: a night shift and an evening shift carry no day-pay hours.
    type Line = { absence?: string | null; kind: string; durationMs: number };
    const ts = await call(timesheets.GET, { slug: "alpha", path: "timesheets", token: admin.token, query: `period=${LAST}&uid=${staff.uid}` });
    const sick = (ts.body.summaries as { lines: Line[] }[])[0].lines.filter((l) => l.absence === "sick");
    expect(sick.reduce((h, l) => h + l.durationMs / 3_600_000, 0)).toBe(12);
    expect(sick.filter((l) => l.kind === "day")).toEqual([]);

    // The record and the attendance view say which planned shift the sick day stands in for.
    const doc = await adminDb.collection("tv_companies").doc(A).collection("absences").doc(String(r1.body.id)).get();
    expect(doc.data()!.shiftId).toBe(single.body.id);
    const seen = await att(staff.token, `from=${dayIn(4)}&to=${dayIn(5)}`);
    expect((seen.body.absences as { date: string; shiftId: string | null }[]).map((a) => [a.date, a.shiftId])).toEqual([[dayIn(4), single.body.id], [dayIn(5), tmplShiftId]]);

    // The Excel summary keeps the sick hours' premium split in their own columns, apart from worked hours.
    const csv = await call(timesheetExport.GET, { slug: "alpha", path: "timesheets/export", token: admin.token, query: `period=${LAST}&uid=${staff.uid}&view=summary` });
    const lines = csv.text.replace(/^﻿/, "").split("\r\n");
    const header = lines[0].split(";");
    expect(header.slice(10, 16)).toEqual(["veikindi", "veikindi_dv", "veikindi_33", "veikindi_45", "veikindi_55", "veikindi_90"]);
    const total = lines.find((l) => l.includes(";SAMTALS;"))!.split(";");
    const col = (name: string) => Number(total[header.indexOf(name)].replace(",", "."));
    expect([col("veikindi"), col("veikindi_dv"), col("dv") + col("alag_33") + col("alag_45") + col("alag_55"), col("samtals_klst")]).toEqual([12, 0, 0, 12]);
    expect(col("veikindi_33") + col("veikindi_45") + col("veikindi_55") + col("veikindi_90")).toBe(12);
  });
});

describe("Setja inn hlé — an unpaid break splits a recorded shift", () => {
  type Sh = { start: string; end: string };
  const split = (token: string, body: Record<string, unknown>) => call(splitRoute.POST, { slug: "alpha", method: "POST", path: "corrections/split", token, body });

  it("a manager splits an employee's night shift around a break; both parts count, the break does not, and no rest warning follows", async () => {
    await seedTerms(A, staff.uid);
    const inId = await seedPunch(A, staff.uid, "in", `${dayIn(2)}T20:00:00Z`);
    const outId = await seedPunch(A, staff.uid, "out", `${dayIn(3)}T03:00:00Z`);
    const r = await split(manager.token, { uid: staff.uid, date: dayIn(2), punchIds: [inId, outId], breakStart: "00:30", breakEnd: "01:00", reason: "Matarhlé" });
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({ applied: true, hours: { first: 4.5, second: 2, break: 0.5 } });
    const ids = r.body.ids as string[];

    // Two shifts, 6.5 h in all, each priced on its own windows; the half-hour gap is a break, not short rest.
    type S = { totalHours: number; issues: { code: string }[]; lines: { sourceId: string; durationMs: number }[] };
    const ts = await call(timesheets.GET, { slug: "alpha", path: "timesheets", token: admin.token, query: `period=${LAST}&uid=${staff.uid}` });
    const s = (ts.body.summaries as S[])[0];
    expect(s.totalHours).toBe(6.5);
    expect(s.issues.map((i) => i.code)).not.toContain("short_rest");
    expect(new Set(s.lines.filter((l) => l.durationMs > 0).map((l) => l.sourceId)).size).toBe(2);
    const att = await call(attendance.GET, { slug: "alpha", path: "attendance", token: staff.token, query: `from=${dayIn(2)}&to=${dayIn(2)}` });
    expect((att.body.shifts as Sh[]).map((x) => [x.start.slice(11, 16), x.end.slice(11, 16)])).toEqual([["20:00", "00:30"], ["01:00", "03:00"]]);

    // The original punches are superseded by the first correction; two approved direct corrections point at each other; one audit entry.
    const co = adminDb.collection("tv_companies").doc(A);
    expect((await co.collection("punchRecords").doc(inId).get()).data()!.supersededBy).toBe(ids[0]);
    expect((await co.collection("punchRecords").doc(outId).get()).data()!.supersededBy).toBe(ids[0]);
    const corr = (await co.collection("punchCorrections").get()).docs.map((d) => ({ id: d.id, ...d.data() })) as { id: string; inTime: string; outTime: string; status: string; direct: boolean; splitWith: string; reason: string }[];
    expect(corr.map((c) => [c.inTime, c.outTime, c.status, c.direct, c.reason]).sort()).toEqual([["01:00", "03:00", "approved", true, "Matarhlé"], ["20:00", "00:30", "approved", true, "Matarhlé"]]);
    expect(corr.find((c) => c.id === ids[0])!.splitWith).toBe(ids[1]);
    const audit = await co.collection("auditLog").where("action", "==", "punch.correction.split").get();
    expect(audit.size).toBe(1);
    expect(audit.docs[0].data().after.break).toEqual({ start: "00:30", end: "01:00" });
    // The live punch state follows the last punch that still counts (the second part's out).
    expect((await co.collection("punchState").doc(staff.uid).get()).data()).toMatchObject({ open: false, lastPunchId: `corr_${ids[1]}_out` });
  });

  it("only a direct edit may split, and the break must lie inside a closed shift of that day", async () => {
    const inId = await seedPunch(A, staff.uid, "in", `${dayIn(2)}T10:00:00Z`);
    const outId = await seedPunch(A, staff.uid, "out", `${dayIn(2)}T16:00:00Z`);
    const body = { uid: staff.uid, date: dayIn(2), punchIds: [inId, outId], breakStart: "12:00", breakEnd: "12:30" };
    expect((await split(staff.token, body)).status).toBe(403);
    expect((await split(manager.token, { ...body, uid: manager.uid })).body.error).toBe("direct_required");
    expect((await split(manager.token, { ...body, uid: admin.uid })).body.error).toBe("direct_required");
    expect((await split(manager.token, { ...body, breakStart: "16:00", breakEnd: "16:30" })).body.error).toBe("break_outside_shift");
    expect((await split(manager.token, { ...body, breakStart: "09:00", breakEnd: "10:30" })).body.error).toBe("break_outside_shift");
    expect((await split(manager.token, { ...body, breakStart: "10:00", breakEnd: "10:30" })).body.error).toBe("break_outside_shift");
    expect((await split(manager.token, { ...body, punchIds: [inId] })).body.error).toBe("replace_partial_shift");
    expect((await split(manager.token, { ...body, punchIds: ["nope"] })).body.error).toBe("replace_not_on_day");
    expect((await split(manager.token, { ...body, breakStart: "25:00" })).body.error).toBe("invalid_break");
    expect((await split(manager.token, { ...body, punchIds: [] })).body.error).toBe("invalid_replaces");
    expect((await split(manager.token, { ...body, uid: "nobody" })).status).toBe(404);
    // A lone punch-in is not a closed shift.
    const open = await seedPunch(A, staff.uid, "in", `${dayIn(4)}T10:00:00Z`);
    expect((await split(manager.token, { uid: staff.uid, date: dayIn(4), punchIds: [open], breakStart: "12:00", breakEnd: "12:30" })).body.error).toBe("break_shift_open");
    // Nothing changed.
    expect((await adminDb.collection("tv_companies").doc(A).collection("punchCorrections").get()).size).toBe(0);
    // The owner splits their own shift directly.
    const oIn = await seedPunch(A, owner.uid, "in", `${dayIn(2)}T10:00:00Z`);
    const oOut = await seedPunch(A, owner.uid, "out", `${dayIn(2)}T16:00:00Z`);
    expect((await split(owner.token, { uid: owner.uid, date: dayIn(2), punchIds: [oIn, oOut], breakStart: "12:00", breakEnd: "12:30" })).status).toBe(200);
  });
});

describe("timesheet export (Excel)", () => {
  it("staff export only their own shifts; admin exports everyone; others are refused", async () => {
    await seedPunch(A, staff.uid, "in", `${dayIn(2)}T22:00:00Z`); await seedPunch(A, staff.uid, "out", `${dayIn(3)}T06:00:00Z`);
    await seedPunch(A, manager.uid, "in", `${dayIn(4)}T10:00:00Z`); await seedPunch(A, manager.uid, "out", `${dayIn(4)}T14:30:00Z`);
    const exp = (token: string, query: string) => call(timesheetExport.GET, { slug: "alpha", path: "timesheets/export", token, query: `period=${LAST}&${query}` });

    const own = await exp(staff.token, "");
    expect(own.status).toBe(200);
    expect(own.text).toContain(`${staff.uid};;${dayIn(2)};`);
    expect(own.text).toContain(";22:00;06:00;8,00;");
    expect(own.text).not.toContain(manager.uid);

    expect((await exp(staff.token, "uid=all")).status).toBe(403);
    expect((await exp(manager.token, `uid=${staff.uid}`)).status).toBe(403);
    expect((await exp(outsider.token, "uid=all")).status).toBe(403);

    const all = await exp(admin.token, "uid=all");
    expect(all.status).toBe(200);
    expect(all.text).toContain(";10:00;14:30;4,50;");
    expect(all.text.split("\r\n").filter((l) => l.includes(";SAMTALS;")).length).toBeGreaterThanOrEqual(2);
  });
});

describe("payroll history, locking and export", () => {
  it("a locked period is served from its snapshot and does not change when terms change; CSV totals match", async () => {
    await seedTerms(A, staff.uid);
    const lockedIn = await seedPunch(A, staff.uid, "in", `${dayIn(2)}T22:00:00Z`);
    const lockedOut = await seedPunch(A, staff.uid, "out", `${dayIn(3)}T06:00:00Z`);
    const before = await call(timesheets.GET, { slug: "alpha", path: "timesheets", token: admin.token, query: `period=${LAST}&uid=${staff.uid}` });
    const gross = (before.body.summaries as { grossCents: number }[])[0].grossCents;
    expect(gross).toBeGreaterThan(0);

    expect((await call(payroll.POST, { slug: "alpha", method: "POST", token: admin.token, body: { period: LAST, action: "lock" } })).body.error).toBe("review_required");
    expect((await call(payroll.POST, { slug: "alpha", method: "POST", token: admin.token, body: { period: LAST, action: "review" } })).status).toBe(200);
    expect((await call(payroll.POST, { slug: "alpha", method: "POST", token: admin.token, body: { period: LAST, action: "lock" } })).body.error).toBe("second_person_required");
    const lock = await call(payroll.POST, { slug: "alpha", method: "POST", token: owner.token, body: { period: LAST, action: "lock" } });
    expect(lock.status).toBe(200);

    // New, better terms effective in the locked period: the locked result must not change.
    await seedTerms(A, staff.uid, { effectiveFrom: dayIn(0), recordedAt: new Date(), wageClass: 7, personalDayRate: 5000 });
    const after = await call(timesheets.GET, { slug: "alpha", path: "timesheets", token: admin.token, query: `period=${LAST}&uid=${staff.uid}` });
    expect(after.body.fromSnapshot).toBe(true);
    expect((after.body.summaries as { grossCents: number }[])[0].grossCents).toBe(gross);

    const csv = await call(exportRoute.GET, { slug: "alpha", path: "payroll/export", token: admin.token, query: `period=${LAST}` });
    expect(csv.status).toBe(200);
    const total = csv.text.split("\r\n").find((l) => l.includes(";SAMTALS;") && l.includes(staff.uid))!;
    expect(total).toContain((gross / 100).toFixed(2).replace(".", ","));

    // Corrections into a locked period are refused.
    const corr = await call(corrections.POST, { slug: "alpha", method: "POST", token: staff.token, body: { date: dayIn(5), inTime: "10:00", outTime: "12:00", reason: "x" } });
    expect(corr.status).toBe(409); expect(corr.body.error).toBe("period_locked");
    // …and so is a manager removing a shift in it.
    const removal = await call(corrections.POST, { slug: "alpha", method: "POST", token: manager.token, body: { uid: staff.uid, date: dayIn(2), replaces: [lockedIn, lockedOut], reason: "x" } });
    expect(removal.status).toBe(409); expect(removal.body.error).toBe("period_locked");
  });
  it("blockers prevent locking (missing terms, open old shift)", async () => {
    await seedPunch(A, staff.uid, "in", `${dayIn(2)}T22:00:00Z`);
    await call(payroll.POST, { slug: "alpha", method: "POST", token: owner.token, body: { period: LAST, action: "review" } });
    const r = await call(payroll.POST, { slug: "alpha", method: "POST", token: owner.token, body: { period: LAST, action: "lock" } });
    expect(r.status).toBe(409);
    const codes = (r.body.blockers as { code: string }[]).map((b) => b.code);
    expect(codes).toContain("punch_stale_open");
  });
  it("draft CSV export is labelled draft; locked export requires a lock", async () => {
    expect((await call(exportRoute.GET, { slug: "alpha", path: "payroll/export", token: admin.token, query: `period=${LAST}` })).status).toBe(409);
    const d = await call(exportRoute.GET, { slug: "alpha", path: "payroll/export", token: admin.token, query: `period=${LAST}&draft=1` });
    expect(d.status).toBe(200);
    expect(d.headers.get("Content-Disposition")).toContain("_DROG");
  });
  it("2027 preview uses the schedule, marks draft rates and writes nothing", async () => {
    await seedTerms(A, staff.uid);
    await adminDb.collection("tv_companies").doc(A).collection("shifts").add({ uid: staff.uid, name: "s", date: "2027-01-26", startTime: "18:00", endTime: "02:00", status: "scheduled" });
    const r = await call(preview.GET, { slug: "alpha", path: "payroll/preview", token: admin.token, query: "period=2027-01" });
    expect(r.status).toBe(200);
    expect(r.body.usesDraftRates).toBe(true);
    const periods = await adminDb.collection("tv_companies").doc(A).collection("payrollPeriods").get();
    expect(periods.size).toBe(0);
    expect((await call(preview.GET, { slug: "alpha", path: "payroll/preview", token: manager.token, query: "period=2027-01" })).status).toBe(403);
  });
  it("terms are append-only and validated", async () => {
    const bad = await call(terms.POST, { slug: "alpha", method: "POST", token: admin.token, body: { uid: staff.uid, effectiveFrom: "2026-02-30", reason: "x" } });
    expect(bad.status).toBe(400);
    const ok = await call(terms.POST, { slug: "alpha", method: "POST", token: admin.token, body: { uid: staff.uid, effectiveFrom: "2026-10-01", reason: "Samningur", workingArrangement: "shift", payType: "hourly", employmentPercentage: 60, wageClass: 7, birthDate: "1995-05-05", employerStartDate: "2025-05-01" } });
    expect(ok.status).toBe(200);
    expect((await call(terms.POST, { slug: "alpha", method: "POST", token: manager.token, body: {} })).status).toBe(403);
    const audit = await adminDb.collection("tv_companies").doc(A).collection("auditLog").where("action", "==", "terms.create").get();
    expect(audit.size).toBe(1);
  });
});


describe("two workplaces with separate kennitala sharing logins (Dillon + Pablo)", () => {
  const D = "d1", Pb = "p1", G = "grp";
  let jon: { uid: string; token: string };
  let dOnlyAdmin: { uid: string; token: string };
  beforeEach(async () => {
    await seedCompany(D, "dillon", { groupId: G });
    await seedCompany(Pb, "pablo", { groupId: G, requireApproval: false });
    jon = await googleUser("jon@x.is");
    dOnlyAdmin = await googleUser("dadmin@x.is");
    await seedStaff(D, jon.uid, { role: "owner", authType: "google" });
    await seedStaff(Pb, jon.uid, { role: "owner", authType: "google" });
    await seedStaff(D, dOnlyAdmin.uid, { role: "admin", authType: "google" });
  });

  it("sign-up for both workplaces creates one login and a membership at each", async () => {
    const { res: r, uid: gUid } = await googleRegister("dillon", "lara@x.is", { username: "lara", name: "Lára", companies: ["dillon", "pablo"] });
    expect(r.status).toBe(200);
    expect(r.body.statuses).toEqual({ dillon: "pending", pablo: "approved" });
    expect(r.body.pinEmailed).toBe(true); // Pablo needs no approval → PIN sent at once
    expect(r.body.token).toBeUndefined();
    const uid = (await adminDb.doc(`tv_groups/${G}/usernames/lara`).get()).data()!.uid;
    expect(uid).toBe(gUid);
    expect((await adminDb.doc(`tv_companies/${D}/staff/${uid}`).get()).data()).toMatchObject({ status: "pending", role: "staff", authType: "google", email: "lara@x.is" });
    expect((await adminDb.doc(`tv_companies/${Pb}/staff/${uid}`).get()).exists).toBe(true);
    expect((await adminDb.doc(`tv_companies/${D}/staff/${uid}`).get()).data()!.passwordHash).toBeUndefined();
    const bad = await googleRegister("dillon", "x2@x.is", { username: "xxx2", name: "X", companies: ["alpha"] });
    expect(bad.res.body.error).toBe("invalid_companies"); // a company outside the group
  });

  it("one login works at both; punching in at one blocks the other; the portal shows where", async () => {
    await googleRegister("pablo", "lara@x.is", { username: "lara", name: "Lára", companies: ["dillon", "pablo"] });
    const uid = (await adminDb.doc(`tv_groups/${G}/usernames/lara`).get()).data()!.uid as string;
    const { pin } = await mailedPin("lara@x.is");
    // Approval at Dillon does NOT issue a second PIN (she already has one).
    const ap = await call(portal.PATCH, { slug: "dillon", method: "PATCH", token: jon.token, body: { uid, action: "approve" } });
    expect(ap.body.pinEmailed).toBeUndefined();
    // login through the other workplace's address gives the same account
    const l = await call(login.POST, { slug: "dillon", method: "POST", body: { username: "lara", password: pin } });
    expect(l.status).toBe(200);
    const token = await exchangeCustomToken(l.body.token as string);
    const g = await call(portal.GET, { slug: "dillon", token });
    expect((g.body.memberships as { slug: string }[]).map((m) => m.slug).sort()).toEqual(["dillon", "pablo"]);
    expect((await call(portal.POST, { slug: "dillon", method: "POST", token, body: { action: "in", idempotencyKey: key() } })).status).toBe(200);
    const other = await call(portal.POST, { slug: "pablo", method: "POST", token, body: { action: "in", idempotencyKey: key() } });
    expect(other.status).toBe(409);
    expect(other.body.error).toBe("punched_in_elsewhere");
    const g2 = await call(portal.GET, { slug: "pablo", token });
    expect((g2.body.memberships as { slug: string; isPunchedIn: boolean }[]).find((m) => m.slug === "dillon")!.isPunchedIn).toBe(true);
    expect((await call(portal.POST, { slug: "dillon", method: "POST", token, body: { action: "out", idempotencyKey: key() } })).status).toBe(200);
    expect((await call(portal.POST, { slug: "pablo", method: "POST", token, body: { action: "in", idempotencyKey: key() } })).status).toBe(200);
    // punches land in the chosen company only
    expect((await adminDb.collection(`tv_companies/${Pb}/punchRecords`).get()).size).toBe(1);
    expect((await adminDb.collection(`tv_companies/${D}/punchRecords`).get()).size).toBe(2);
  });

  it("a group login is useless in a company outside the group", async () => {
    const pin = await pinAccount("dillon", D, "lara", "4826", "staff", G);
    const r = await call(schedule.GET, { slug: "alpha", path: "schedule", token: pin.token });
    expect(r.status).toBe(403);
    expect(r.body.error).toBe("wrong_tenant");
  });

  it("workplaces can be changed only by an admin of each affected workplace", async () => {
    const pin = await pinAccount("dillon", D, "siggi", "4826", "staff", G);
    const denied = await call(portal.PATCH, { slug: "dillon", method: "PATCH", token: dOnlyAdmin.token, body: { uid: pin.uid, action: "set-companies", companies: ["dillon", "pablo"] } });
    expect(denied.status).toBe(403);
    expect(denied.body.error).toBe("not_admin_in_company");
    const ok = await call(portal.PATCH, { slug: "dillon", method: "PATCH", token: jon.token, body: { uid: pin.uid, action: "set-companies", companies: ["dillon", "pablo"] } });
    expect(ok.status).toBe(200);
    expect((await adminDb.doc(`tv_companies/${Pb}/staff/${pin.uid}`).get()).data()).toMatchObject({ status: "approved", role: "staff", authType: "password" });
    const list = await call(portal.GET, { slug: "dillon", token: jon.token });
    expect((list.body.staffList as { uid: string; companies: string[] }[]).find((x) => x.uid === pin.uid)!.companies.sort()).toEqual(["dillon", "pablo"]);
    expect((await call(portal.PATCH, { slug: "dillon", method: "PATCH", token: jon.token, body: { uid: pin.uid, action: "set-companies", companies: [] } })).status).toBe(400);
    // remove from Dillon only: the shared login stays (still at Pablo)
    expect((await call(portal.PATCH, { slug: "dillon", method: "PATCH", token: jon.token, body: { uid: pin.uid, action: "delete" } })).status).toBe(200);
    expect((await adminDb.doc(`tv_groups/${G}/pinAccounts/${pin.uid}`).get()).exists).toBe(true);
    expect((await call(login.POST, { slug: "pablo", method: "POST", body: { username: "siggi", password: "4826" } })).status).toBe(200);
    // removing the last workplace removes the login too
    expect((await call(portal.PATCH, { slug: "pablo", method: "PATCH", token: jon.token, body: { uid: pin.uid, action: "delete" } })).status).toBe(200);
    expect((await adminDb.doc(`tv_groups/${G}/pinAccounts/${pin.uid}`).get()).exists).toBe(false);
    expect((await adminDb.doc(`tv_groups/${G}/usernames/siggi`).get()).exists).toBe(false);
  });

  it("an admin of one workplace cannot remove someone from the other", async () => {
    await adminDb.doc(`tv_companies/${Pb}/staff/${jon.uid}`).delete();
    await seedStaff(Pb, dOnlyAdmin.uid, { role: "owner", authType: "google" });
    const r = await call(portal.PATCH, { slug: "dillon", method: "PATCH", token: jon.token, body: { uid: dOnlyAdmin.uid, action: "set-companies", companies: ["dillon"] } });
    expect(r.status).toBe(403);
  });
});


describe("PIN by e-mail on approval", () => {
  it("approval generates a PIN, e-mails it with the branded login link, and the PIN works", async () => {
    await seedCompany("d1", "dillon", { groupId: "g1" });
    const boss = await googleUser("boss@x.is");
    await seedStaff("d1", boss.uid, { role: "owner", authType: "google" });
    const { res: s } = await googleRegister("dillon", "Nonni@X.is", { username: "nonni", name: "Nonni" });
    expect(s.body).toMatchObject({ status: "pending", pinEmailed: false });
    expect((await call(login.POST, { slug: "dillon", method: "POST", body: { username: "nonni", password: "4826" } })).status).toBe(401);
    const uid = (await adminDb.doc("tv_groups/g1/usernames/nonni").get()).data()!.uid;
    const ap = await call(portal.PATCH, { slug: "dillon", method: "PATCH", token: boss.token, body: { uid, action: "approve" } });
    expect(ap.body).toMatchObject({ pinEmailed: true, pinEmail: "nonni@x.is" });
    expect(ap.body.pin).toBeUndefined(); // never shown when the e-mail went out
    const { pin, mail } = await mailedPin("nonni@x.is");
    expect(mail.text).toContain("Notendanafn: nonni");
    expect(mail.text).toContain("https://staff.dillon.is/");
    expect((await adminDb.doc(`tv_groups/g1/pinAccounts/${uid}`).get()).data()!.passwordHash).not.toContain(pin);
    expect((await call(login.POST, { slug: "dillon", method: "POST", body: { username: "nonni", password: pin } })).status).toBe(200);
  });

  it("if the e-mail fails the admin gets the PIN once; 'send new PIN' replaces it", async () => {
    await seedCompany("d1", "dillon", { groupId: "g1" });
    const boss = await googleUser("boss@x.is");
    await seedStaff("d1", boss.uid, { role: "owner", authType: "google" });
    await googleRegister("dillon", "gunna@x.is", { username: "gunna", name: "Gunna" });
    const uid = (await adminDb.doc("tv_groups/g1/usernames/gunna").get()).data()!.uid;
    process.env.MAIL_TEST_FAIL = "1";
    try {
      const ap = await call(portal.PATCH, { slug: "dillon", method: "PATCH", token: boss.token, body: { uid, action: "approve" } });
      expect(ap.body.pinEmailed).toBe(false);
      expect(ap.body.pin).toMatch(/^\d{4}$/);
      const first = ap.body.pin as string;
      const l = await call(login.POST, { slug: "dillon", method: "POST", body: { username: "gunna", password: first } });
      const token = await exchangeCustomToken(l.body.token as string);
      delete process.env.MAIL_TEST_FAIL;
      const sp = await call(portal.PATCH, { slug: "dillon", method: "PATCH", token: boss.token, body: { uid, action: "send-pin" } });
      expect(sp.body.pinEmailed).toBe(true);
      const { pin } = await mailedPin("gunna@x.is");
      if (pin !== first) expect((await call(login.POST, { slug: "dillon", method: "POST", body: { username: "gunna", password: first } })).status).toBe(401);
      expect((await call(login.POST, { slug: "dillon", method: "POST", body: { username: "gunna", password: pin } })).status).toBe(200);
      expect((await call(schedule.GET, { slug: "dillon", path: "schedule", token })).status).toBe(401); // old session revoked
    } finally {
      delete process.env.MAIL_TEST_FAIL;
    }
  });

  it("an admin can create an account without choosing a PIN; it is e-mailed", async () => {
    await seedCompany("d1", "dillon", { groupId: "g1" });
    const boss = await googleUser("boss@x.is");
    await seedStaff("d1", boss.uid, { role: "owner", authType: "google" });
    expect((await call(portal.PUT, { slug: "dillon", method: "PUT", token: boss.token, body: { username: "solla", name: "Solla" } })).body.error).toBe("email_required_for_generated_pin");
    const r = await call(portal.PUT, { slug: "dillon", method: "PUT", token: boss.token, body: { username: "solla", name: "Solla", email: "solla@x.is" } });
    expect(r.body.pinEmailed).toBe(true);
    const { pin } = await mailedPin("solla@x.is");
    expect((await call(login.POST, { slug: "dillon", method: "POST", body: { username: "solla", password: pin } })).status).toBe(200);
    expect((await call(portal.PUT, { slug: "dillon", method: "PUT", token: boss.token, body: { username: "simple", password: "1234" } })).body.error).toBe("pin_too_simple");
  });
});

describe("áminningar: push subscriptions and the reminder job", () => {
  const T = (s: string) => Date.parse(s);
  const sub = (n: number) => ({ endpoint: `https://push.example.test/sub/${n}`, keys: { p256dh: "BExampleKeyExampleKeyExampleKey_12345678", auth: "authKeyExample0123" } });
  const pushed = async () => (await adminDb.collection("tv_test_push").get()).docs.map((d) => d.data()).sort((a, b) => String(a.tag).localeCompare(String(b.tag)));
  const setState = (companyId: string, uid: string, iso: string, open: boolean) =>
    adminDb.doc(`tv_companies/${companyId}/punchState/${uid}`).set({ open, lastPunchId: "x", lastAt: Timestamp.fromDate(new Date(iso)), openSince: open ? Timestamp.fromDate(new Date(iso)) : null });
  // A Thursday evening shift 19:00–03:00, far from the real clock so the tests are stable.
  const DAY = "2026-12-10";
  async function seedShift(uid: string, name: string, startTime = "19:00", endTime = "03:00") {
    const ref = await adminDb.collection("tv_companies").doc(A).collection("shifts").add({ uid, name, date: DAY, startTime, endTime, status: "scheduled", source: "single", createdAt: new Date().toISOString() });
    return ref.id;
  }

  it("a person registers this browser's subscription, counts their devices and only they can remove it", async () => {
    const g0 = await call(pushRoute.GET, { slug: "alpha", path: "push", token: staff.token });
    expect(g0.status).toBe(200);
    expect(g0.body).toMatchObject({ configured: true, devices: 0, prefs: { push: true, email: false }, email: "staff@a.is" });
    expect(typeof g0.body.publicKey).toBe("string");
    for (const bad of [undefined, { endpoint: "http://insecure.test/x", keys: sub(1).keys }, { endpoint: sub(1).endpoint }, { endpoint: sub(1).endpoint, keys: { p256dh: "x", auth: "y" } }]) {
      const r = await call(pushRoute.POST, { slug: "alpha", path: "push", method: "POST", token: staff.token, body: { subscription: bad } });
      expect(r.status, JSON.stringify(bad)).toBe(400);
      expect(r.body.error).toBe("invalid_subscription");
    }
    expect((await call(pushRoute.POST, { slug: "alpha", path: "push", method: "POST", token: staff.token, body: { subscription: sub(1) } })).body).toMatchObject({ ok: true, devices: 1 });
    // The same browser again replaces its record; a second device adds one.
    expect((await call(pushRoute.POST, { slug: "alpha", path: "push", method: "POST", token: staff.token, body: { subscription: sub(1) } })).body.devices).toBe(1);
    expect((await call(pushRoute.POST, { slug: "alpha", path: "push", method: "POST", token: staff.token, body: { subscription: sub(2) } })).body.devices).toBe(2);
    // Not the manager's to remove.
    expect((await call(pushRoute.DELETE, { slug: "alpha", path: "push", method: "DELETE", token: manager.token, body: { endpoint: sub(1).endpoint } })).body).toMatchObject({ removed: false, devices: 0 });
    expect((await call(pushRoute.DELETE, { slug: "alpha", path: "push", method: "DELETE", token: staff.token, body: { endpoint: sub(1).endpoint } })).body).toMatchObject({ removed: true, devices: 1 });
    // Preferences live on the staff doc of this company.
    expect((await call(pushRoute.PATCH, { slug: "alpha", path: "push", method: "PATCH", token: staff.token, body: { email: true } })).body.prefs).toEqual({ push: true, email: true });
    expect((await call(pushRoute.PATCH, { slug: "alpha", path: "push", method: "PATCH", token: staff.token, body: { push: false } })).body.prefs).toEqual({ push: false, email: true });
    expect((await call(pushRoute.PATCH, { slug: "alpha", path: "push", method: "PATCH", token: staff.token, body: { foo: 1 } })).status).toBe(400);
    expect((await call(pushRoute.PATCH, { slug: "alpha", path: "push", method: "PATCH", token: staff.token, body: { push: "yes" } })).status).toBe(400);
    expect((await adminDb.doc(`tv_companies/${A}/staff/${staff.uid}`).get()).data()!.reminders).toEqual({ push: false, email: true });
    expect((await call(pushRoute.GET, { slug: "alpha", path: "push", token: outsider.token })).status).toBe(403);
  });

  it("the job refuses without its secret", async () => {
    const prev = process.env.CRON_SECRET;
    try {
      delete process.env.CRON_SECRET;
      expect((await cronRoute.GET(new NextRequest("http://localhost/api/cron/reminders"))).status).toBe(503);
      process.env.CRON_SECRET = "test-secret";
      expect((await cronRoute.GET(new NextRequest("http://localhost/api/cron/reminders"))).status).toBe(401);
      expect((await cronRoute.GET(new NextRequest("http://localhost/api/cron/reminders", { headers: { Authorization: "Bearer wrong" } }))).status).toBe(401);
      const ok = await cronRoute.GET(new NextRequest("http://localhost/api/cron/reminders", { headers: { Authorization: "Bearer test-secret" } }));
      expect(ok.status).toBe(200);
      const body = await ok.json();
      expect(body.companies).toBeGreaterThanOrEqual(2);
      expect(body.sent).toEqual({ shift_start: 0, no_show: 0, forgot_out: 0 });
    } finally {
      if (prev === undefined) delete process.env.CRON_SECRET; else process.env.CRON_SECRET = prev;
    }
  });

  it("sends each reminder once: before the shift to the person, no-show to the managers, forgotten punch-out to the person", async () => {
    await seedStaff(A, staff.uid, { role: "staff", email: "staff@a.is", authType: "google", name: "Stína" });
    const shiftId = await seedShift(staff.uid, "Stína");
    await call(pushRoute.POST, { slug: "alpha", path: "push", method: "POST", token: staff.token, body: { subscription: sub(1) } });
    await call(pushRoute.POST, { slug: "alpha", path: "push", method: "POST", token: manager.token, body: { subscription: sub(2) } });

    // Too early: nothing.
    expect((await runReminderTick(T(`${DAY}T18:40:00Z`))).due).toBe(0);
    // 18:55 — the pre-shift reminder, to Stína's device only.
    const s1 = await runReminderTick(T(`${DAY}T18:55:00Z`));
    expect(s1.sent).toEqual({ shift_start: 1, no_show: 0, forgot_out: 0 });
    expect(s1.push).toBe(1);
    let p = await pushed();
    expect(p.map((x) => [x.uid, x.tag, x.url])).toEqual([[staff.uid, `start_${shiftId}`, "/alpha"]]);
    expect(p[0].body).toContain("19:00");
    expect((await adminDb.doc(`tv_companies/${A}/reminders/start_${shiftId}`).get()).exists).toBe(true);
    // The same minute again (an overlapping or repeated tick): claimed already, nothing new.
    const s1b = await runReminderTick(T(`${DAY}T18:57:00Z`));
    expect([s1b.skipped, s1b.push]).toEqual([1, 0]);
    expect((await pushed()).length).toBe(1);

    // 19:16 — still nobody clocked in: the managers hear, Stína does not.
    const s2 = await runReminderTick(T(`${DAY}T19:16:00Z`));
    expect(s2.sent).toEqual({ shift_start: 0, no_show: 1, forgot_out: 0 });
    p = await pushed();
    expect(p.map((x) => [x.uid, x.tag])).toEqual([[manager.uid, `noshow_${shiftId}`], [staff.uid, `start_${shiftId}`]]);
    expect(p[0].title).toContain("Stína");
    const claim = (await adminDb.doc(`tv_companies/${A}/reminders/noshow_${shiftId}`).get()).data()!;
    expect(claim.recipients.sort()).toEqual([admin.uid, manager.uid, owner.uid].sort());

    // Stína clocks in at 19:20 and forgets to clock out: 03:31 next morning.
    await setState(A, staff.uid, `${DAY}T19:20:00Z`, true);
    expect((await runReminderTick(T("2026-12-11T03:29:00Z"))).due).toBe(0);
    const s3 = await runReminderTick(T("2026-12-11T03:31:00Z"));
    expect(s3.sent).toEqual({ shift_start: 0, no_show: 0, forgot_out: 1 });
    p = await pushed();
    const out = p.find((x) => String(x.tag).startsWith("out_"))!;
    expect([out.uid, out.body.includes("03:00")]).toEqual([staff.uid, true]);
    expect((await runReminderTick(T("2026-12-11T04:00:00Z"))).skipped).toBe(1);
  });

  it("skips the sick, the already clocked in (also at a sister company) and those who turned push off; e-mail when chosen", async () => {
    await seedStaff(A, staff.uid, { role: "staff", email: "staff@a.is", authType: "google", name: "Stína" });
    const sick = await googleUser("sick@a.is");
    const sister = await googleUser("sister@a.is");
    const quiet = await googleUser("quiet@a.is");
    for (const u of [sick, sister, quiet]) await seedStaff(A, u.uid, { role: "staff", email: u.uid + "@a.is", authType: "google", name: u.uid });
    const ids = { staff: await seedShift(staff.uid, "Stína"), sick: await seedShift(sick.uid, "sick"), sister: await seedShift(sister.uid, "sister"), quiet: await seedShift(quiet.uid, "quiet") };
    // Sick for the planned shift (recorded from the plan).
    expect((await call(absences.POST, { slug: "alpha", path: "absences", method: "POST", token: owner.token, body: { uid: sick.uid, shiftId: ids.sick } })).status).toBe(200);
    // Clocked in at a sister company of the same group at 18:50.
    await seedCompany("compC", "gamma", { groupId: A });
    await seedStaff("compC", sister.uid, { role: "staff", authType: "google" });
    await setState("compC", sister.uid, `${DAY}T18:50:00Z`, true);
    // Push off, but e-mail on, for the quiet one; Stína wants e-mail too.
    await call(pushRoute.PATCH, { slug: "alpha", path: "push", method: "PATCH", token: quiet.token, body: { push: false, email: true } });
    await call(pushRoute.PATCH, { slug: "alpha", path: "push", method: "PATCH", token: staff.token, body: { email: true } });
    await call(pushRoute.POST, { slug: "alpha", path: "push", method: "POST", token: staff.token, body: { subscription: sub(1) } });
    await call(pushRoute.POST, { slug: "alpha", path: "push", method: "POST", token: quiet.token, body: { subscription: sub(3) } });

    const s = await runReminderTick(T(`${DAY}T18:55:00Z`));
    expect(s.sent).toEqual({ shift_start: 2, no_show: 0, forgot_out: 0 }); // Stína and quiet; not sick, not sister
    expect([s.push, s.mail]).toEqual([1, 2]);
    expect((await pushed()).map((x) => x.uid)).toEqual([staff.uid]);
    const mails = (await adminDb.collection("tv_test_mail").get()).docs.map((d) => d.data().to).sort();
    expect(mails).toEqual([quiet.uid + "@a.is", "staff@a.is"]);
    const claimed = (await adminDb.collection(`tv_companies/${A}/reminders`).get()).docs.map((d) => d.id).sort();
    expect(claimed).toEqual([`start_${ids.quiet}`, `start_${ids.staff}`].sort());
  });
});

describe("launin mín: a person's own pay, live", () => {
  it("folds the period into payslip rows that add up, holiday pay apart, and tells nobody else's", async () => {
    await seedTerms(A, staff.uid);
    await seedPunch(A, staff.uid, "in", `${dayIn(3)}T19:00:00Z`);
    await seedPunch(A, staff.uid, "out", `${dayIn(4)}T01:00:00Z`);
    const r = await call(payMe.GET, { slug: "alpha", path: "pay/me", token: staff.token, query: `period=${LAST}` });
    expect(r.status).toBe(200);
    expect(r.body.period).toMatchObject({ key: LAST, startDate: P.startDate, endDateInclusive: P.endDateInclusive });
    expect(r.body.hours).toBe(6);
    expect(typeof r.body.grossCents).toBe("number");
    expect(r.body.grossCents as number).toBeGreaterThan(0);
    const rows = r.body.rows as { key: string; hours: number; amountCents: number }[];
    expect(rows.reduce((s, x) => s + x.hours, 0)).toBeCloseTo(6, 5);
    expect(rows.reduce((s, x) => s + x.amountCents, 0)).toBe(r.body.grossCents);
    expect(rows.every((x) => ["day", "p33", "p45", "p55", "p90"].includes(x.key))).toBe(true);
    expect(r.body.orlofBp as number).toBeGreaterThanOrEqual(1017);
    expect(r.body.orlofCents as number).toBeGreaterThan(0);
    expect(r.body).not.toHaveProperty("cost");
    // The manager asking the same endpoint gets the manager's own (empty) pay — never the staff member's.
    const m = await call(payMe.GET, { slug: "alpha", path: "pay/me", token: manager.token, query: `period=${LAST}&uid=${staff.uid}` });
    expect(m.status).toBe(200);
    expect([m.body.hours, m.body.grossCents, m.body.rows]).toEqual([0, 0, []]);
    expect((await call(payMe.GET, { slug: "alpha", path: "pay/me", token: staff.token, query: "period=2026-13" })).status).toBe(400);
    expect((await call(payMe.GET, { slug: "alpha", path: "pay/me", token: outsider.token })).status).toBe(403);
  });

  it("says in plain words why pay cannot be calculated, and projects the planned shifts still ahead", async () => {
    // Punches but no terms: blocked, with the reason the person can act on.
    await seedPunch(A, staff.uid, "in", `${dayIn(5)}T10:00:00Z`);
    await seedPunch(A, staff.uid, "out", `${dayIn(5)}T14:00:00Z`);
    const r = await call(payMe.GET, { slug: "alpha", path: "pay/me", token: staff.token, query: `period=${LAST}` });
    expect(r.body.status).toBe("blocked");
    expect(r.body.grossCents).toBeNull();
    expect(r.body.hours).toBe(4);
    const codes = (r.body.issues as { code: string; textIs: string }[]);
    expect(codes.some((i) => i.code === "missing_terms" && i.textIs.includes("vaktstjóra"))).toBe(true);

    // With terms: a planned shift tomorrow is projected onto the current period (when tomorrow is still inside it).
    await seedTerms(A, staff.uid);
    const cur = periodContaining(Date.now());
    const tomorrow = new Date(Date.now() + 86_400_000).toISOString().slice(0, 10);
    await adminDb.collection("tv_companies").doc(A).collection("shifts").add({ uid: staff.uid, name: "staff", date: tomorrow, startTime: "18:00", endTime: "00:00", status: "scheduled", source: "single" });
    const p = await call(payMe.GET, { slug: "alpha", path: "pay/me", token: staff.token });
    expect(p.status).toBe(200);
    expect((p.body.period as { key: string }).key).toBe(cur.key);
    const projected = p.body.projected as { shifts: number; hours: number; grossCents: number | null };
    if (tomorrow <= cur.endDateInclusive) {
      expect(projected.shifts).toBe(1);
      expect(projected.hours).toBe(6);
      expect(projected.grossCents as number).toBeGreaterThan(0);
    } else {
      expect(projected.shifts).toBe(0);
    }
  });
});

describe("launakostnaður úr planinu: planned against actual, admin and owner only", () => {
  const A_DAY = dayIn(8);
  const addShift = (uid: string, date: string, startTime: string, endTime: string) =>
    adminDb.collection("tv_companies").doc(A).collection("shifts").add({ uid, name: uid, date, startTime, endTime, status: "scheduled", source: "single" });

  it("prices every planned shift and every worked span of the range, per day and per person", async () => {
    await seedTerms(A, staff.uid);
    await seedTerms(A, manager.uid);
    await addShift(staff.uid, A_DAY, "18:00", "00:00");
    await addShift(manager.uid, A_DAY, "12:00", "18:00");
    await addShift(staff.uid, dayIn(9), "18:00", "02:00");
    // Worked: staff did 19:00–01:00 on A_DAY instead of 18–24.
    await seedPunch(A, staff.uid, "in", `${A_DAY}T19:00:00Z`);
    await seedPunch(A, staff.uid, "out", `${dayIn(9)}T01:00:00Z`);
    const r = await call(planCost.GET, { slug: "alpha", path: "plan-cost", token: admin.token, query: `from=${A_DAY}&to=${dayIn(14)}` });
    expect(r.status).toBe(200);
    const v = r.body as { planned: { total: Record<string, number>; byDay: { date: string; items: number; hours: number; costCents: number }[]; byPerson: { uid: string; hours: number; costCents: number }[] }; actual: { total: Record<string, number>; byDay: { date: string; hours: number }[] }; unpricedPeople: string[] };
    expect(v.planned.byDay.length).toBe(7);
    expect(v.planned.total.items).toBe(3);
    expect(v.planned.total.hours).toBe(20);
    expect(v.planned.total.unpriced).toBe(0);
    expect(v.planned.total.grossCents).toBeGreaterThan(0);
    expect(v.planned.total.costCents).toBeGreaterThan(v.planned.total.grossCents);
    expect(v.planned.byDay[0]).toMatchObject({ date: A_DAY, items: 2, hours: 12 });
    expect(v.planned.byDay[1]).toMatchObject({ date: dayIn(9), items: 1, hours: 8 });
    expect(v.planned.byPerson.find((p) => p.uid === staff.uid)?.hours).toBe(14);
    // Actual: six worked hours, on the day the shift started.
    expect(v.actual.total.hours).toBe(6);
    expect(v.actual.total.costCents).toBeGreaterThan(0);
    expect(v.actual.byDay[0].hours).toBe(6);
    expect(v.actual.byDay[1].hours).toBe(0);
    expect(v.unpricedPeople).toEqual([]);
  });

  it("names people without terms instead of guessing, and refuses managers and bad ranges", async () => {
    await addShift(staff.uid, A_DAY, "18:00", "00:00");
    const r = await call(planCost.GET, { slug: "alpha", path: "plan-cost", token: owner.token, query: `from=${A_DAY}&to=${A_DAY}` });
    expect(r.status).toBe(200);
    expect((r.body.planned as { total: { costCents: number | null; unpriced: number } }).total).toMatchObject({ costCents: null, unpriced: 1 });
    expect(r.body.unpricedPeople).toEqual([staff.uid]);
    expect((await call(planCost.GET, { slug: "alpha", path: "plan-cost", token: manager.token, query: `from=${A_DAY}&to=${A_DAY}` })).status).toBe(403);
    expect((await call(planCost.GET, { slug: "alpha", path: "plan-cost", token: staff.token, query: `from=${A_DAY}&to=${A_DAY}` })).status).toBe(403);
    expect((await call(planCost.GET, { slug: "alpha", path: "plan-cost", token: admin.token, query: `from=${A_DAY}&to=${dayIn(60)}` })).status).toBe(400);
    expect((await call(planCost.GET, { slug: "alpha", path: "plan-cost", token: admin.token })).status).toBe(400);
  });
});

describe("dk Laun: the import file for the bookkeeper", () => {
  const ITEMS = { day: "1", p33: "21", p45: "22", p55: "23", p90: "24", overtime: "30", skriftir: "905" };
  const dk = (token: string, query: string) => call(dkExport.GET, { slug: "alpha", path: "payroll/export/dk", token, query });

  it("needs the launaliðanúmer mapping, then writes Kennitala;Deild;Nafn and one column per launaliður", async () => {
    await seedStaff(A, staff.uid, { role: "staff", email: "staff@a.is", authType: "google", name: "Stína Prófdóttir", ssn: "150690-2399" });
    await seedTerms(A, staff.uid);
    await seedPunch(A, staff.uid, "in", `${dayIn(3)}T19:00:00Z`);
    await seedPunch(A, staff.uid, "out", `${dayIn(4)}T01:00:00Z`);
    expect((await dk(admin.token, `period=${LAST}&draft=1`)).body.error).toBe("dk_items_not_configured");

    // Owner maps the rows; the settings round-trip keeps only valid codes.
    const s = await call(settings.PATCH, { slug: "alpha", path: "admin/settings", method: "PATCH", token: owner.token, body: { dkWageItems: { ...ITEMS, sickDay: " " }, dkDepartment: "10" } });
    expect(s.status).toBe(200);
    expect(s.body.dkWageItems).toEqual(ITEMS);
    expect((await call(settings.GET, { slug: "alpha", path: "admin/settings", token: admin.token })).body).toMatchObject({ dkWageItems: ITEMS, dkDepartment: "10" });
    expect((await call(settings.PATCH, { slug: "alpha", path: "admin/settings", method: "PATCH", token: owner.token, body: { dkWageItems: { day: "1;2" } } })).status).toBe(400);
    expect((await call(settings.PATCH, { slug: "alpha", path: "admin/settings", method: "PATCH", token: admin.token, body: { dkWageItems: ITEMS } })).status).toBe(403);

    // A locked period is required unless draft=1.
    expect((await dk(admin.token, `period=${LAST}`)).body.error).toBe("period_not_locked");
    const r = await dk(admin.token, `period=${LAST}&draft=1`);
    expect(r.status).toBe(200);
    expect(r.headers.get("Content-Type")).toContain("charset=utf-8");
    const lines = r.text.replace(/^﻿/, "").split("\r\n");
    expect(lines[0]).toBe("Kennitala;Deild;Nafn;1;21;22;23;24;30;905");
    const cells = lines[1].split(";");
    expect(cells.slice(0, 3)).toEqual(["1506902399", "10", "Stína Prófdóttir"]);
    const hours = cells.slice(3, 9).map((c) => (c === "" ? 0 : Number(c.replace(",", ".")))).reduce((a, b) => a + b, 0);
    expect(hours).toBeCloseTo(6, 5);
    expect(cells[9]).toBe("");
    expect(lines[2]).toBe("");
    const audit = await adminDb.collection(`tv_companies/${A}/auditLog`).where("action", "==", "payroll.export.dk").get();
    expect(audit.size).toBe(1);
    expect(audit.docs[0].data().after).toMatchObject({ rows: 1, forced: false, status: "draft" });

    // Latin-1 for an older dk that cannot read UTF-8.
    const a = await dk(admin.token, `period=${LAST}&draft=1&enc=ansi`);
    expect(a.headers.get("Content-Type")).toContain("windows-1252");
    expect((await dk(manager.token, `period=${LAST}&draft=1`)).status).toBe(403);
    expect((await dk(admin.token, "period=2026-13&draft=1")).status).toBe(400);
  });

  it("stops and names what would fall out — rows without a number, people without a kennitala — until forced", async () => {
    await seedStaff(A, staff.uid, { role: "staff", email: "staff@a.is", authType: "google", name: "Stína", ssn: "150690-2399" });
    await seedStaff(A, manager.uid, { role: "manager", email: "mgr@a.is", authType: "google", name: "Magnús" }); // no kennitala
    await seedTerms(A, staff.uid);
    await seedTerms(A, manager.uid);
    for (const u of [staff.uid, manager.uid]) {
      await seedPunch(A, u, "in", `${dayIn(5)}T10:00:00Z`);
      await seedPunch(A, u, "out", `${dayIn(5)}T16:00:00Z`);
    }
    await call(settings.PATCH, { slug: "alpha", path: "admin/settings", method: "PATCH", token: owner.token, body: { dkWageItems: { p33: "21" } } });
    const r = await dk(admin.token, `period=${LAST}&draft=1`);
    expect(r.status).toBe(409);
    expect(r.body.error).toBe("dk_export_incomplete");
    const unmapped = r.body.unmapped as { key: string; amount: number }[];
    expect(unmapped.map((u) => u.key)).toContain("day"); // 10–16 on a weekday is day rate; a weekend day lands in p45 — either way unmapped
    expect(unmapped.reduce((s, u) => s + u.amount, 0)).toBeCloseTo(12, 5);
    expect(r.body.missingKennitala).toEqual([]); // nothing of Magnús lands in a mapped column, so he is not even a row
    await call(settings.PATCH, { slug: "alpha", path: "admin/settings", method: "PATCH", token: owner.token, body: { dkWageItems: { day: "1", p45: "22" } } });
    const r2 = await dk(admin.token, `period=${LAST}&draft=1`);
    expect(r2.status).toBe(409);
    expect(r2.body.missingKennitala).toEqual(["Magnús"]);
    const forced = await dk(admin.token, `period=${LAST}&draft=1&force=1`);
    expect(forced.status).toBe(200);
    const lines = forced.text.replace(/^﻿/, "").split("\r\n").filter(Boolean);
    expect(lines.length).toBe(2); // header + Stína
    expect(lines[1].startsWith("1506902399;;Stína;")).toBe(true);
    expect(forced.headers.get("X-Dk-Rows")).toBe("1");
  });
});

describe("lausar vaktir: open shifts that staff take, first come first served", () => {
  const D = new Date(Date.now() + 5 * 86_400_000).toISOString().slice(0, 10);
  const sub = (n: number) => ({ endpoint: `https://push.example.test/open/${n}`, keys: { p256dh: "BExampleKeyExampleKeyExampleKey_12345678", auth: "authKeyExample0123" } });
  const pushedTags = async () => (await adminDb.collection("tv_test_push").get()).docs.map((d) => `${d.data().uid}:${d.data().tag}`).sort();
  const claim = (token: string, shiftId: string) => call(claimRoute.POST, { slug: "alpha", path: "schedule/claim", method: "POST", token, body: { shiftId } });
  const post = (token: string, body: Record<string, unknown>) => call(schedule.POST, { slug: "alpha", path: "schedule", method: "POST", token, body });

  it("a manager posts one, everyone is told, staff see it with no estimate, the first to take it gets it and the managers hear", async () => {
    await call(pushRoute.POST, { slug: "alpha", path: "push", method: "POST", token: staff.token, body: { subscription: sub(1) } });
    await call(pushRoute.POST, { slug: "alpha", path: "push", method: "POST", token: manager.token, body: { subscription: sub(2) } });
    const other = await googleUser("other@a.is");
    await seedStaff(A, other.uid, { role: "staff", email: "other@a.is", authType: "google", name: "Óli" });

    const c = await post(manager.token, { open: true, date: D, startTime: "19:00", endTime: "03:00", notes: "Bar" });
    expect(c.status).toBe(200);
    expect(c.body.open).toBe(true);
    const id = c.body.id as string;
    expect(await pushedTags()).toEqual([`${staff.uid}:open_${id}`]); // the posting manager is not told about their own post
    expect((await post(manager.token, { date: D, startTime: "19:00", endTime: "03:00" })).status).toBe(400); // no uid and not open

    for (const tok of [staff.token, manager.token]) {
      const g = await call(schedule.GET, { slug: "alpha", path: "schedule", token: tok, query: `from=${D}&to=${D}` });
      const sh = (g.body.shifts as { id: string; uid: string; status: string; estimate?: unknown }[]).find((s) => s.id === id)!;
      expect([sh.uid, sh.status, sh.estimate]).toEqual(["", "open", undefined]);
    }

    expect((await claim(other.token, id)).status).toBe(200);
    const second = await claim(staff.token, id);
    expect([second.status, second.body.error]).toEqual([409, "shift_taken"]);
    const doc = (await adminDb.doc(`tv_companies/${A}/shifts/${id}`).get()).data()!;
    expect([doc.uid, doc.name, doc.status, doc.claimedBy]).toEqual([other.uid, "Óli", "scheduled", other.uid]);
    expect((await adminDb.collection(`tv_companies/${A}/auditLog`).where("action", "==", "schedule.claim").get()).size).toBe(1);
    expect(await pushedTags()).toEqual([`${manager.uid}:claim_${id}`, `${staff.uid}:open_${id}`].sort());
    expect((await claim(staff.token, `tmpl_abc_${D}`)).status).toBe(400);
    expect((await claim(staff.token, "nope")).status).toBe(404);
  });

  it("refuses an overlap, too little rest and a shift already started; a manager can release a shift back to open", async () => {
    await call(pushRoute.POST, { slug: "alpha", path: "push", method: "POST", token: staff.token, body: { subscription: sub(1) } });
    const open = (await post(manager.token, { open: true, date: D, startTime: "19:00", endTime: "03:00" })).body.id as string;
    // Own shift 09–13 the same day: 6 h to the open shift — neither a break nor rest.
    const own = (await post(manager.token, { uid: staff.uid, date: D, startTime: "09:00", endTime: "13:00" })).body.id as string;
    const r1 = await claim(staff.token, open);
    expect([r1.status, r1.body.error]).toEqual([409, "short_rest"]);
    // Move the own shift to 20–00: overlap.
    await call(schedule.PATCH, { slug: "alpha", path: "schedule", method: "PATCH", token: manager.token, body: { shiftId: own, startTime: "20:00", endTime: "00:00" } });
    const r2 = await claim(staff.token, open);
    expect([r2.status, r2.body.error]).toEqual([409, "overlaps_own_shift"]);
    // Started: an open shift dated yesterday.
    const yesterday = new Date(Date.now() - 86_400_000).toISOString().slice(0, 10);
    const old = (await post(manager.token, { open: true, date: yesterday, startTime: "00:00", endTime: "01:00" })).body.id as string;
    expect((await claim(staff.token, old)).body.error).toBe("shift_started");

    // Release: the manager takes Stína off her 20–00 shift and offers it to everyone.
    expect((await call(schedule.PATCH, { slug: "alpha", path: "schedule", method: "PATCH", token: manager.token, body: { shiftId: own, open: true } })).status).toBe(200);
    const released = (await adminDb.doc(`tv_companies/${A}/shifts/${own}`).get()).data()!;
    expect([released.uid, released.name, released.status, released.releasedFrom]).toEqual(["", "", "open", staff.uid]);
    expect(await pushedTags()).toContain(`${staff.uid}:open_${own}`);
    // Assigning an open shift to someone by hand makes it a normal shift again.
    await call(schedule.PATCH, { slug: "alpha", path: "schedule", method: "PATCH", token: manager.token, body: { shiftId: own, uid: manager.uid } });
    expect((await adminDb.doc(`tv_companies/${A}/shifts/${own}`).get()).data()!.status).toBe("scheduled");
    expect((await claim(staff.token, own)).body.error).toBe("shift_taken");
  });
});
