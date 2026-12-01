// Push a short message to some of a company's people: everyone, a role and up,
// or named uids — honouring each person's push preference. Used for open shifts
// ("laus vakt á laugardag") and for telling the managers who took one.
// Never throws: a failed notification must not fail the action it follows.

import { atLeast } from "../auth";
import type { Company, Role } from "../types";
import { pushConfigured, sendPush } from "./push";
import { loadSubscriptions } from "./push-store";
import { staffCol } from "./refs";
import { reminderPrefs } from "./reminder-service";

export interface StaffPush {
  title: string;
  body: string;
  /** Path to open on tap; defaults to the company portal. */
  url?: string;
  tag: string;
  /** Only people with at least this role. */
  minRole?: Role;
  /** Only these people (after the role filter). */
  uids?: string[];
  /** Never this person (the one who acted). */
  exceptUid?: string;
}

export async function pushToStaff(company: Company, p: StaffPush): Promise<number> {
  try {
    if (!pushConfigured()) return 0;
    const snap = await staffCol(company.id).where("status", "==", "approved").get();
    const targets = snap.docs
      .filter((d) => d.id !== p.exceptUid)
      .filter((d) => !p.uids || p.uids.includes(d.id))
      .filter((d) => !p.minRole || atLeast(((d.data().role as Role) || "staff"), p.minRole))
      .filter((d) => reminderPrefs(d.data()).push)
      .map((d) => d.id);
    if (targets.length === 0) return 0;
    const subs = await loadSubscriptions(targets);
    const all = [...subs.values()].flat();
    if (all.length === 0) return 0;
    return (await sendPush(all, { title: p.title, body: p.body, url: p.url ?? `/${company.slug}`, tag: p.tag })).sent;
  } catch (e) {
    console.error("[notify] push failed", (e as Error).message);
    return 0;
  }
}
