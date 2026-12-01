// Veikindaréttur — the paid sick days an employee has on a given day.
//
// gr. 8.1 kjarasamnings SA og Eflingar (the hotel and restaurant agreement follows
// the main agreement here):
//   fyrsta starfsár:  2 dagar á staðgengilslaunum fyrir hvern unninn mánuð
//   eftir 1 árs starf: 1 mánuður á staðgengilslaunum
//   eftir 2 ára starf: 1 mánuður á staðgengilslaunum + 1 mánuður á dagvinnulaunum
//   eftir 3 ára starf: 1 mánuður á staðgengilslaunum + 2 mánuðir á dagvinnulaunum
//   eftir 5 ára starf: 1 mán. staðgengilslaun + 1 mán. fullt dagvinnukaup (dagvinnulaun,
//                      bónus og vaktaálög — the same as staðgengilslaun for an hourly shift
//                      worker without overtime) + 2 mán. dagvinnulaun
// gr. 8.1.7: the right is a total for every 12-month period — the sick days paid in the
// 12 months before the day are deducted from the accrued days.
//
// Months → days follow SA's guidance „Útreikningur veikindaréttar“: one month is 21,67
// working days for someone who works every weekday, and for other patterns the days
// are scaled by (average worked days per week ÷ 5), so a bartender working two nights a
// week after a year has 21,67 × 2/5 ≈ 8,7 sick shifts. The pattern is read from the
// shifts actually worked in the window (sick days count as work days). Not handled:
// unpaid spells inside the window (gr. 8.1.7 skýring), the right carried over from a
// previous employer after five years (gr. 8.1.6), and children's sickness (gr. 8.3).
//
// Pure: the server service gathers the dates, the API route and the timesheet show it.

import { fullMonthsBetween } from "./terms";

export type SickTier = "first_year" | "y1" | "y2" | "y3" | "y5";

/** 5 days × 52 weeks ÷ 12 months. */
export const WORKDAYS_PER_MONTH = 21.67;
/** With less history than this (days) the work pattern is taken as a full week. */
export const MIN_PATTERN_DAYS = 28;

interface TierRule { tier: SickTier; minMonths: number; fullPayMonths: number; dayPayMonths: number; label: { is: string; en: string } }

const TIERS: TierRule[] = [
  { tier: "y5", minMonths: 60, fullPayMonths: 2, dayPayMonths: 2, label: { is: "eftir 5 ára starf", en: "after 5 years" } },
  { tier: "y3", minMonths: 36, fullPayMonths: 1, dayPayMonths: 2, label: { is: "eftir 3 ára starf", en: "after 3 years" } },
  { tier: "y2", minMonths: 24, fullPayMonths: 1, dayPayMonths: 1, label: { is: "eftir 2 ára starf", en: "after 2 years" } },
  { tier: "y1", minMonths: 12, fullPayMonths: 1, dayPayMonths: 0, label: { is: "eftir 1 árs starf", en: "after 1 year" } },
];
const FIRST_YEAR = { is: "fyrsta starfsár", en: "first year of employment" };

export interface SickEntitlementInput {
  employerStartDate: string | null;
  /** The day asked about (YYYY-MM-DD). */
  date: string;
  /** Days on which a sick shift was paid (active records); any range, filtered here. */
  sickDates: string[];
  /** Days on which a shift was worked (the day it started); any range, filtered here. */
  workDates: string[];
}

export interface SickEntitlement {
  ok: true;
  date: string;
  /** First day of the 12-month window that ends on `date`. */
  windowFrom: string;
  tier: SickTier;
  tierLabel: { is: string; en: string };
  companyMonths: number;
  /** Worked days per week on average over the window; null with too little history. */
  avgDaysPerWeek: number | null;
  /** avgDaysPerWeek ÷ 5, capped at 1; 1 when the pattern is unknown. */
  patternFactor: number;
  /** The days for a full five-day week, before the pattern factor. */
  fullWeekDays: number;
  entitledDays: number;
  /** Of the entitled days, those on staðgengilslaun (paid as if worked). */
  fullPayDays: number;
  /** Of the entitled days, those on dagvinnulaun only. */
  dayPayDays: number;
  usedDays: number;
  usedDates: string[];
  remainingDays: number;
  remainingFullPayDays: number;
  /** Less than one whole day left: another sick day exceeds the entitlement. */
  exhausted: boolean;
  /** How the agreement pays the next sick day. */
  nextDayBasis: "full" | "day" | "none";
}

export interface SickEntitlementUnknown {
  ok: false;
  reason: "missing_employer_start_date";
  date: string;
  windowFrom: string;
  usedDays: number;
  usedDates: string[];
}

export type SickEntitlementResult = SickEntitlement | SickEntitlementUnknown;

const DAY = 24 * 3_600_000;
const parts = (d: string) => d.split("-").map(Number) as [number, number, number];
const iso = (ms: number) => new Date(ms).toISOString().slice(0, 10);
const utc = (d: string) => Date.parse(`${d}T00:00:00Z`);
const round2 = (x: number) => Math.round(x * 100) / 100;

/** The same day `n` months earlier, clamped to the month's length (2028-02-29 → 2027-02-28). */
export function monthsBefore(date: string, n: number): string {
  const [y, m, d] = parts(date);
  const total = y * 12 + (m - 1) - n;
  const ny = Math.floor(total / 12);
  const nm = total - ny * 12 + 1;
  const last = new Date(Date.UTC(ny, nm, 0)).getUTCDate();
  return iso(Date.UTC(ny, nm - 1, Math.min(d, last)));
}

/** First day of the 12 months that end on `date` (inclusive). */
export const sickWindowFrom = (date: string) => iso(utc(monthsBefore(date, 12)) + DAY);

export function sickEntitlementOn(input: SickEntitlementInput): SickEntitlementResult {
  const { date } = input;
  const windowFrom = sickWindowFrom(date);
  const inWindow = (d: string) => d >= windowFrom && d <= date;
  const usedDates = [...new Set(input.sickDates.filter(inWindow))].sort();
  const start = input.employerStartDate;
  if (!start) return { ok: false, reason: "missing_employer_start_date", date, windowFrom, usedDays: usedDates.length, usedDates };

  const companyMonths = fullMonthsBetween(start, date);
  const rule = TIERS.find((t) => companyMonths >= t.minMonths) ?? null;

  // The work pattern over the window (or since the start, when shorter).
  const patternFrom = start > windowFrom ? start : windowFrom;
  const spanDays = Math.round((utc(date) - utc(patternFrom)) / DAY) + 1;
  let avgDaysPerWeek: number | null = null;
  let patternFactor = 1;
  if (spanDays >= MIN_PATTERN_DAYS) {
    const workDays = new Set([...input.workDates, ...input.sickDates].filter((d) => d >= patternFrom && d <= date));
    avgDaysPerWeek = round2(workDays.size / (spanDays / 7));
    patternFactor = Math.min(1, avgDaysPerWeek / 5);
  }

  const fullPayWeek = rule ? rule.fullPayMonths * WORKDAYS_PER_MONTH : 2 * companyMonths;
  const dayPayWeek = rule ? rule.dayPayMonths * WORKDAYS_PER_MONTH : 0;
  const fullPayDays = round2(fullPayWeek * patternFactor);
  const dayPayDays = round2(dayPayWeek * patternFactor);
  const entitledDays = round2((fullPayWeek + dayPayWeek) * patternFactor);
  const usedDays = usedDates.length;
  const remainingDays = Math.max(0, round2(entitledDays - usedDays));
  const remainingFullPayDays = Math.max(0, round2(fullPayDays - usedDays));
  const exhausted = remainingDays < 1;
  return {
    ok: true, date, windowFrom, tier: rule?.tier ?? "first_year", tierLabel: rule?.label ?? FIRST_YEAR, companyMonths,
    avgDaysPerWeek, patternFactor: round2(patternFactor), fullWeekDays: round2(fullPayWeek + dayPayWeek),
    entitledDays, fullPayDays, dayPayDays, usedDays, usedDates, remainingDays, remainingFullPayDays, exhausted,
    nextDayBasis: exhausted ? "none" : remainingFullPayDays >= 1 ? "full" : "day",
  };
}
