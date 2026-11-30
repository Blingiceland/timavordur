// Absences paid as if worked — for now sick leave (veikindi). A sick shift is the
// shift the employee would have worked: the engine slices and prices it with the
// same time windows as work, labels the lines „Veikindi“ and keeps its hours
// apart from worked hours (no weekly overtime, no rest check). Pure; the API
// route and the store add persistence.

export type AbsenceKind = "sick";

/** An absence as the engine takes it (ms since epoch, half-open). */
export interface AbsenceInterval {
  id: string;
  kind: AbsenceKind;
  start: number;
  end: number;
}

const DAY = 24 * 3_600_000;

/** gr. 2.4.2 — a shift may in exceptional cases reach 16 hours; a sick shift is no longer. */
export const MAX_ABSENCE_HOURS = 16;

/**
 * The instant span of a sick shift given as date + HH:MM–HH:MM; an end time not
 * after the start is the next morning (a night shift). UTC is Icelandic time.
 */
export function absenceSpan(date: string, startTime: string, endTime: string): { start: number; end: number } {
  const start = Date.parse(`${date}T${startTime}:00Z`);
  let end = Date.parse(`${date}T${endTime}:00Z`);
  if (end <= start) end += DAY;
  return { start, end };
}

/** True when two half-open spans share any instant. */
export function spansOverlap(a: { start: number; end: number }, b: { start: number; end: number }): boolean {
  return a.start < b.end && b.start < a.end;
}

export const ABSENCE_LABEL: Record<AbsenceKind, { is: string; en: string }> = {
  sick: { is: "Veikindi", en: "Sick leave" },
};
