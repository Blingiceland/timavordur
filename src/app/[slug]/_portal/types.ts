// View-model types for the company portal page (client-side shapes returned by
// /api/[slug]/portal). Domain enums are reused from the shared lib types.
import type { Role, Status, FieldLevel, BusinessType } from "@/lib/types";

export type { Role, Status, FieldLevel, BusinessType };
export type Lang = "is" | "en";
export type Tab = "clock" | "team" | "staff" | "settings" | "swaps" | "corrections" | "skriftir";

// ── Skriftir (staff bar tab) ─────────────────────────────────────────────────
export interface SkriftEntryView {
  id: string;
  uid: string;
  name: string;
  date: string;
  item: string;
  amountKr: number;
  amountCents: number;
  createdBy: string;
  createdAt: string;
  replaces: string | null;
  supersededBy: string | null;
  voidedAt: string | null;
  voidedBy: string | null;
}

export interface SkriftirView {
  period: { key: string; start: string; endDateInclusive: string };
  locked: boolean;
  entries: SkriftEntryView[];
  totals: { uid: string; name: string; count: number; amountKr: number }[];
  myRole: string;
  now: string;
}

// ── Punch corrections ────────────────────────────────────────────────────────
/** A recorded shift (or lone punch) on a day; ISO times, null where a punch is missing. */
export interface DayShift {
  punchIds: string[];
  inAt: string | null;
  outAt: string | null;
  /** Being worked right now: not ticked unless the approver chooses it. */
  inProgress?: boolean;
}

export interface Correction {
  id: string;
  uid: string;
  name: string;
  date: string;
  inTime?: string | null;
  outTime?: string | null;
  reason?: string;
  status: string;
  /** The day's recorded shifts that approval replaces (the approver may keep some). */
  replaces?: DayShift[];
}

// ── Shift swaps ──────────────────────────────────────────────────────────────
export interface SwapShift {
  id: string;
  date: string;
  startTime: string;
  endTime: string;
  notes?: string;
  source?: string;
  templateId?: string;
}

export interface SwapRequest {
  id: string;
  type: "cover" | "swap";
  status: "pending" | "accepted" | "approved" | "rejected" | "cancelled";
  fromUid: string;
  fromName: string;
  fromShift: SwapShift;
  toUid?: string;
  toName?: string;
  toShift?: SwapShift;
  claimedByUid?: string;
  claimedByName?: string;
}

export interface TeamMember {
  uid: string;
  name: string;
  email: string;
  username?: string;
  authType?: string;       // "password" for username/password staff
  password?: string;       // transient: only set in add/edit forms, never returned by the API
  role: Role;
  status: Status;
  isPunchedIn: boolean;
  todayHours: number;
  ssn?: string;
  phone?: string;
  address?: string;
  bankName?: string;
  bankAccount?: string;
  union?: string;
  pension?: string;
  workPermit?: boolean | null;
  workPermitExpiry?: string;
  jobTitle?: string;
  employmentType?: string;
  language?: "is" | "en";
  addedAt?: string;
  /** Workplaces (company slugs in the group) the person belongs to. */
  companies?: string[];
}

export interface PortalShift {
  id: string;
  uid: string;
  name?: string;
  date: string;       // YYYY-MM-DD
  startTime: string;  // HH:MM
  endTime: string;    // HH:MM
  notes?: string;
  source?: string;    // "single" | "template"
  templateId?: string;
  /** Pay estimate for the shift (only on the caller's own shifts, or for manager+). */
  estimate?: { hours: number; grossCents: number | null; status: "complete" | "estimate" | "blocked"; draftRates: boolean; issues: string[] };
}

// ── My pay (GET /api/[slug]/pay/me) ───────────────────────────────────────────
export interface PayRowView {
  key: string;
  labelIs: string;
  labelEn: string;
  hours: number;
  amountCents: number | null;
}

export interface MyPayView {
  period: { key: string; startDate: string; endDateInclusive: string };
  periodStatus: "draft" | "reviewed" | "locked";
  fromSnapshot: boolean;
  status: "complete" | "estimate" | "blocked";
  hours: number;
  absenceHours: number;
  grossCents: number | null;
  orlofCents: number | null;
  orlofBp: number | null;
  rows: PayRowView[];
  issues: { code: string; severity: string; textIs: string; textEn: string }[];
  projected: { shifts: number; hours: number; grossCents: number | null };
}

export interface PortalData {
  registered: boolean;
  status?: Status;
  role?: Role;
  name?: string;
  companyName?: string;
  isPunchedIn?: boolean;
  todayHours?: number;
  periodHours?: number;
  shifts?: number;
  team?: TeamMember[];
  staffList?: TeamMember[];
  registrationFields?: Record<string, FieldLevel>;
  /** Required registration fields this member has not filled in (names only). */
  missingFields?: string[];
  requireApproval?: boolean;
  businessType?: BusinessType;
  ipRestriction?: { enabled: boolean; allowedIPs: string[] };
  isPinSession?: boolean;
  periodKey?: string;
  memberships?: Membership[];
  groupCompanies?: { slug: string; name: string }[];
  manageableCompanies?: string[];
  /** Owner's first-steps checklist (null when hidden). */
  onboarding?: { businessType: boolean; network: boolean; staffJoined: boolean; staffApproved: boolean; terms: boolean; schedule: boolean } | null;
}

export interface Membership {
  slug: string;
  name: string;
  status: string;
  role: Role;
  isPunchedIn: boolean;
  /** true/false when the workplace restricts punching by network, null otherwise */
  onNetwork: boolean | null;
}
