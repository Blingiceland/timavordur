// The import file for the dk payroll system (dk Laun), in the layout dk documents
// for "Lesa úr CSV-skrá inn í launakeyrslu": one row per employee with the
// columns Kennitala; Deild; Nafn; then one column per launaliður, the
// bookkeeper's launaliðanúmer as the header and the units (hours) in the cells.
// Which of our pay rows goes to which launaliðanúmer is the company's setting
// `dkWageItems`; rows with no number are left out and reported, never guessed.
// Pure; the route reads the locked period and encodes the text.

import { csvNumber, csvText } from "./csv";
import type { HoursSummary } from "./hours-summary";

export const DK_ITEM_KEYS = ["day", "p33", "p45", "p55", "p90", "overtime", "sickDay", "sick33", "sick45", "sick55", "sick90", "skriftir"] as const;
export type DkItemKey = (typeof DK_ITEM_KEYS)[number];

export const DK_ITEM_LABELS: Record<DkItemKey, { is: string; en: string; unit: "klst" | "kr" }> = {
  day: { is: "Dagvinna", en: "Day rate", unit: "klst" },
  p33: { is: "Vaktaálag 33%", en: "Shift premium 33%", unit: "klst" },
  p45: { is: "Vaktaálag 45% (nótt, helgi, helgidagur)", en: "Shift premium 45% (night, weekend, holiday)", unit: "klst" },
  p55: { is: "Vaktaálag 55% (kráarnótt)", en: "Shift premium 55% (bar night)", unit: "klst" },
  p90: { is: "Stórhátíðarálag 90%", en: "Major holiday premium 90%", unit: "klst" },
  overtime: { is: "Yfirvinna", en: "Overtime", unit: "klst" },
  sickDay: { is: "Veikindi · dagvinna", en: "Sick leave · day rate", unit: "klst" },
  sick33: { is: "Veikindi · 33%", en: "Sick leave · 33%", unit: "klst" },
  sick45: { is: "Veikindi · 45%", en: "Sick leave · 45%", unit: "klst" },
  sick55: { is: "Veikindi · 55%", en: "Sick leave · 55%", unit: "klst" },
  sick90: { is: "Veikindi · 90%", en: "Sick leave · 90%", unit: "klst" },
  skriftir: { is: "Skriftir (frádráttur, kr)", en: "Bar tab (deduction, kr)", unit: "kr" },
};

/** A launaliðanúmer as dk accepts it in the header: short, no separators. */
export const DK_CODE_RE = /^[A-Za-z0-9._-]{1,20}$/;

export type DkWageItems = Partial<Record<DkItemKey, string>>;

/** Validate the settings payload: known keys only, each a code or empty (= not exported). */
export function cleanDkWageItems(v: unknown): DkWageItems | null {
  if (!v || typeof v !== "object" || Array.isArray(v)) return null;
  const out: DkWageItems = {};
  for (const [k, raw] of Object.entries(v as Record<string, unknown>)) {
    if (!(DK_ITEM_KEYS as readonly string[]).includes(k)) return null;
    if (typeof raw !== "string") return null;
    const code = raw.trim();
    if (code === "") continue;
    if (!DK_CODE_RE.test(code)) return null;
    out[k as DkItemKey] = code;
  }
  return out;
}

export interface DkEmployee {
  uid: string;
  name: string;
  kennitala: string;
  summary: HoursSummary;
  /** Bar tab of the period, to be deducted (positive cents). */
  skriftirCents: number;
}

export interface DkCsvResult {
  /** The file text without BOM: header + one row per employee with something to pay. */
  csv: string;
  /** The launaliðanúmer columns, in our row order. */
  columns: string[];
  rows: number;
  /** Our rows that have hours (or kr) in this period but no launaliðanúmer — they are NOT in the file. */
  unmapped: { key: DkItemKey; amount: number }[];
  /** Employees left out because their kennitala is missing or malformed. */
  missingKennitala: string[];
}

function amountOf(e: DkEmployee, key: DkItemKey): number {
  if (key === "skriftir") return Math.round(e.skriftirCents) / 100;
  return e.summary[key];
}

export const kennitalaDigits = (s: string) => s.replace(/\D/g, "");

export function buildDkCsv(p: { items: DkWageItems; department: string; employees: DkEmployee[] }): DkCsvResult {
  // Column per distinct code, in our key order; several keys may share one code (summed).
  const columns: string[] = [];
  const keysByCode = new Map<string, DkItemKey[]>();
  for (const key of DK_ITEM_KEYS) {
    const code = p.items[key];
    if (!code) continue;
    if (!keysByCode.has(code)) { keysByCode.set(code, []); columns.push(code); }
    keysByCode.get(code)!.push(key);
  }

  const unmappedTotals = new Map<DkItemKey, number>();
  const missingKennitala: string[] = [];
  const lines: string[] = [["Kennitala", "Deild", "Nafn", ...columns].map(csvText).join(";")];
  let rows = 0;

  for (const e of p.employees) {
    for (const key of DK_ITEM_KEYS) {
      if (p.items[key]) continue;
      const a = amountOf(e, key);
      if (a > 0) unmappedTotals.set(key, (unmappedTotals.get(key) ?? 0) + a);
    }
    const kt = kennitalaDigits(e.kennitala);
    const cells = columns.map((code) => {
      const keys = keysByCode.get(code)!;
      const hours = keys.filter((k): k is Exclude<DkItemKey, "skriftir"> => k !== "skriftir").reduce((s, k) => s + e.summary[k], 0);
      const kr = keys.includes("skriftir") ? amountOf(e, "skriftir") : 0;
      const total = hours + kr;
      if (total === 0) return "";
      return csvNumber(total, keys.includes("skriftir") && hours === 0 ? 0 : 2);
    });
    if (cells.every((c) => c === "")) continue;
    if (kt.length !== 10) { missingKennitala.push(e.name || e.uid); continue; }
    lines.push([kt, csvText(p.department), csvText(e.name), ...cells].join(";"));
    rows++;
  }

  return {
    csv: lines.join("\r\n") + "\r\n",
    columns,
    rows,
    unmapped: DK_ITEM_KEYS.filter((k) => unmappedTotals.has(k)).map((key) => ({ key, amount: Math.round(unmappedTotals.get(key)! * 100) / 100 })),
    missingKennitala,
  };
}

export type DkEncoding = "utf8" | "ansi";

/** Bytes for the download: UTF-8 with BOM (Excel-style), or Windows "ANSI" (Latin-1 covers Icelandic). */
export function encodeDkCsv(csv: string, enc: DkEncoding): Uint8Array<ArrayBuffer> {
  const buf = enc === "ansi" ? Buffer.from(csv, "latin1") : Buffer.concat([Buffer.from([0xef, 0xbb, 0xbf]), Buffer.from(csv, "utf8")]);
  const out = new Uint8Array(new ArrayBuffer(buf.length));
  out.set(buf);
  return out;
}
