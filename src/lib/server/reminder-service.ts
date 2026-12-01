// One tick of the reminder job: for every active company, work out which
// reminders fall due now (pure rule in lib/reminders.ts), claim each one by its
// id so it is sent once even when ticks overlap or run late, and deliver it by
// web push and/or e-mail according to the recipient's preferences.
//
// Group awareness: a person clocked in at a sister company (Dillon vs Pablo) is
// clocked in — their state is merged across the group before the rule runs.

import { Timestamp, type DocumentData } from "firebase-admin/firestore";
import { adminDb } from "../firebase-admin";
import { atLeast, companyFromDoc } from "../auth";
import { sendMail } from "../mail";
import { reportApiError } from "../report-error";
import { dueReminders, type DueReminder, type PunchStateLite, type ReminderKind, type SickLite } from "../reminders";
import type { Company, Role } from "../types";
import { loadAbsences } from "./absences-store";
import { pushConfigured, sendPush } from "./push";
import { loadSubscriptions, type PushSubscriptionRecord } from "./push-store";
import { companyRef, staffCol } from "./refs";
import { loadSchedule } from "./schedule-service";

const DAY = 86_400_000;
const ymd = (ms: number) => new Date(ms).toISOString().slice(0, 10);

/** Delivered reminders are kept this long (set a Firestore TTL policy on `expiresAt`). */
export const REMINDER_TTL_DAYS = 30;
export const remindersCol = (companyId: string) => companyRef(companyId).collection("reminders");

export interface ReminderPrefs {
  push: boolean;
  email: boolean;
}

/** Per-company preferences on the staff doc; push on and e-mail off unless chosen otherwise. */
export function reminderPrefs(staff: DocumentData | undefined): ReminderPrefs {
  const r = (staff?.reminders ?? {}) as { push?: unknown; email?: unknown };
  return { push: r.push !== false, email: r.email === true };
}

export interface TickSummary {
  at: string;
  companies: number;
  due: number;
  sent: Record<ReminderKind, number>;
  push: number;
  mail: number;
  /** Already claimed by an earlier tick. */
  skipped: number;
  /** Due but nobody to tell (no recipient with push or e-mail on). */
  unreachable: number;
}

interface Recipient {
  uid: string;
  name: string;
  role: Role;
  lang: "is" | "en";
  email: string | null;
  prefs: ReminderPrefs;
}

const hhmmFrom = (shift: DueReminder["shift"]) => ({ startTime: shift?.startTime ?? "", endTime: shift?.endTime ?? "" });

/** The notification text for one recipient. Exported for tests. */
export function reminderText(kind: ReminderKind, lang: "is" | "en", p: { companyName: string; name: string; startTime: string; endTime: string }): { title: string; body: string } {
  const is = lang !== "en";
  switch (kind) {
    case "shift_start":
      return { title: p.companyName, body: is ? `Vaktin þín byrjar kl. ${p.startTime}. Muna að stimpla inn.` : `Your shift starts at ${p.startTime}. Remember to clock in.` };
    case "no_show":
      return {
        title: is ? `${p.companyName}: ${p.name} ekki mætt` : `${p.companyName}: ${p.name} not in`,
        body: is ? `${p.name} hefur ekki stimplað inn — vaktin átti að byrja kl. ${p.startTime}.` : `${p.name} has not clocked in — the shift was to start at ${p.startTime}.`,
      };
    case "forgot_out":
      return {
        title: p.companyName,
        body: p.endTime
          ? (is ? `Þú ert enn með opna vakt — hún átti að enda kl. ${p.endTime}. Gleymdist að stimpla út?` : `You are still clocked in — the shift was to end at ${p.endTime}. Did you forget to clock out?`)
          : (is ? "Þú hefur verið með opna vakt í yfir 12 klst. Gleymdist að stimpla út?" : "You have been clocked in for over 12 hours. Did you forget to clock out?"),
      };
  }
}

function recipientFrom(d: DocumentData): Recipient {
  return {
    uid: d.uid, name: d.name || d.uid, role: (d.role as Role) || "staff", lang: d.language === "en" ? "en" : "is",
    email: typeof d.email === "string" && d.email.includes("@") ? d.email : null, prefs: reminderPrefs(d),
  };
}

/** Punch states of every company in a group, merged per person: open anywhere wins, else the latest punch. */
function mergeStates(companyIds: string[], byCompany: Map<string, Map<string, PunchStateLite>>): PunchStateLite[] {
  const merged = new Map<string, PunchStateLite>();
  for (const cid of companyIds) {
    for (const st of byCompany.get(cid)?.values() ?? []) {
      const cur = merged.get(st.uid);
      if (!cur || (st.open && !cur.open) || (st.open === cur.open && (st.lastAt ?? 0) > (cur.lastAt ?? 0))) merged.set(st.uid, st);
    }
  }
  return [...merged.values()];
}

async function loadStates(companyId: string): Promise<Map<string, PunchStateLite>> {
  const snap = await companyRef(companyId).collection("punchState").get();
  const out = new Map<string, PunchStateLite>();
  for (const d of snap.docs) {
    const x = d.data();
    out.set(d.id, { uid: d.id, open: !!x.open, lastAt: x.lastAt?.toMillis?.() ?? null, openSince: x.openSince?.toMillis?.() ?? null });
  }
  return out;
}

/** Claim the reminder id: true when this tick owns it, false when an earlier tick already did. */
async function claim(company: Company, d: DueReminder, recipients: Recipient[], now: number): Promise<boolean> {
  try {
    await remindersCol(company.id).doc(d.id).create({
      kind: d.kind, uid: d.uid, name: d.name, shiftId: d.shift?.id ?? null, date: d.shift?.date ?? ymd(d.openSince ?? now),
      startTime: d.shift?.startTime ?? null, endTime: d.shift?.endTime ?? null, openSince: d.openSince === null ? null : new Date(d.openSince).toISOString(),
      recipients: recipients.map((r) => r.uid), at: new Date(now).toISOString(), expiresAt: Timestamp.fromMillis(now + REMINDER_TTL_DAYS * DAY),
    });
    return true;
  } catch (e) {
    if ((e as { code?: unknown }).code === 6) return false; // ALREADY_EXISTS
    throw e;
  }
}

async function deliver(company: Company, d: DueReminder, recipients: Recipient[], subs: Map<string, PushSubscriptionRecord[]>): Promise<{ push: number; mail: number }> {
  let push = 0, mail = 0;
  const times = hhmmFrom(d.shift);
  for (const r of recipients) {
    const text = reminderText(d.kind, r.lang, { companyName: company.name, name: d.name, ...times });
    if (r.prefs.push && pushConfigured()) {
      const mine = subs.get(r.uid) ?? [];
      if (mine.length) push += (await sendPush(mine, { ...text, url: `/${company.slug}`, tag: d.id })).sent;
    }
    if (r.prefs.email && r.email) {
      const ok = await sendMail({ to: r.email, subject: text.title, text: `${text.body}\n\n${company.name} · Tímavörður`, html: `<p>${esc(text.body)}</p><p style="color:#555;font-size:13px">${esc(company.name)} · Tímavörður</p>` });
      if (ok.sent) mail++;
    }
  }
  return { push, mail };
}

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

async function tickCompany(company: Company, states: PunchStateLite[], now: number, sum: TickSummary): Promise<void> {
  const from = ymd(now - DAY), to = ymd(now + DAY);
  const [shifts, staffSnap, absences] = await Promise.all([
    loadSchedule(company.id, from, to),
    staffCol(company.id).where("status", "==", "approved").get(),
    loadAbsences(company.id, now - 2 * DAY, now + 2 * DAY),
  ]);
  const staff = new Map(staffSnap.docs.map((d) => [d.id, recipientFrom({ ...d.data(), uid: d.id })]));
  const sick: SickLite[] = [...absences.values()].flat().map((a) => ({ uid: a.uid, start: a.startAt, end: a.endAt, shiftId: a.shiftId }));
  const due = dueReminders({
    now,
    shifts: shifts.filter((s) => staff.has(s.uid)),
    states: states.filter((s) => staff.has(s.uid)),
    sick,
  });
  if (due.length === 0) return;
  sum.due += due.length;
  const managers = [...staff.values()].filter((r) => atLeast(r.role, "manager"));
  let subs: Map<string, PushSubscriptionRecord[]> | null = null;
  for (const d of due) {
    const person = staff.get(d.uid)!;
    const named = { ...d, name: d.name || person.name };
    const recipients = (d.kind === "no_show" ? managers.filter((m) => m.uid !== d.uid) : [person]).filter((r) => r.prefs.push || (r.prefs.email && r.email));
    if (!(await claim(company, named, recipients, now))) { sum.skipped++; continue; }
    sum.sent[d.kind]++;
    if (recipients.length === 0) { sum.unreachable++; continue; }
    subs ??= await loadSubscriptions([...staff.keys()]);
    const r = await deliver(company, named, recipients, subs);
    sum.push += r.push;
    sum.mail += r.mail;
  }
}

/** Run the reminder rule for every active company. Safe to call often; each reminder goes out once. */
export async function runReminderTick(now = Date.now()): Promise<TickSummary> {
  const sum: TickSummary = { at: new Date(now).toISOString(), companies: 0, due: 0, sent: { shift_start: 0, no_show: 0, forgot_out: 0 }, push: 0, mail: 0, skipped: 0, unreachable: 0 };
  const snap = await adminDb.collection("tv_companies").where("active", "==", true).get();
  const companies = snap.docs.map((d) => companyFromDoc(d.id, d.data())).filter((c) => c.status !== "suspended" && c.status !== "pending_review");
  sum.companies = companies.length;
  const statesByCompany = new Map<string, Map<string, PunchStateLite>>();
  await Promise.all(companies.map(async (c) => statesByCompany.set(c.id, await loadStates(c.id))));
  for (const c of companies) {
    const groupIds = companies.filter((x) => x.groupId === c.groupId).map((x) => x.id);
    try {
      await tickCompany(c, mergeStates(groupIds, statesByCompany), now, sum);
    } catch (err) {
      await reportApiError("cron reminders", err, { slug: c.slug });
    }
  }
  return sum;
}
