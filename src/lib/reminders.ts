// Pure rule for the three reminders: which ones fall due at `now`, given the
// plan and the punch states. No I/O; the service around it loads the data,
// claims each reminder once (its id) and delivers it.
//
//   shift_start — to the employee, shortly before a planned shift they have not
//                 clocked in for.
//   no_show     — to the managers, when the employee is still not clocked in a
//                 while after the planned start. Never for stale shifts.
//   forgot_out  — to the employee, when they are still clocked in well after the
//                 planned end (or, without a plan, for an unusually long time).

import { absenceSpan, spansOverlap } from "./payroll/absences";

export const SHIFT_START_LEAD_MIN = 10;
export const NO_SHOW_AFTER_MIN = 15;
/** After this many minutes past the start a no-show alert is stale and never sent. */
export const NO_SHOW_WINDOW_MIN = 90;
export const FORGOT_OUT_AFTER_MIN = 30;
/** Without a planned shift: still clocked in this long → remind. */
export const FORGOT_OUT_NO_PLAN_HOURS = 12;
/** Punch activity this close before the start counts as clocking in for the shift. */
export const CLOCK_IN_SLACK_HOURS = 3;

const MIN = 60_000;
const HOUR = 3_600_000;

export type ReminderKind = "shift_start" | "no_show" | "forgot_out";

export interface PlannedLite {
  id: string;
  uid: string;
  name: string;
  date: string;
  startTime: string;
  endTime: string;
}

export interface PunchStateLite {
  uid: string;
  open: boolean;
  lastAt: number | null;
  openSince: number | null;
}

/** A sick shift: a reminder is never sent for a shift the person is off sick from. */
export interface SickLite {
  uid: string;
  start: number;
  end: number;
  shiftId?: string | null;
}

export interface DueShift {
  id: string;
  date: string;
  startTime: string;
  endTime: string;
  startAt: number;
  endAt: number;
}

export interface DueReminder {
  /** Stable id — the same reminder is never sent twice. */
  id: string;
  kind: ReminderKind;
  uid: string;
  name: string;
  shift: DueShift | null;
  openSince: number | null;
}

const dueShift = (s: PlannedLite): DueShift => {
  const span = absenceSpan(s.date, s.startTime, s.endTime);
  return { id: s.id, date: s.date, startTime: s.startTime, endTime: s.endTime, startAt: span.start, endAt: span.end };
};

export function dueReminders(p: {
  now: number;
  shifts: PlannedLite[];
  states: PunchStateLite[];
  sick?: SickLite[];
  /** Ids already delivered (optional — the service may dedupe by claiming the id instead). */
  sent?: Set<string>;
}): DueReminder[] {
  const states = new Map(p.states.map((s) => [s.uid, s]));
  const sent = p.sent ?? new Set<string>();
  const sick = p.sick ?? [];
  const out: DueReminder[] = [];

  const isSick = (s: PlannedLite, span: DueShift) =>
    sick.some((a) => a.uid === s.uid && (a.shiftId === s.id || spansOverlap(a, { start: span.startAt, end: span.endAt })));
  const clockedInFor = (uid: string, startAt: number) => {
    const st = states.get(uid);
    return !!st && st.lastAt !== null && st.lastAt >= startAt - CLOCK_IN_SLACK_HOURS * HOUR;
  };

  const planned = p.shifts.map((s) => ({ s, span: dueShift(s) }));
  for (const { s, span } of planned) {
    if (isSick(s, span)) continue;
    const start = span.startAt;
    const startId = `start_${s.id}`;
    if (p.now >= start - SHIFT_START_LEAD_MIN * MIN && p.now < start && !clockedInFor(s.uid, start) && !sent.has(startId)) {
      out.push({ id: startId, kind: "shift_start", uid: s.uid, name: s.name, shift: span, openSince: null });
    }
    const noShowId = `noshow_${s.id}`;
    if (
      p.now >= start + NO_SHOW_AFTER_MIN * MIN && p.now < start + NO_SHOW_WINDOW_MIN * MIN &&
      !clockedInFor(s.uid, start) && !sent.has(noShowId)
    ) {
      out.push({ id: noShowId, kind: "no_show", uid: s.uid, name: s.name, shift: span, openSince: null });
    }
  }

  for (const st of p.states) {
    if (!st.open || st.openSince === null) continue;
    const openSince = st.openSince;
    const id = `out_${st.uid}_${openSince}`;
    if (sent.has(id)) continue;
    // The planned shift this open session belongs to: the one starting closest to the punch-in.
    const mine = planned
      .filter((x) => x.s.uid === st.uid && Math.abs(x.span.startAt - openSince) <= CLOCK_IN_SLACK_HOURS * HOUR)
      .sort((a, b) => Math.abs(a.span.startAt - openSince) - Math.abs(b.span.startAt - openSince))[0];
    if (mine) {
      if (p.now >= mine.span.endAt + FORGOT_OUT_AFTER_MIN * MIN) {
        out.push({ id, kind: "forgot_out", uid: st.uid, name: mine.s.name, shift: mine.span, openSince });
      }
    } else if (p.now >= openSince + FORGOT_OUT_NO_PLAN_HOURS * HOUR) {
      out.push({ id, kind: "forgot_out", uid: st.uid, name: "", shift: null, openSince });
    }
  }
  return out;
}
