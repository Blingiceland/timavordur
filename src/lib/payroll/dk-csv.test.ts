import { describe, expect, it } from "vitest";
import { buildDkCsv, cleanDkWageItems, encodeDkCsv, type DkEmployee } from "./dk-csv";
import { emptySummary, type HoursSummary } from "./hours-summary";

const emp = (over: Omit<Partial<DkEmployee>, "summary"> & { summary?: Partial<HoursSummary> }): DkEmployee => ({
  uid: "u1", name: "Anna Sigurðardóttir", kennitala: "150690-2399", skriftirCents: 0, ...over,
  summary: { ...emptySummary(), ...(over.summary ?? {}) },
});

describe("buildDkCsv — the dk import layout", () => {
  const items = { day: "1", p33: "21", p45: "22", p55: "23", overtime: "30", sickDay: "60", sick33: "60", sick45: "60", skriftir: "905" };

  it("writes Kennitala;Deild;Nafn and one column per launaliðanúmer, hours with a decimal comma", () => {
    const r = buildDkCsv({
      items, department: "10",
      employees: [emp({ summary: { day: 42, p33: 18.5, p45: 22, p55: 9, overtime: 0, sick45: 8 } })],
    });
    const lines = r.csv.split("\r\n");
    expect(lines[0]).toBe("Kennitala;Deild;Nafn;1;21;22;23;30;60;905");
    expect(lines[1]).toBe("1506902399;10;Anna Sigurðardóttir;42,00;18,50;22,00;9,00;;8,00;");
    expect(lines[2]).toBe("");
    expect(r.columns).toEqual(["1", "21", "22", "23", "30", "60", "905"]);
    expect([r.rows, r.unmapped, r.missingKennitala]).toEqual([1, [], []]);
  });

  it("sums rows that share a launaliðanúmer and writes the bar tab in whole krónur", () => {
    const r = buildDkCsv({ items, department: "", employees: [emp({ summary: { sickDay: 4, sick33: 2.5, sick45: 1.5 }, skriftirCents: 1_234_56 })] });
    const row = r.csv.split("\r\n")[1].split(";");
    expect(row[1]).toBe("");
    expect(row[row.length - 2]).toBe("8,00"); // 60 = all three sick rows
    expect(row[row.length - 1]).toBe("1235"); // 905 = skriftir, kr
  });

  it("leaves out unmapped rows and says what fell out, by our row and amount", () => {
    const r = buildDkCsv({ items: { day: "1" }, department: "", employees: [
      emp({ summary: { day: 10, p33: 3, p90: 2 } }),
      emp({ uid: "u2", name: "Jón", kennitala: "0101011239", summary: { p33: 4 }, skriftirCents: 50_000 }),
    ] });
    expect(r.columns).toEqual(["1"]);
    expect(r.rows).toBe(1); // Jón has nothing in a mapped column
    expect(r.unmapped).toEqual([{ key: "p33", amount: 7 }, { key: "p90", amount: 2 }, { key: "skriftir", amount: 500 }]);
  });

  it("skips an employee without a 10-digit kennitala and names them; a text cell cannot become a formula", () => {
    const r = buildDkCsv({ items: { day: "1" }, department: "=SUM(A1)", employees: [
      emp({ summary: { day: 8 } }),
      emp({ uid: "u2", name: "=cmd|Nýr", kennitala: "", summary: { day: 5 } }),
    ] });
    expect(r.missingKennitala).toEqual(["=cmd|Nýr"]);
    expect(r.rows).toBe(1);
    expect(r.csv.split("\r\n")[1]).toBe("1506902399;'=SUM(A1);Anna Sigurðardóttir;8,00");
  });

  it("encodes as UTF-8 with BOM or as Latin-1 for older Windows imports", () => {
    const utf8 = encodeDkCsv("Nafn\r\nÞórður\r\n", "utf8");
    expect([utf8[0], utf8[1], utf8[2]]).toEqual([0xef, 0xbb, 0xbf]);
    expect(Buffer.from(utf8).toString("utf8").slice(1)).toBe("Nafn\r\nÞórður\r\n");
    const ansi = encodeDkCsv("Þórður", "ansi");
    expect([...ansi]).toEqual([0xde, 0xf3, 0x72, 0xf0, 0x75, 0x72]);
  });
});

describe("cleanDkWageItems — the settings payload", () => {
  it("keeps valid codes, drops empty ones, refuses unknown keys and odd codes", () => {
    expect(cleanDkWageItems({ day: " 1 ", p33: "", overtime: "OV-1" })).toEqual({ day: "1", overtime: "OV-1" });
    expect(cleanDkWageItems({ bogus: "1" })).toBeNull();
    expect(cleanDkWageItems({ day: 1 })).toBeNull();
    expect(cleanDkWageItems({ day: "1;2" })).toBeNull();
    expect(cleanDkWageItems([])).toBeNull();
    expect(cleanDkWageItems({})).toEqual({});
  });
});
