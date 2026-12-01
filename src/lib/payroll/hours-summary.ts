// Hours by pay category — the columns the owner and the bookkeeper are used to
// (DV, 33%, 45%, 55%; 90% and overtime only when they occur) — summed from the
// pay lines per employee and per shift day. Sick leave keeps the same split in
// its own columns, so the bookkeeper sees which premiums the sick shift carried
// instead of a single number of hours. Pure, so the timesheet, the Excel summary
// and the tests all read the same numbers.

import type { PayLine } from "./calculate";
import { csvNumber, csvText } from "./csv";
import type { EmployeeResult } from "../server/payroll-service";

const HOUR = 3_600_000;

export interface HoursSummary {
  day: number;
  p33: number;
  p45: number;
  p55: number;
  p90: number;
  overtime: number;
  /** Sick leave paid as if worked (veikindi) — all of it, never in the worked window columns. */
  sick: number;
  /** The sick hours by the window the shift would have been paid in. */
  sickDay: number;
  sick33: number;
  sick45: number;
  sick55: number;
  sick90: number;
  /** Every paid hour: the window columns, overtime and sick leave add up to it. */
  total: number;
  /** Sum of the line amounts; null as soon as one line could not be priced. */
  grossCents: number | null;
}

export const emptySummary = (): HoursSummary => ({ day: 0, p33: 0, p45: 0, p55: 0, p90: 0, overtime: 0, sick: 0, sickDay: 0, sick33: 0, sick45: 0, sick55: 0, sick90: 0, total: 0, grossCents: 0 });

export type WindowColumn = "day" | "p33" | "p45" | "p55" | "p90" | "overtime";

/** The column a worked line's window belongs to (overtime first: a weekly-overtime line keeps no window). */
export function windowOf(l: PayLine): WindowColumn | null {
  if (l.overtime || l.kind === "day_overtime") return "overtime";
  if (l.kind === "day") return "day";
  if (l.kind === "evening") return "p33";
  if (l.kind === "night" || l.kind === "weekend" || l.kind === "helgidagur") return "p45";
  if (l.kind === "bar_night") return "p55";
  if (l.kind === "storhatid") return "p90";
  return null;
}

const SICK_COLUMN: Record<WindowColumn, keyof HoursSummary> = { day: "sickDay", p33: "sick33", p45: "sick45", p55: "sick55", p90: "sick90", overtime: "sickDay" };

export function addLine(s: HoursSummary, l: PayLine): HoursSummary {
  const h = l.durationMs / HOUR;
  if (h > 0) {
    const w = windowOf(l);
    if (l.absence) {
      s.sick += h;
      if (w) (s[SICK_COLUMN[w]] as number) += h;
    } else if (w) {
      s[w] += h;
    }
    s.total += h;
  }
  if (s.grossCents !== null) s.grossCents = l.amountCents === null ? null : s.grossCents + l.amountCents;
  return s;
}

export function addSummary(a: HoursSummary, b: HoursSummary): HoursSummary {
  return {
    day: a.day + b.day, p33: a.p33 + b.p33, p45: a.p45 + b.p45, p55: a.p55 + b.p55, p90: a.p90 + b.p90, overtime: a.overtime + b.overtime,
    sick: a.sick + b.sick, sickDay: a.sickDay + b.sickDay, sick33: a.sick33 + b.sick33, sick45: a.sick45 + b.sick45, sick55: a.sick55 + b.sick55, sick90: a.sick90 + b.sick90,
    total: a.total + b.total, grossCents: a.grossCents === null || b.grossCents === null ? null : a.grossCents + b.grossCents,
  };
}

export function summarizeLines(lines: PayLine[]): HoursSummary {
  return lines.reduce(addLine, emptySummary());
}

export interface DaySummary {
  /** The day the shift started: a night shift belongs to the evening it began. */
  date: string;
  lines: PayLine[];
  summary: HoursSummary;
}

/** Worked lines grouped by the day their shift started, in date order. Period-level lines (salary, adjustments) are left out. */
export function summarizeByDay(lines: PayLine[]): DaySummary[] {
  const startOf = new Map<string, string>();
  for (const l of lines) {
    if (l.durationMs <= 0) continue;
    const cur = startOf.get(l.sourceId);
    if (!cur || l.start < cur) startOf.set(l.sourceId, l.start);
  }
  const byDay = new Map<string, PayLine[]>();
  for (const l of lines) {
    if (l.durationMs <= 0) continue;
    const date = startOf.get(l.sourceId)!.slice(0, 10);
    const list = byDay.get(date) ?? [];
    list.push(l);
    byDay.set(date, list);
  }
  return [...byDay.entries()].sort((a, b) => a[0].localeCompare(b[0])).map(([date, ls]) => ({ date, lines: ls, summary: summarizeLines(ls) }));
}

export const SUMMARY_COLUMNS = [
  "timabil", "nafn", "kennitala", "dagsetning", "dv", "alag_33", "alag_45", "alag_55", "alag_90", "yfirvinna",
  "veikindi", "veikindi_dv", "veikindi_33", "veikindi_45", "veikindi_55", "veikindi_90", "samtals_klst", "laun_kr",
] as const;

/** The summary as a CSV: one row per shift day, then a SAMTALS row per employee. Same encoding as the payroll CSV. */
export function buildHoursSummaryCsv(periodKey: string, employees: EmployeeResult[]): string {
  const rows: string[] = [SUMMARY_COLUMNS.join(";")];
  const nums = (s: HoursSummary) =>
    [s.day, s.p33, s.p45, s.p55, s.p90, s.overtime, s.sick, s.sickDay, s.sick33, s.sick45, s.sick55, s.sick90, s.total].map((n) => csvNumber(n, 2))
      .concat(csvNumber(s.grossCents === null ? null : s.grossCents / 100, 2));
  for (const e of employees) {
    for (const d of summarizeByDay(e.calc.lines)) rows.push([csvText(periodKey), csvText(e.name), csvText(e.kennitala), csvText(d.date), ...nums(d.summary)].join(";"));
    rows.push([csvText(periodKey), csvText(e.name), csvText(e.kennitala), "SAMTALS", ...nums(summarizeLines(e.calc.lines))].join(";"));
  }
  return "﻿" + rows.join("\r\n") + "\r\n";
}
