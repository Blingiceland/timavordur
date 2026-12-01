// Open shifts ("lausar vaktir"): a planned shift with nobody on it that any
// approved employee may take. The rule for taking one is pure and lives here;
// the API runs it inside a transaction so two people cannot take the same shift.

import { absenceSpan, spansOverlap } from "./payroll/absences";
import { BREAK_MAX_HOURS } from "./payroll/calculate";

/** Minimum rest between two shifts (gr. 2.4.2); a gap of at most BREAK_MAX_HOURS is a break, not rest. */
export const REST_HOURS = 11;
const HOUR = 3_600_000;

export interface ShiftLite {
  id: string;
  uid: string;
  date: string;
  startTime: string;
  endTime: string;
  status: string;
}

/** A shift is open when it has no employee; `status: "open"` is written alongside for clarity. */
export const isOpenShift = (s: { uid: string; status?: string }) => s.uid === "" || s.status === "open";

export type ClaimError = "shift_not_open" | "shift_started" | "overlaps_own_shift" | "short_rest";

export type ClaimCheck = { ok: true } | { ok: false; error: ClaimError; detail?: string };

/**
 * May this person take the open shift, given their own planned shifts around it?
 * - the shift must still be open and not yet started
 * - it may not overlap a shift they already have
 * - the gap to a neighbouring shift must be a break (≤ 4 h) or proper rest (≥ 11 h)
 */
export function canClaim(p: { shift: ShiftLite; mine: ShiftLite[]; now: number }): ClaimCheck {
  const { shift } = p;
  if (!isOpenShift(shift) || shift.status === "cancelled") return { ok: false, error: "shift_not_open" };
  const span = absenceSpan(shift.date, shift.startTime, shift.endTime);
  if (span.start <= p.now) return { ok: false, error: "shift_started" };
  for (const m of p.mine) {
    if (m.status === "cancelled" || m.id === shift.id) continue;
    const ms = absenceSpan(m.date, m.startTime, m.endTime);
    if (spansOverlap(ms, span)) return { ok: false, error: "overlaps_own_shift", detail: `${m.date} ${m.startTime}–${m.endTime}` };
    const gap = ms.end <= span.start ? span.start - ms.end : ms.start - span.end;
    if (gap > BREAK_MAX_HOURS * HOUR && gap < REST_HOURS * HOUR) {
      return { ok: false, error: "short_rest", detail: `${m.date} ${m.startTime}–${m.endTime}` };
    }
  }
  return { ok: true };
}
