import { describe, it, expect } from "vitest";
import ExcelJS from "exceljs";
import { buildPayrollXlsx, periodLabel, SHIFTS_HEADER, SUMMARY_HEADER, xlsxFileName } from "./xlsx-export";
import { calculateEmployeePeriod } from "./calculate";
import { summarizeLines } from "./hours-summary";
import { periodFromKey } from "./punches";
import type { EmploymentTerms } from "./terms";

const terms: EmploymentTerms = {
  id: "t", uid: "u", effectiveFrom: "2026-01-01", recordedAt: "2026-01-01T00:00:00Z", recordedBy: "x", reason: "x", status: "active",
  agreementId: "efling_sa_hotel", workingArrangement: "shift", payType: "hourly", employmentPercentage: 100, wageClass: 6,
  managementRole: false, birthDate: "1990-01-01", employerStartDate: "2024-01-01", priorIndustryMonths: null, experienceVerifiedOn: null,
  stepOverride: null, personalDayRate: null, monthlySalary: null, fixedAdditions: [], orlofOverrideBp: null,
};

const num = (v: ExcelJS.CellValue): number => {
  if (typeof v === "number") return v;
  if (v && typeof v === "object" && "result" in v) return Number(v.result);
  return NaN;
};

async function load(bytes: Uint8Array) {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(bytes.buffer as ArrayBuffer);
  return wb;
}

describe("Excel export", () => {
  it("names the period and the file", () => {
    expect(periodLabel("2026-11")).toBe("25.11.–24.12.2026");
    expect(periodLabel("2026-12")).toBe("25.12.2026–24.1.2027");
    expect(xlsxFileName("Pablo Discobar", "2026-11", "locked")).toBe("Timar_Pablo_Discobar_25.11.-24.12.2026.xlsx");
    expect(xlsxFileName("Dillon", "2026-11", "draft")).toBe("Timar_Dillon_25.11.-24.12.2026_DROG.xlsx");
  });

  it("writes Samantekt and Vaktir with the engine's hours, sick leave on its own row and no live formulas from names", async () => {
    const period = periodFromKey("2026-04");
    const calc = calculateEmployeePeriod({
      uid: "u", period, terms: [terms], businessType: "bar", now: Date.parse("2026-06-01T00:00:00Z"), mode: "actual",
      punches: [
        { id: "a", type: "in", at: Date.parse("2026-04-27T16:00:00Z") }, { id: "b", type: "out", at: Date.parse("2026-04-28T01:00:00Z") },
        { id: "c", type: "in", at: Date.parse("2026-05-02T20:00:00Z") }, { id: "d", type: "out", at: Date.parse("2026-05-03T03:00:00Z") },
      ],
      absences: [{ id: "abs1", kind: "sick", start: Date.parse("2026-05-05T17:00:00Z"), end: Date.parse("2026-05-06T01:30:00Z") }],
    });
    const total = summarizeLines(calc.lines);
    expect(total.sick).toBeCloseTo(8.5, 6);

    const bytes = await buildPayrollXlsx(
      { companyName: "Dillon", periodKey: "2026-04", status: "locked", lockedAt: "2026-05-26T10:00:00.000Z" },
      [{ name: "=Anna Jóns", kennitala: "1506902399", calc }],
    );
    const wb = await load(bytes);
    expect(wb.worksheets.map((w) => w.name)).toEqual(["Samantekt", "Vaktir"]);

    const s = wb.getWorksheet("Samantekt")!;
    expect(String(s.getCell("A1").value)).toContain("Dillon · unnir tímar 25.4.–24.5.2026");
    expect(String(s.getCell("A2").value)).toContain("læst uppgjör 2026-05-26");
    expect(s.getRow(4).values).toEqual([undefined, ...SUMMARY_HEADER]);
    // The name is text, never a formula.
    expect(s.getCell("A5").value).toBe("=Anna Jóns");
    expect(s.getCell("A5").type).toBe(ExcelJS.ValueType.String);
    expect(s.getCell("C5").value).toBe("Unnið");
    expect(num(s.getCell("D5").value) + num(s.getCell("E5").value) + num(s.getCell("F5").value) + num(s.getCell("G5").value) + num(s.getCell("H5").value) + num(s.getCell("I5").value))
      .toBeCloseTo(total.total - total.sick, 6);
    expect(num(s.getCell("J5").value)).toBeCloseTo(total.total - total.sick, 6);
    expect(num(s.getCell("K5").value)).toBe(Math.round(total.grossCents! / 100));
    expect(s.getCell("C6").value).toBe("Veikindi");
    expect(num(s.getCell("D6").value) + num(s.getCell("E6").value) + num(s.getCell("F6").value) + num(s.getCell("G6").value) + num(s.getCell("H6").value)).toBeCloseTo(8.5, 6);
    const totalRow = s.getRow(8);
    expect(totalRow.getCell(1).value).toBe("SAMTALS");
    expect(num(totalRow.getCell(10).value)).toBeCloseTo(total.total, 6);

    const v = wb.getWorksheet("Vaktir")!;
    expect(v.getRow(1).values).toEqual([undefined, ...SHIFTS_HEADER]);
    const rows = [2, 3, 4].map((r) => v.getRow(r));
    // A night shift is one row on the day it started, with the real in/out times.
    expect((rows[0].getCell(3).value as Date).toISOString().slice(0, 10)).toBe("2026-04-27");
    expect(rows[0].getCell(4).value).toBe("mán");
    expect(rows[0].getCell(5).value).toBe("16:00");
    expect(rows[0].getCell(6).value).toBe("01:00");
    expect(num(rows[0].getCell(7).value)).toBeCloseTo(9, 6);
    expect(rows[0].getCell(14).value).toBe("Unnið");
    expect(rows[2].getCell(14).value).toBe("Veikindi");
    expect(rows[2].getCell(5).value).toBe("17:00");
    expect(rows[2].getCell(6).value).toBe("01:30");
    expect(num(rows[2].getCell(7).value)).toBeCloseTo(8.5, 6);
    expect(v.getRow(5).getCell(1).value).toBeFalsy();
  });

  it("handles an empty period", async () => {
    const bytes = await buildPayrollXlsx({ companyName: "Pablo Discobar", periodKey: "2026-11", status: "draft" }, []);
    const wb = await load(bytes);
    const s = wb.getWorksheet("Samantekt")!;
    expect(String(s.getCell("A2").value)).toContain("DRÖG");
    expect(s.getRow(6).getCell(1).value).toBe("SAMTALS");
    expect(wb.getWorksheet("Vaktir")!.rowCount).toBe(1);
  });
});
