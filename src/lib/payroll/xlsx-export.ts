// Excel export of a pay period for the bookkeeper — the workbook the owner used to
// build by hand: sheet „Samantekt“ (hours per person by premium column, sick leave
// on its own row, the system's gross for comparison) and sheet „Vaktir“ (one row per
// shift day with clock-in and clock-out). The numbers are the engine's; a locked
// period exports its snapshot. Built with exceljs; nothing here touches Firestore.

import ExcelJS from "exceljs";
import type { PayLine } from "./calculate";
import { summarizeByDay, summarizeLines, type HoursSummary } from "./hours-summary";
import { periodFromKey } from "./punches";

export interface XlsxEmployee {
  name: string;
  kennitala: string;
  calc: { lines: PayLine[] };
}

export interface XlsxOptions {
  companyName: string;
  periodKey: string;
  status: "locked" | "draft";
  /** ISO time the period was locked, when it was. */
  lockedAt?: string | null;
}

export const SUMMARY_HEADER = ["Starfsmaður", "Kennitala", "Tegund", "DV", "33%", "45%", "55%", "90%", "Yfirvinna", "Samtals klst", "Brúttó kr alls skv. Tímaverði"] as const;
export const SHIFTS_HEADER = ["Starfsmaður", "Kennitala", "Dagsetning", "Vikudagur", "Inn", "Út", "Klst", "DV", "33%", "45%", "55%", "90%", "Yfirvinna", "Tegund", "Athugasemd"] as const;

const WEEKDAY = ["sun", "mán", "þri", "mið", "fim", "fös", "lau"];
const HEADER_FILL: ExcelJS.Fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFEEEEEE" } };

/** „25.11.–24.12.2026“ for a period key. */
export function periodLabel(key: string): string {
  const p = periodFromKey(key);
  const [sy, sm, sd] = p.startDate.split("-").map(Number);
  const [ey, em, ed] = p.endDateInclusive.split("-").map(Number);
  const startYear = sy === ey ? "" : `${sy}`;
  return `${sd}.${sm}.${startYear}–${ed}.${em}.${ey}`;
}

/** The file name for the download: ASCII-safe, one per venue and period. */
export function xlsxFileName(companyName: string, key: string, status: "locked" | "draft"): string {
  const venue = companyName.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^A-Za-z0-9]+/g, "_").replace(/^_|_$/g, "") || "fyrirtaeki";
  return `Timar_${venue}_${periodLabel(key).replace("–", "-")}${status === "locked" ? "" : "_DROG"}.xlsx`;
}

const worked = (s: HoursSummary) => [s.day, s.p33, s.p45, s.p55, s.p90, s.overtime];
const sick = (s: HoursSummary) => [s.sickDay, s.sick33, s.sick45, s.sick55, s.sick90, 0];
const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);
const hhmm = (iso: string) => iso.slice(11, 16);

function styleHeader(row: ExcelJS.Row) {
  row.eachCell((c) => { c.font = { bold: true }; c.fill = HEADER_FILL; });
}

/** The workbook as bytes (.xlsx). */
export async function buildPayrollXlsx(opts: XlsxOptions, employees: XlsxEmployee[]): Promise<Uint8Array<ArrayBuffer>> {
  const label = periodLabel(opts.periodKey);
  const wb = new ExcelJS.Workbook();
  wb.creator = "Tímavörður";
  wb.created = new Date();

  // ── Samantekt ────────────────────────────────────────────────────────────
  const ws = wb.addWorksheet("Samantekt", { views: [{ state: "frozen", ySplit: 4 }] });
  ws.getCell("A1").value = `${opts.companyName} · unnir tímar ${label}`;
  ws.getCell("A1").font = { bold: true, size: 13 };
  ws.getCell("A2").value = (opts.status === "locked"
    ? `Úr Tímaverði, læst uppgjör${opts.lockedAt ? " " + opts.lockedAt.slice(0, 10) : ""}`
    : "Úr Tímaverði, DRÖG, ekki læst uppgjör")
    + ". Klukkustundir í tugabrotum (6,5 = 6 klst 30 mín). Veikindi eru greidd eins og unnin vakt og sýnd sér.";
  ws.getRow(4).values = [...SUMMARY_HEADER];
  styleHeader(ws.getRow(4));

  const firstData = 5;
  const totals = { cols: [0, 0, 0, 0, 0, 0], hours: 0, gross: 0 };
  for (const e of employees) {
    const t = summarizeLines(e.calc.lines);
    const w = worked(t);
    const gross = t.grossCents === null ? null : Math.round(t.grossCents / 100);
    const r = ws.addRow([e.name, e.kennitala, "Unnið", ...w, null, gross]);
    r.getCell(10).value = { formula: `SUM(D${r.number}:I${r.number})`, result: sum(w) };
    w.forEach((v, i) => { totals.cols[i] += v; });
    totals.hours += sum(w);
    if (gross !== null) totals.gross += gross;
    if (t.sick > 0) {
      const s = sick(t);
      const sr = ws.addRow([e.name, e.kennitala, "Veikindi", ...s, null, null]);
      sr.getCell(10).value = { formula: `SUM(D${sr.number}:I${sr.number})`, result: sum(s) };
      s.forEach((v, i) => { totals.cols[i] += v; });
      totals.hours += sum(s);
    }
  }
  const lastData = ws.rowCount;
  ws.addRow([]);
  const totalRow = ws.addRow(["SAMTALS", "", ""]);
  const col = (i: number) => String.fromCharCode(64 + i);
  for (let i = 4; i <= 11; i++) {
    const result = i <= 9 ? totals.cols[i - 4] : i === 10 ? totals.hours : totals.gross;
    totalRow.getCell(i).value = lastData >= firstData ? { formula: `SUM(${col(i)}${firstData}:${col(i)}${lastData})`, result } : 0;
  }
  totalRow.eachCell((c) => { c.font = { bold: true }; });
  ws.addRow([]);
  ws.addRow(["Tímar eru íslenskur tími. 45% = nætur-, helgar- og helgidagaálag (sami taxti). Brúttó er útreikningur Tímavarðar eftir skráðum kjörum, til samanburðar við launakerfið."]);
  for (let rn = firstData; rn <= totalRow.number; rn++) {
    for (let i = 4; i <= 11; i++) ws.getRow(rn).getCell(i).numFmt = i === 11 ? "#,##0" : "0.00";
  }
  [30, 13, 10, 10, 10, 10, 10, 10, 11, 13, 24].forEach((w, i) => { ws.getColumn(i + 1).width = w; });

  // ── Vaktir ───────────────────────────────────────────────────────────────
  const vs = wb.addWorksheet("Vaktir", { views: [{ state: "frozen", ySplit: 1 }] });
  vs.getRow(1).values = [...SHIFTS_HEADER];
  styleHeader(vs.getRow(1));
  for (const e of employees) {
    // A shift day is the day the shift started (summarizeByDay); group the lines the same way for the in/out times.
    const startOf = new Map<string, string>();
    for (const l of e.calc.lines) {
      if (l.durationMs <= 0) continue;
      const cur = startOf.get(l.sourceId);
      if (!cur || l.start < cur) startOf.set(l.sourceId, l.start);
    }
    const byKey = new Map<string, PayLine[]>();
    for (const l of e.calc.lines) {
      if (l.durationMs <= 0) continue;
      const key = `${startOf.get(l.sourceId)!.slice(0, 10)}|${l.absence ? "Veikindi" : "Unnið"}`;
      byKey.set(key, [...(byKey.get(key) ?? []), l]);
    }
    for (const d of summarizeByDay(e.calc.lines)) {
      for (const kind of ["Unnið", "Veikindi"] as const) {
        const ls = byKey.get(`${d.date}|${kind}`);
        if (!ls) continue;
        const starts = ls.map((l) => l.start).sort();
        const ends = ls.map((l) => l.end).sort();
        const shifts = new Set(ls.map((l) => l.sourceId)).size;
        const nums = kind === "Unnið" ? worked(d.summary) : sick(d.summary);
        const date = new Date(`${d.date}T00:00:00Z`);
        const r = vs.addRow([e.name, e.kennitala, date, WEEKDAY[date.getUTCDay()], hhmm(starts[0]), hhmm(ends[ends.length - 1]), null, ...nums, kind, shifts > 1 ? `${shifts} vaktir sama dag, sýndar sem ein` : ""]);
        r.getCell(7).value = { formula: `SUM(H${r.number}:M${r.number})`, result: sum(nums) };
        r.getCell(3).numFmt = "dd.mm.yyyy";
        for (let i = 7; i <= 13; i++) r.getCell(i).numFmt = "0.00";
      }
    }
  }
  if (vs.rowCount > 1) vs.autoFilter = { from: "A1", to: `O${vs.rowCount}` };
  [30, 13, 12, 9, 7, 7, 8, 9, 9, 9, 9, 9, 10, 10, 28].forEach((w, i) => { vs.getColumn(i + 1).width = w; });

  const out = await wb.xlsx.writeBuffer();
  const bytes = new Uint8Array(new ArrayBuffer(out.byteLength));
  bytes.set(new Uint8Array(out as ArrayBuffer));
  return bytes;
}
