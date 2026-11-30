import { describe, expect, it } from "vitest";
import { bulkReason, minimumTermsFor, type BulkCandidate, type BulkDefaults } from "./terms-bulk";
import { parseTermsInput } from "./terms-input";
import { resolveRates } from "./rates";
import type { EmploymentTerms } from "./terms";

const TODAY = "2026-11-30";
const defaults: BulkDefaults = { wageClass: 6, workingArrangement: "shift", employmentPercentage: 100, reason: bulkReason(TODAY) };
const newHire: BulkCandidate = { uid: "pw_n", name: "Ný ráðning", kennitala: "150690-2399", firstPunchDate: "2026-10-31" };

describe("minimum terms for a group", () => {
  it("takes the group's class and arrangement, the birth date from the kennitala and the start from the first punch", () => {
    const t = minimumTermsFor(newHire, defaults, undefined, TODAY);
    expect(t).toMatchObject({ uid: "pw_n", wageClass: 6, workingArrangement: "shift", payType: "hourly", employmentPercentage: 100, managementRole: false });
    expect(t.birthDate).toBe("1990-06-15");
    expect(t.employerStartDate).toBe("2026-10-31");
    expect(t.effectiveFrom).toBe("2026-10-31");
    expect(t.reason).toBe("Lágmarkskjör kjarasamnings SA/Eflingar (hótel og veitingahús), stofnuð í hóp 30.11.2026");
  });

  it("a person's own class and earlier start date stand; the record still reaches back to the first punch", () => {
    const t = minimumTermsFor(newHire, defaults, { uid: "pw_n", wageClass: 7, employerStartDate: "2025-03-01" }, TODAY);
    expect(t.wageClass).toBe(7);
    expect(t.employerStartDate).toBe("2025-03-01");
    expect(t.effectiveFrom).toBe("2025-03-01");
    const late = minimumTermsFor(newHire, defaults, { uid: "pw_n", employerStartDate: "2026-11-15" }, TODAY);
    expect(late.employerStartDate).toBe("2026-11-15");
    expect(late.effectiveFrom).toBe("2026-10-31"); // the October shifts must still be priced
  });

  it("without punches or a kennitala the start is today and the birth date is left open", () => {
    const t = minimumTermsFor({ uid: "u", name: "Ný", kennitala: null, firstPunchDate: null }, defaults, undefined, TODAY);
    expect(t.employerStartDate).toBe(TODAY);
    expect(t.effectiveFrom).toBe(TODAY);
    expect(t.birthDate).toBeNull();
  });

  it("is a valid terms record that the engine prices at the agreement minimum", () => {
    const parsed = parseTermsInput(minimumTermsFor(newHire, defaults, undefined, TODAY) as unknown as Record<string, unknown>);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    const rec: EmploymentTerms = { ...parsed.value, id: "t1", recordedAt: "2026-11-30T12:00:00Z", recordedBy: "owner", status: "active" };
    const r = resolveRates([rec], "2026-11-15");
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.rates.wageClass).toBe(6);
    expect(r.rates.step).toBe("y1"); // born 1990: the age-22 rule lifts a new hire to the 1-year step
    expect(r.rates.basis).toBe("minimum");
  });
});
