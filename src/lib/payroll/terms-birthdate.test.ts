import { describe, it, expect } from "vitest";
import { withBirthDateFromKennitala, type EmploymentTerms } from "./terms";

const base: EmploymentTerms = {
  id: "t", uid: "u", effectiveFrom: "2026-01-01", recordedAt: "2026-01-01T00:00:00Z", recordedBy: "x", reason: "x", status: "active",
  agreementId: "efling_sa_hotel", workingArrangement: "shift", payType: "hourly", employmentPercentage: 100, wageClass: 6,
  managementRole: false, birthDate: null, employerStartDate: "2024-01-01", priorIndustryMonths: null, experienceVerifiedOn: null,
  stepOverride: null, personalDayRate: null, monthlySalary: null, fixedAdditions: [], orlofOverrideBp: null,
};

describe("withBirthDateFromKennitala — the profile's kennitala stands in for a missing birth date", () => {
  it("fills a missing birth date from the kennitala", () => {
    const [t] = withBirthDateFromKennitala([base], "0706934619");
    expect(t.birthDate).toBe("1993-06-07");
    expect(base.birthDate).toBeNull(); // the input is not mutated
  });

  it("leaves a recorded birth date alone and copes with no usable kennitala", () => {
    expect(withBirthDateFromKennitala([{ ...base, birthDate: "1990-01-01" }], "0706934619")[0].birthDate).toBe("1990-01-01");
    expect(withBirthDateFromKennitala([base], undefined)[0].birthDate).toBeNull();
    expect(withBirthDateFromKennitala([base], "")[0].birthDate).toBeNull();
    expect(withBirthDateFromKennitala([base], "4701692759")[0].birthDate).toBeNull();
  });
});
