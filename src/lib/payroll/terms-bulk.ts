// Minimum terms for everyone who has none yet: the employer picks a wage class
// (and arrangement) for the group, the engine then pays the SA/Efling minimum
// for each person's age and seniority. Pure; the API route validates each
// record with parseTermsInput and writes them, the page previews them.

import type { WageClass } from "./agreements";
import type { WorkingArrangement } from "./terms";
import { birthDateFromKennitala } from "../validation";

/** An approved employee without any employment terms. */
export interface BulkCandidate {
  uid: string;
  name: string;
  /** The profile's kennitala, if typed — the birth date comes from it. */
  kennitala: string | null;
  /** Date of the first recorded punch — the default employment start. */
  firstPunchDate: string | null;
}

export interface BulkDefaults {
  wageClass: WageClass;
  workingArrangement: WorkingArrangement;
  employmentPercentage: number;
  reason: string;
}

/** Per-person choices on top of the group defaults. */
export interface BulkRow {
  uid: string;
  wageClass?: WageClass | null;
  employerStartDate?: string | null;
}

/** The default reason text for terms created in a group, dated. */
export function bulkReason(today: string): string {
  const [y, m, d] = today.split("-");
  return `Lágmarkskjör kjarasamnings SA/Eflingar (hótel og veitingahús), stofnuð í hóp ${Number(d)}.${Number(m)}.${y}`;
}

/**
 * The terms record (as the terms API takes it) for one candidate. The employment
 * start is the row's date, else the first punch, else today; the record takes
 * effect from the earlier of the start date and the first punch, so every
 * recorded hour can be priced.
 */
export function minimumTermsFor(c: BulkCandidate, d: BulkDefaults, row: BulkRow | undefined, today: string) {
  const employerStartDate = row?.employerStartDate || c.firstPunchDate || today;
  const effectiveFrom = [employerStartDate, c.firstPunchDate].filter((x): x is string => !!x).sort()[0];
  return {
    uid: c.uid,
    effectiveFrom,
    reason: d.reason,
    agreementId: "efling_sa_hotel" as const,
    workingArrangement: d.workingArrangement,
    payType: "hourly" as const,
    employmentPercentage: d.employmentPercentage,
    wageClass: row?.wageClass ?? d.wageClass,
    managementRole: false,
    birthDate: birthDateFromKennitala(c.kennitala),
    employerStartDate,
    priorIndustryMonths: null,
    experienceVerifiedOn: null,
    stepOverride: null,
    personalDayRate: null,
    monthlySalary: null,
    fixedAdditions: [],
    orlofOverrideBp: null,
    customRates: null,
  };
}
