"use client";
import { useState, useEffect, useCallback, Fragment } from "react";
import { useParams } from "next/navigation";
import Link from "next/link";
import { auth } from "@/lib/firebase";
import { onAuthStateChanged, User } from "firebase/auth";
import { ISSUE_TEXT, type Issue } from "@/lib/payroll/issues";
import { formatKr } from "@/lib/payroll/money";
import type { PayLine } from "@/lib/payroll/calculate";
import type { EmployerCost } from "@/lib/payroll/cost";
import { shiftsFromLines } from "@/lib/payroll/timesheet-csv";
import { addSummary, emptySummary, summarizeByDay, summarizeLines, type HoursSummary } from "@/lib/payroll/hours-summary";
import type { SickEntitlementResult } from "@/lib/payroll/sick-entitlement";
import { ABSENCE_ERRORS, CORRECTION_ERRORS, type Lang } from "../_portal/shift-errors";

const T = {
  is: {
    title: "Tímaskýrslur", back: "← Til baka", allStaff: "Allir starfsmenn", loading: "Hleður...", noData: "Engar færslur á þessu tímabili",
    hours: "Tímar", gross: "Laun", cost: "Launakostnaður (skilgreindir liðir)", lines: "Sundurliðun", hideLines: "Fela sundurliðun",
    status: { complete: "Tilbúið", estimate: "Áætlun", blocked: "Vantar upplýsingar" },
    period: { draft: "Drög", reviewed: "Yfirfarið", locked: "Læst uppgjör" },
    snapshot: "Birt úr læstu uppgjöri — endurreiknast ekki", notFinal: "Ekki endanleg tala",
    included: "Innifalið", excluded: "Ekki innifalið", draftRate: "drög", retry: "Reyna aftur",
    cols: ["Dags.", "Tími", "Liður", "Klst", "Taxti", "Upphæð", "Taxtaútgáfa"],
    orlof: "Orlof", pension: "Mótframlag lífeyris", funds: "Sjóðir", tg: "Tryggingagjald", total: "Samtals",
    preview: "Áætlun 2027 úr vaktaplani →", payroll: "Launavinnsla →", seed: "🧪 Mock gögn", seedDel: "🗑 Eyða mock",
    excel: "Sækja í Excel", excelAll: "Sækja alla í Excel",
    shifts: "Vaktir", edit: "Breyta", remove: "Fjarlægja", addShift: "+ Bæta við vakt", inT: "Inn", outT: "Út", reason: "Ástæða",
    saveT: "Vista", cancelT: "Hætta við", requestSent: "Beiðni send til samþykktar annars stjórnanda", removeConfirm: "Fjarlægja þessa vakt úr tímaskýrslunni?",
    removedReason: "Fjarlægt í tímaskýrslu", editHint: "Gildir strax og fer í aðgerðaskrá", timeRequired: "Settu inn a.m.k. einn tíma",
    wd: ["sun", "mán", "þri", "mið", "fim", "fös", "lau"],
    skriftir: "Skriftir", skriftirExcel: "Sækja skriftir í Excel",
    sick: "Veikindi", addSick: "+ Skrá veikindi", note: "Athugasemd", sickHint: "Vaktin sem átti að vinna; greidd eins og unnin með sama álagi. Fer í aðgerðaskrá.",
    removeSickConfirm: "Fella niður þessa veikindaskráningu?", sickSaved: "Veikindi skráð",
    entitlement: "Veikindaréttur", entUnknown: "Veikindaréttur óþekktur — upphafsdag ráðningar vantar í ráðningarkjör", entNone: "Enginn veikindaréttur áunninn enn (fyrsti mánuður)",
    entExhausted: "Veikindaréttur fullnýttur", entUsed: "nýttir síðustu 12 mánuði", entLeft: "eftir", entDays: "dögum", entDaysOf: "af", entPerWeek: "vinnudagar á viku að meðaltali",
    entDayPay: "næsti dagur er á dagvinnulaunum skv. samningi (greiddur hér eins og unnin vakt)", entConfirm: "Skrá samt og greiða eins og unna vakt?",
    entBasis: "Gr. 8.1 kjarasamnings SA og Eflingar. 1 mánuður = 21,67 dagar × vinnudagar á viku ÷ 5 (aðferð SA).",
    planShift: "Vakt í plani", usePlan: "Nota", fromPlan: "úr plani", noPlan: "Engin vakt í plani þennan dag — settu inn tíma vaktarinnar sem átti að vinna",
    sickCols: ["Veik. DV", "Veik. 33%", "Veik. 45%", "Veik. 55%", "Veik. 90%"],
    breakBtn: "Hlé", breakFrom: "Hlé frá", breakTo: "Hlé til", breakHint: "Ólaunað hlé: vaktin skiptist í tvennt um hléð og hver hluti er verðlagður eftir sínum tíma. Fer í aðgerðaskrá.", breakSaved: "Hlé sett inn",
    employee: "Starfsmaður", totalHours: "Samtals klst", overtime: "Yfirvinna", allCompany: "Allir samtals", summaryExcel: "Sækja samantekt í Excel", details: "Nánar um hvern starfsmann",
  },
  en: {
    title: "Timesheets", back: "← Back", allStaff: "All staff", loading: "Loading...", noData: "No records in this period",
    hours: "Hours", gross: "Pay", cost: "Payroll cost (defined items)", lines: "Breakdown", hideLines: "Hide breakdown",
    status: { complete: "Ready", estimate: "Estimate", blocked: "Information missing" },
    period: { draft: "Draft", reviewed: "Reviewed", locked: "Locked payroll" },
    snapshot: "Shown from the locked payroll — not recalculated", notFinal: "Not a final figure",
    included: "Included", excluded: "Not included", draftRate: "draft", retry: "Retry",
    cols: ["Date", "Time", "Item", "Hours", "Rate", "Amount", "Rate table"],
    orlof: "Holiday pay", pension: "Employer pension", funds: "Union funds", tg: "Social security tax", total: "Total",
    preview: "2027 estimate from schedule →", payroll: "Payroll →", seed: "🧪 Mock data", seedDel: "🗑 Delete mock",
    excel: "Download for Excel", excelAll: "Download all for Excel",
    shifts: "Shifts", edit: "Edit", remove: "Remove", addShift: "+ Add shift", inT: "In", outT: "Out", reason: "Reason",
    saveT: "Save", cancelT: "Cancel", requestSent: "Request sent for another manager's approval", removeConfirm: "Remove this shift from the timesheet?",
    removedReason: "Removed in the timesheet", editHint: "Applies at once and is written to the audit log", timeRequired: "Enter at least one time",
    wd: ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"],
    skriftir: "Bar tab", skriftirExcel: "Download bar tabs for Excel",
    sick: "Sick leave", addSick: "+ Record sick leave", note: "Note", sickHint: "The shift that was to be worked; paid as if worked, same premiums. Written to the audit log.",
    removeSickConfirm: "Cancel this sick-leave record?", sickSaved: "Sick leave recorded",
    entitlement: "Sick-leave entitlement", entUnknown: "Entitlement unknown — employment start date missing in the terms", entNone: "No sick leave accrued yet (first month)",
    entExhausted: "Sick-leave entitlement used up", entUsed: "used in the last 12 months", entLeft: "left", entDays: "days", entDaysOf: "of", entPerWeek: "work days a week on average",
    entDayPay: "the next day is on day pay per the agreement (paid here as if worked)", entConfirm: "Record anyway and pay as if worked?",
    entBasis: "Art. 8.1 of the SA–Efling agreement. 1 month = 21.67 days × work days a week ÷ 5 (SA's method).",
    planShift: "Planned shift", usePlan: "Use", fromPlan: "from the plan", noPlan: "No planned shift that day — enter the times of the shift that was to be worked",
    sickCols: ["Sick DV", "Sick 33%", "Sick 45%", "Sick 55%", "Sick 90%"],
    breakBtn: "Break", breakFrom: "Break from", breakTo: "Break to", breakHint: "Unpaid break: the shift is split in two around it and each part is priced on its own time. Written to the audit log.", breakSaved: "Break inserted",
    employee: "Employee", totalHours: "Total hours", overtime: "Overtime", allCompany: "Everyone", summaryExcel: "Download summary for Excel", details: "Details per employee",
  },
};

interface Summary {
  uid: string; name: string; status: "complete" | "estimate" | "blocked"; totalHours: number; grossCents: number;
  lines: PayLine[]; issues: Issue[]; rateVersions: string[]; cost: EmployerCost | null;
}
interface Data {
  period: { key: string; start: string; endExclusive: string; endDateInclusive: string };
  periodStatus: "draft" | "reviewed" | "locked"; fromSnapshot: boolean; summaries: Summary[];
  totalGrossCents: number; totalCostCents: number | null;
}

const hhmm = (iso: string) => iso.slice(11, 16);
const kr = (c: number | null) => (c === null ? "—" : `${formatKr(c)} kr`);

/** A shift being edited or added in an employee's card; edits go through the corrections API, sick leave through the absences API. */
interface ShiftEdit { uid: string; date: string; inTime: string; outTime: string; reason: string; replaces: string[]; mode: "edit" | "add" | "sick" | "break"; shiftId?: string | null }
/** A shift in the plan for the day a sick shift is recorded on (schedule API). */
interface PlannedLite { id: string; uid: string; startTime: string; endTime: string; source: "single" | "template" }

const STATUS_COLOR = { complete: "var(--accent)", estimate: "#f0a500", blocked: "var(--danger)" };

function currentPeriodKey(offset: number) {
  const now = new Date(); let y = now.getUTCFullYear(); let m = now.getUTCMonth();
  if (now.getUTCDate() < 25) m -= 1;
  m += offset;
  while (m < 0) { m += 12; y -= 1; }
  while (m > 11) { m -= 12; y += 1; }
  return `${y}-${String(m + 1).padStart(2, "0")}`;
}

export default function TimesheetsPage() {
  const { slug } = useParams() as { slug: string };
  const [user, setUser] = useState<User | null>(null);
  const [lang, setLang] = useState<Lang>("is");
  const t = T[lang];
  const [data, setData] = useState<Data | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [offset, setOffset] = useState(0);
  const [selectedUid, setSelectedUid] = useState("all");
  const [myRole, setMyRole] = useState("");
  const [open, setOpen] = useState<Record<string, boolean>>({});
  const [seedMsg, setSeedMsg] = useState("");
  const [skTotals, setSkTotals] = useState<Record<string, number>>({});
  const [openEmp, setOpenEmp] = useState<Record<string, boolean>>({});
  const [openDay, setOpenDay] = useState<Record<string, boolean>>({});

  useEffect(() => {
    try { const l = localStorage.getItem(`tv_lang_${slug}`); if (l === "en" || l === "is") setLang(l); } catch { /* ignore */ }
  }, [slug]);
  useEffect(() => onAuthStateChanged(auth, setUser), []);
  useEffect(() => {
    if (!user) return;
    user.getIdToken().then(tok => fetch(`/api/${slug}/portal`, { headers: { Authorization: `Bearer ${tok}` } }))
      .then(r => r.json()).then(d => setMyRole(d.role || "")).catch(() => setMyRole(""));
  }, [user, slug]);

  const isAdmin = myRole === "admin" || myRole === "owner";

  const fetchData = useCallback(async () => {
    if (!user || !myRole) return;
    setLoading(true); setError("");
    try {
      const tok = await user.getIdToken();
      const qs = isAdmin ? `&uid=${selectedUid}` : "";
      const res = await fetch(`/api/${slug}/timesheets?period=${currentPeriodKey(offset)}${qs}`, { headers: { Authorization: `Bearer ${tok}` } });
      const d = await res.json();
      if (res.ok) setData(d); else { setData(null); setError(`${d.error || res.status}`); }
      if (res.ok && isAdmin) {
        // Bar-tab totals of the period, shown next to each employee's hours.
        const sk = await fetch(`/api/${slug}/skriftir?period=${currentPeriodKey(offset)}&uid=all`, { headers: { Authorization: `Bearer ${tok}` } });
        const sd = await sk.json().catch(() => ({}));
        setSkTotals(sk.ok ? Object.fromEntries(((sd.totals ?? []) as { uid: string; amountKr: number }[]).map(x => [x.uid, x.amountKr])) : {});
      }
    } catch { setError(lang === "is" ? "Netvilla" : "Network error"); } finally { setLoading(false); }
  }, [user, myRole, isAdmin, slug, offset, selectedUid, lang]);
  useEffect(() => { fetchData(); }, [fetchData]);

  // Shift edits from the employee card. The corrections API applies them at once for
  // those below the caller (the owner: anyone); for anyone else it files a request.
  const [edit, setEdit] = useState<ShiftEdit | null>(null);
  const [editBusy, setEditBusy] = useState(false);
  const [editMsg, setEditMsg] = useState<{ uid: string; text: string; ok: boolean } | null>(null);

  // Veikindaréttur per employee and day: fetched when a card opens (as of the period's
  // end, or today) and for the day a sick shift is being recorded on.
  const [ent, setEnt] = useState<Record<string, SickEntitlementResult | "loading" | null>>({});
  const loadEntitlement = useCallback(async (uid: string, date: string) => {
    if (!user) return;
    const k = `${uid}|${date}`;
    setEnt(m => ({ ...m, [k]: "loading" }));
    try {
      const tok = await user.getIdToken();
      const res = await fetch(`/api/${slug}/absences/entitlement?uid=${encodeURIComponent(uid)}&date=${date}`, { headers: { Authorization: `Bearer ${tok}` } });
      const d = await res.json().catch(() => ({}));
      setEnt(m => ({ ...m, [k]: res.ok ? (d.entitlement as SickEntitlementResult) : null }));
    } catch { setEnt(m => ({ ...m, [k]: null })); }
  }, [user, slug]);
  const today = new Date().toISOString().slice(0, 10);
  const asOf = data ? (data.period.endDateInclusive < today ? data.period.endDateInclusive : today) : null;
  useEffect(() => {
    if (!user || !asOf) return;
    for (const [uid, isOpen] of Object.entries(openEmp)) {
      if (isOpen && (isAdmin || uid === user.uid) && ent[`${uid}|${asOf}`] === undefined) loadEntitlement(uid, asOf);
    }
  }, [openEmp, asOf, user, isAdmin, ent, loadEntitlement]);
  useEffect(() => {
    if (edit?.mode === "sick" && /^\d{4}-\d{2}-\d{2}$/.test(edit.date) && ent[`${edit.uid}|${edit.date}`] === undefined) loadEntitlement(edit.uid, edit.date);
  }, [edit, ent, loadEntitlement]);
  const fmtDays = (n: number) => { const s = String(Math.round(n * 10) / 10); return lang === "is" ? s.replace(".", ",") : s; };
  const entLine = (e: SickEntitlementResult | "loading" | null | undefined) => {
    if (e === undefined || e === "loading") return <span className="text-muted">…</span>;
    if (e === null) return <span className="text-muted">—</span>;
    if (!e.ok) return <span className="text-muted">{t.entUnknown} · {e.usedDays} {t.entDays} {t.entUsed}</span>;
    const parts = [`${fmtDays(e.usedDays)} ${t.entDaysOf} ${fmtDays(e.entitledDays)} ${t.entDays} ${t.entUsed}`, `${fmtDays(e.remainingDays)} ${t.entLeft}`, e.tierLabel[lang]];
    if (e.avgDaysPerWeek !== null) parts.push(`${fmtDays(e.avgDaysPerWeek)} ${t.entPerWeek}`);
    if (e.nextDayBasis === "day") parts.push(t.entDayPay);
    if (e.exhausted) return <span style={{ color: "var(--danger)" }}>{e.entitledDays === 0 ? t.entNone : t.entExhausted}: {parts.join(" · ")}</span>;
    return <span style={e.nextDayBasis === "day" ? { color: "#f0a500" } : undefined}>{parts.join(" · ")}</span>;
  };

  // The plan for the day a sick shift is recorded on: the sick shift is the shift that was
  // to be worked, so its times come from the plan when there is one (and the record says so).
  const [plan, setPlan] = useState<Record<string, PlannedLite[] | "loading" | null>>({});
  const loadPlan = useCallback(async (uid: string, date: string) => {
    if (!user) return;
    const k = `${uid}|${date}`;
    setPlan(m => ({ ...m, [k]: "loading" }));
    try {
      const tok = await user.getIdToken();
      const res = await fetch(`/api/${slug}/schedule?from=${date}&to=${date}`, { headers: { Authorization: `Bearer ${tok}` } });
      const d = await res.json().catch(() => ({}));
      const shifts: PlannedLite[] = res.ok ? ((d.shifts ?? []) as PlannedLite[]).filter(s => s.uid === uid) : [];
      setPlan(m => ({ ...m, [k]: res.ok ? shifts : null }));
      // One planned shift and nothing typed yet: that is the sick shift.
      if (shifts.length === 1) setEdit(f => f && f.mode === "sick" && f.uid === uid && f.date === date && !f.inTime && !f.outTime ? { ...f, inTime: shifts[0].startTime, outTime: shifts[0].endTime, shiftId: shifts[0].id } : f);
    } catch { setPlan(m => ({ ...m, [k]: null })); }
  }, [user, slug]);
  useEffect(() => {
    if (edit?.mode === "sick" && /^\d{4}-\d{2}-\d{2}$/.test(edit.date) && plan[`${edit.uid}|${edit.date}`] === undefined) loadPlan(edit.uid, edit.date);
  }, [edit, plan, loadPlan]);
  /** The planned shift the editor's times still match, if any — only then is the sick day recorded against it. */
  const plannedFor = (e: ShiftEdit): PlannedLite | null => {
    const list = plan[`${e.uid}|${e.date}`];
    if (!Array.isArray(list)) return null;
    return list.find(s => s.id === e.shiftId && s.startTime === e.inTime && s.endTime === e.outTime) ?? null;
  };

  const sendCorrection = async (uid: string, body: Record<string, unknown>, path = "corrections", savedText: string | null = null) => {
    if (!user) return false;
    setEditBusy(true); setEditMsg(null);
    try {
      const tok = await user.getIdToken();
      const res = await fetch(`/api/${slug}/${path}`, { method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${tok}` }, body: JSON.stringify({ uid, ...body }) });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) { setEditMsg({ uid, ok: false, text: CORRECTION_ERRORS[d.error]?.[lang === "is" ? 0 : 1] ?? `${d.error || res.status}` }); return false; }
      setEditMsg(d.applied === false ? { uid, ok: true, text: t.requestSent } : savedText ? { uid, ok: true, text: savedText } : null);
      await fetchData();
      return true;
    } catch { setEditMsg({ uid, ok: false, text: lang === "is" ? "Netvilla" : "Network error" }); return false; }
    finally { setEditBusy(false); }
  };
  // Sick leave: the shift that was to be worked, paid as if worked (absences API).
  // `quiet` names errors the caller handles itself (no message shown).
  const callAbsences = async (uid: string, init: RequestInit & { query?: string }, quiet: string[] = []): Promise<{ ok: boolean; error?: string; body: Record<string, unknown> }> => {
    if (!user) return { ok: false, body: {} };
    setEditBusy(true); setEditMsg(null);
    try {
      const tok = await user.getIdToken();
      const res = await fetch(`/api/${slug}/absences${init.query ?? ""}`, { ...init, headers: { "Content-Type": "application/json", Authorization: `Bearer ${tok}` } });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) {
        if (!quiet.includes(d.error)) setEditMsg({ uid, ok: false, text: ABSENCE_ERRORS[d.error]?.[lang === "is" ? 0 : 1] ?? `${d.error || res.status}` });
        return { ok: false, error: d.error, body: d };
      }
      setEditMsg(init.method === "POST" ? { uid, ok: true, text: t.sickSaved } : null);
      setEnt(m => Object.fromEntries(Object.entries(m).filter(([k]) => !k.startsWith(`${uid}|`)))); // the right changed
      await fetchData();
      return { ok: true, body: d };
    } catch { setEditMsg({ uid, ok: false, text: lang === "is" ? "Netvilla" : "Network error" }); return { ok: false, body: {} }; }
    finally { setEditBusy(false); }
  };
  const submitEdit = async () => {
    if (!edit) return;
    if (edit.mode === "sick") {
      if (!edit.inTime || !edit.outTime) { setEditMsg({ uid: edit.uid, ok: false, text: ABSENCE_ERRORS.invalid_time[lang === "is" ? 0 : 1] }); return; }
      const planned = plannedFor(edit);
      const body = planned
        ? { uid: edit.uid, shiftId: planned.id, note: edit.reason }
        : { uid: edit.uid, date: edit.date, startTime: edit.inTime, endTime: edit.outTime, note: edit.reason };
      let r = await callAbsences(edit.uid, { method: "POST", body: JSON.stringify(body) }, ["entitlement_exhausted"]);
      if (!r.ok && r.error === "entitlement_exhausted") {
        // Past the employee's veikindaréttur: the manager decides, and the record says so.
        const e = r.body.entitlement as SickEntitlementResult | undefined;
        const state = e?.ok ? ` (${fmtDays(e.usedDays)} ${t.entDaysOf} ${fmtDays(e.entitledDays)} ${t.entDays} ${t.entUsed})` : "";
        if (!window.confirm(`${t.entExhausted}${state}. ${t.entConfirm}`)) return;
        r = await callAbsences(edit.uid, { method: "POST", body: JSON.stringify({ ...body, overEntitlement: true }) });
      }
      if (r.ok) setEdit(null);
      return;
    }
    if (edit.mode === "break") {
      // Setja inn hlé: the shift is split around the break in one transaction (corrections/split).
      if (!edit.inTime || !edit.outTime) { setEditMsg({ uid: edit.uid, ok: false, text: CORRECTION_ERRORS.invalid_break[lang === "is" ? 0 : 1] }); return; }
      const ok = await sendCorrection(edit.uid, { date: edit.date, punchIds: edit.replaces, breakStart: edit.inTime, breakEnd: edit.outTime, reason: edit.reason }, "corrections/split", t.breakSaved);
      if (ok) setEdit(null);
      return;
    }
    if (!edit.inTime && !edit.outTime) { setEditMsg({ uid: edit.uid, ok: false, text: t.timeRequired }); return; }
    const ok = await sendCorrection(edit.uid, { date: edit.date, inTime: edit.inTime, outTime: edit.outTime, reason: edit.reason, replaces: edit.replaces });
    if (ok) setEdit(null);
  };
  const removeShift = async (uid: string, date: string, punchIds: string[]) => {
    if (!window.confirm(t.removeConfirm)) return;
    await sendCorrection(uid, { date, replaces: punchIds, reason: t.removedReason });
  };
  const removeAbsence = async (uid: string, sourceId: string) => {
    if (!window.confirm(t.removeSickConfirm)) return;
    await callAbsences(uid, { method: "DELETE", query: `?id=${encodeURIComponent(sourceId.replace(/^absence:/, ""))}` });
  };

  const doSeed = async (del: boolean) => {
    if (!user) return;
    const tok = await user.getIdToken();
    const res = await fetch(`/api/${slug}/dev-seed`, { method: del ? "DELETE" : "POST", headers: { Authorization: `Bearer ${tok}` } });
    const d = await res.json().catch(() => ({}));
    setSeedMsg(d.message || d.error || String(res.status));
    if (res.ok) fetchData();
  };

  const downloadExcel = async (view?: "summary") => {
    if (!user) return;
    setError("");
    try {
      const tok = await user.getIdToken();
      const qs = isAdmin ? `&uid=${selectedUid}` : "";
      const res = await fetch(`/api/${slug}/timesheets/export?period=${currentPeriodKey(offset)}${qs}${view ? `&view=${view}` : ""}`, { headers: { Authorization: `Bearer ${tok}` } });
      if (!res.ok) { const d = await res.json().catch(() => ({})); setError(`${d.error || res.status}`); return; }
      const name = /filename="([^"]+)"/.exec(res.headers.get("Content-Disposition") || "")?.[1] || `timaskyrsla_${slug}.csv`;
      const url = URL.createObjectURL(await res.blob());
      const a = document.createElement("a");
      a.href = url; a.download = name; a.click();
      URL.revokeObjectURL(url);
    } catch { setError(lang === "is" ? "Netvilla" : "Network error"); }
  };

  const downloadSkriftir = async () => {
    if (!user) return;
    setError("");
    try {
      const tok = await user.getIdToken();
      const res = await fetch(`/api/${slug}/skriftir/export?period=${currentPeriodKey(offset)}`, { headers: { Authorization: `Bearer ${tok}` } });
      if (!res.ok) { const d = await res.json().catch(() => ({})); setError(`${d.error || res.status}`); return; }
      const name = /filename="([^"]+)"/.exec(res.headers.get("Content-Disposition") || "")?.[1] || `skriftir_${slug}.csv`;
      const url = URL.createObjectURL(await res.blob());
      const a = document.createElement("a");
      a.href = url; a.download = name; a.click();
      URL.revokeObjectURL(url);
    } catch { setError(lang === "is" ? "Netvilla" : "Network error"); }
  };

  if (!user) return <div style={{ padding: 40, textAlign: "center" }}>{t.loading}</div>;
  const periodLabel = data
    ? `${new Date(data.period.start).toLocaleDateString(lang === "is" ? "is-IS" : "en-GB", { day: "numeric", month: "short", timeZone: "UTC" })} – ${new Date(data.period.endDateInclusive + "T00:00:00Z").toLocaleDateString(lang === "is" ? "is-IS" : "en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" })}`
    : currentPeriodKey(offset);

  return (
    <div className="page" style={{ minHeight: "100vh" }}>
      <div style={{ borderBottom: "1px solid var(--border)", padding: "14px 0", background: "var(--bg-surface)", position: "sticky", top: 0, zIndex: 50 }}>
        <div className="container" style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 12 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 16 }}>
            <Link href={`/${slug}`} style={{ color: "var(--text-muted)", fontSize: "0.88rem", textDecoration: "none" }}>{t.back}</Link>
            <h1 style={{ fontSize: "1.3rem", margin: 0 }}>{t.title}</h1>
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <button className="btn btn--ghost btn--sm" aria-label={lang === "is" ? "Fyrra tímabil" : "Previous period"} onClick={() => setOffset(p => p - 1)}>‹</button>
            <span style={{ fontSize: "0.9rem", minWidth: 190, textAlign: "center" }} aria-live="polite">{periodLabel}</span>
            <button className="btn btn--ghost btn--sm" aria-label={lang === "is" ? "Næsta tímabil" : "Next period"} onClick={() => setOffset(p => p + 1)} disabled={offset >= 0}>›</button>
          </div>
          {isAdmin && (
            <select className="form-input" style={{ width: "auto" }} value={selectedUid} onChange={e => setSelectedUid(e.target.value)} aria-label={t.allStaff}>
              <option value="all">{t.allStaff}</option>
              {(data?.summaries || []).map(s => <option key={s.uid} value={s.uid}>{s.name}</option>)}
            </select>
          )}
        </div>
      </div>

      <div className="container" style={{ padding: 24 }}>
        {isAdmin && (
          <div style={{ display: "flex", gap: 10, flexWrap: "wrap", marginBottom: 16 }}>
            <Link className="btn btn--secondary btn--sm" href={`/${slug}/payroll`}>{t.payroll}</Link>
            <Link className="btn btn--secondary btn--sm" href={`/${slug}/payroll?preview=2027-01`}>{t.preview}</Link>
            {process.env.NODE_ENV !== "production" && <>
              <button className="btn btn--ghost btn--sm" onClick={() => doSeed(false)}>{t.seed}</button>
              <button className="btn btn--ghost btn--sm" onClick={() => doSeed(true)}>{t.seedDel}</button>
              {seedMsg && <span className="text-muted" style={{ fontSize: "0.8rem" }}>{seedMsg}</span>}
            </>}
          </div>
        )}

        {loading && <div style={{ textAlign: "center", padding: 60, color: "var(--text-muted)" }} role="status">{t.loading}</div>}
        {error && <div role="alert" style={{ background: "rgba(255,77,106,0.1)", border: "1px solid var(--danger)", borderRadius: 10, padding: 16, color: "var(--danger)", marginBottom: 16 }}>
          {error} <button className="btn btn--ghost btn--sm" onClick={fetchData}>{t.retry}</button></div>}

        {!loading && data && (
          <>
            <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap", marginBottom: 16 }}>
              <span className="badge" style={{ color: data.periodStatus === "locked" ? "var(--accent)" : "#f0a500" }}>{t.period[data.periodStatus]}</span>
              {data.fromSnapshot && <span className="text-muted" style={{ fontSize: "0.82rem" }}>{t.snapshot}</span>}
              {data.summaries.length > 0 && <button className="btn btn--secondary btn--sm" onClick={() => downloadExcel()}>{isAdmin && selectedUid === "all" ? t.excelAll : t.excel}</button>}
              {data.summaries.length > 0 && <button className="btn btn--ghost btn--sm" onClick={() => downloadExcel("summary")}>{t.summaryExcel}</button>}
              {isAdmin && <button className="btn btn--ghost btn--sm" onClick={downloadSkriftir}>{t.skriftirExcel}</button>}
              {isAdmin && <span style={{ marginLeft: "auto", fontWeight: 600 }}>{t.gross}: {kr(data.totalGrossCents)}{data.totalCostCents !== null && ` · ${t.cost}: ${kr(data.totalCostCents)}`}</span>}
            </div>
            {data.summaries.length === 0 && <div className="card" style={{ textAlign: "center", color: "var(--text-muted)" }}>{t.noData}</div>}
            {data.summaries.length > 0 && (() => {
              // Hours by pay category: everyone → employee → shift day → shifts, editable in place.
              const H = 3_600_000;
              const report = data.summaries.map(s => ({ s, total: summarizeLines(s.lines), days: summarizeByDay(s.lines) }));
              const company = report.reduce((acc, r) => addSummary(acc, r.total), emptySummary());
              const cols: [string, keyof HoursSummary][] = [["DV", "day"], ["33%", "p33"], ["45%", "p45"], ["55%", "p55"]];
              if (company.p90 > 0) cols.push(["90%", "p90"]);
              if (company.overtime > 0) cols.push([t.overtime, "overtime"]);
              // Sick leave keeps the shift's premium split in its own columns, so the bookkeeper
              // sees which premiums the sick shift carried, not one number of hours.
              if (company.sick > 0) {
                cols.push([t.sickCols[0], "sickDay"], [t.sickCols[1], "sick33"], [t.sickCols[2], "sick45"], [t.sickCols[3], "sick55"]);
                if (company.sick90 > 0) cols.push([t.sickCols[4], "sick90"]);
              }
              const showSk = isAdmin && Object.values(skTotals).some(v => v > 0);
              const span = cols.length + 4 + (showSk ? 1 : 0);
              const num = (n: number) => (n > 0.004 ? n.toFixed(2) : "");
              const money = (c: number | null) => (c === null ? "—" : kr(c));
              const cells = (x: HoursSummary, strong = false) => (
                <>
                  {cols.map(([, k]) => <td key={k} style={{ textAlign: "right", fontWeight: strong ? 700 : 400 }}>{num(x[k] as number)}</td>)}
                  <td style={{ textAlign: "right", fontWeight: 700 }}>{x.total.toFixed(2)}</td>
                  <td style={{ textAlign: "right", fontWeight: strong ? 700 : 400 }}>{money(x.grossCents)}</td>
                </>
              );
              const editor = edit && (
                <tr>
                  <td colSpan={span} style={{ background: "var(--bg-surface)" }}>
                    <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))", gap: 8 }}>
                      <label className="form-group" style={{ margin: 0 }}><span className="form-label">{t.cols[0]}</span><input type="date" className="form-input" value={edit.date} disabled={edit.mode === "edit" || edit.mode === "break"} onChange={e => setEdit(f => f && { ...f, date: e.target.value })} /></label>
                      <label className="form-group" style={{ margin: 0 }}><span className="form-label">{edit.mode === "break" ? t.breakFrom : t.inT}</span><input type="time" className="form-input" value={edit.inTime} onChange={e => setEdit(f => f && { ...f, inTime: e.target.value })} /></label>
                      <label className="form-group" style={{ margin: 0 }}><span className="form-label">{edit.mode === "break" ? t.breakTo : t.outT}</span><input type="time" className="form-input" value={edit.outTime} onChange={e => setEdit(f => f && { ...f, outTime: e.target.value })} /></label>
                      <label className="form-group" style={{ margin: 0 }}><span className="form-label">{edit.mode === "sick" ? t.note : t.reason}</span><input className="form-input" value={edit.reason} onChange={e => setEdit(f => f && { ...f, reason: e.target.value })} /></label>
                    </div>
                    <div style={{ display: "flex", gap: 8, marginTop: 8, alignItems: "center", flexWrap: "wrap" }}>
                      {edit.mode === "sick" && <span className="badge" style={{ color: "#f0a500" }}>{t.sick}</span>}
                      {edit.mode === "break" && <span className="badge">{t.breakBtn}</span>}
                      <button className="btn btn--primary btn--sm" disabled={editBusy} onClick={submitEdit}>{editBusy ? "…" : t.saveT}</button>
                      <button className="btn btn--ghost btn--sm" disabled={editBusy} onClick={() => setEdit(null)}>{t.cancelT}</button>
                      <span className="text-muted" style={{ fontSize: "0.78rem" }}>{edit.mode === "sick" ? t.sickHint : edit.mode === "break" ? t.breakHint : t.editHint}</span>
                    </div>
                    {edit.mode === "sick" && (() => {
                      const list = plan[`${edit.uid}|${edit.date}`];
                      const matched = plannedFor(edit);
                      return (
                        <div style={{ marginTop: 8, fontSize: "0.8rem", display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
                          <strong>{t.planShift}:</strong>
                          {(list === undefined || list === "loading") && <span className="text-muted">…</span>}
                          {Array.isArray(list) && list.length === 0 && <span className="text-muted">{t.noPlan}</span>}
                          {Array.isArray(list) && list.map(s => (
                            <span key={s.id} style={{ display: "inline-flex", gap: 6, alignItems: "center" }}>
                              <span style={{ fontFamily: "monospace" }}>{s.source === "template" ? "↻ " : ""}{s.startTime}–{s.endTime}</span>
                              {matched?.id === s.id
                                ? <span className="badge" style={{ color: "var(--accent)" }}>{t.fromPlan}</span>
                                : <button type="button" className="btn btn--ghost btn--sm" onClick={() => setEdit(f => f && { ...f, inTime: s.startTime, outTime: s.endTime, shiftId: s.id })}>{t.usePlan}</button>}
                            </span>
                          ))}
                        </div>
                      );
                    })()}
                    {edit.mode === "sick" && (
                      <div style={{ marginTop: 8, fontSize: "0.8rem" }}>
                        <strong>{t.entitlement}:</strong> {entLine(ent[`${edit.uid}|${edit.date}`])}
                        <div className="text-muted" style={{ fontSize: "0.72rem", marginTop: 2 }}>{t.entBasis}</div>
                      </div>
                    )}
                  </td>
                </tr>
              );
              const startAdd = (uid: string, mode: "add" | "sick" = "add") => { setEditMsg(null); setOpenEmp(o => ({ ...o, [uid]: true })); setEdit({ uid, date: data.period.endDateInclusive, inTime: "", outTime: "", reason: "", replaces: [], mode }); };
              return (
                <div className="card" style={{ padding: 0, overflowX: "auto", marginBottom: 16 }}>
                  <table className="table" style={{ fontSize: "0.85rem", minWidth: 640 }}>
                    <thead>
                      <tr>
                        <th>{t.employee}</th>
                        {cols.map(([label]) => <th key={label} style={{ textAlign: "right" }}>{label}</th>)}
                        <th style={{ textAlign: "right" }}>{t.totalHours}</th>
                        <th style={{ textAlign: "right" }}>{t.gross}</th>
                        {showSk && <th style={{ textAlign: "right" }}>{t.skriftir}</th>}
                        <th></th>
                      </tr>
                    </thead>
                    <tbody>
                      <tr style={{ background: "rgba(108,99,255,0.08)" }}>
                        <td style={{ fontWeight: 700 }}>{t.allCompany}</td>
                        {cells(company, true)}
                        {showSk && <td style={{ textAlign: "right", fontWeight: 700 }}>{kr(Math.round(Object.values(skTotals).reduce((a, b) => a + b, 0) * 100))}</td>}
                        <td></td>
                      </tr>
                      {report.map(({ s, total, days }) => (
                        <Fragment key={s.uid}>
                          <tr style={{ cursor: "pointer" }} onClick={() => setOpenEmp(o => ({ ...o, [s.uid]: !o[s.uid] }))} aria-expanded={!!openEmp[s.uid]}>
                            <td><span aria-hidden="true" style={{ display: "inline-block", width: 14 }}>{openEmp[s.uid] ? "▾" : "▸"}</span>{s.name} <span style={{ color: STATUS_COLOR[s.status], fontSize: "0.75rem" }} title={t.status[s.status]}>●</span></td>
                            {cells(total)}
                            {showSk && <td style={{ textAlign: "right" }}>{skTotals[s.uid] > 0 ? kr(Math.round(skTotals[s.uid] * 100)) : ""}</td>}
                            <td style={{ textAlign: "right", whiteSpace: "nowrap" }}>
                              {isAdmin && <button className="btn btn--ghost btn--sm" disabled={editBusy} onClick={e => { e.stopPropagation(); startAdd(s.uid); }}>{t.addShift}</button>}
                              {isAdmin && <button className="btn btn--ghost btn--sm" disabled={editBusy} onClick={e => { e.stopPropagation(); startAdd(s.uid, "sick"); }}>{t.addSick}</button>}
                            </td>
                          </tr>
                          {openEmp[s.uid] && asOf && (isAdmin || s.uid === user.uid) && (
                            <tr><td colSpan={span} style={{ paddingLeft: 28, fontSize: "0.8rem" }}><strong>{t.entitlement}:</strong> {entLine(ent[`${s.uid}|${asOf}`])}</td></tr>
                          )}
                          {openEmp[s.uid] && edit?.uid === s.uid && (edit.mode === "add" || edit.mode === "sick") && editor}
                          {openEmp[s.uid] && days.map(d => {
                            const key = `${s.uid}|${d.date}`;
                            return (
                              <Fragment key={key}>
                                <tr style={{ cursor: "pointer", background: "rgba(0,0,0,0.02)" }} onClick={() => setOpenDay(o => ({ ...o, [key]: !o[key] }))} aria-expanded={!!openDay[key]}>
                                  <td style={{ paddingLeft: 28 }}><span aria-hidden="true" style={{ display: "inline-block", width: 14 }}>{openDay[key] ? "▾" : "▸"}</span>{t.wd[new Date(`${d.date}T00:00:00Z`).getUTCDay()]} {d.date.slice(8, 10)}.{d.date.slice(5, 7)}</td>
                                  {cells(d.summary)}
                                  {showSk && <td></td>}
                                  <td></td>
                                </tr>
                                {openDay[key] && shiftsFromLines(d.lines).map((sh, n) => (
                                  <tr key={n} style={sh.open ? { opacity: 0.75 } : undefined}>
                                    <td style={{ paddingLeft: 56, fontFamily: "monospace" }}>{hhmm(sh.start)}–{sh.open ? "…" : hhmm(sh.end)}{sh.absence && <span className="badge" style={{ marginLeft: 8, color: "#f0a500", fontFamily: "inherit" }}>{t.sick}</span>}</td>
                                    <td colSpan={cols.length}></td>
                                    <td style={{ textAlign: "right" }}>{(sh.durationMs / H).toFixed(2)}</td>
                                    <td></td>
                                    {showSk && <td></td>}
                                    <td style={{ textAlign: "right", whiteSpace: "nowrap" }}>
                                      {isAdmin && sh.absence && (
                                        <button className="btn btn--ghost btn--sm" disabled={editBusy} onClick={() => removeAbsence(s.uid, sh.sourceId)}>{t.remove}</button>
                                      )}
                                      {isAdmin && !sh.absence && (
                                        <>
                                          <button className="btn btn--ghost btn--sm" disabled={editBusy} onClick={() => { setEditMsg(null); setEdit({ uid: s.uid, date: sh.date, inTime: hhmm(sh.start), outTime: sh.open ? "" : hhmm(sh.end), reason: "", replaces: sh.punchIds, mode: "edit" }); }}>{t.edit}</button>
                                          {!sh.open && <button className="btn btn--ghost btn--sm" disabled={editBusy} title={t.breakHint} onClick={() => { setEditMsg(null); setEdit({ uid: s.uid, date: sh.date, inTime: "", outTime: "", reason: "", replaces: sh.punchIds, mode: "break" }); }}>{t.breakBtn}</button>}
                                          <button className="btn btn--ghost btn--sm" disabled={editBusy} onClick={() => removeShift(s.uid, sh.date, sh.punchIds)}>{t.remove}</button>
                                        </>
                                      )}
                                    </td>
                                  </tr>
                                ))}
                                {openDay[key] && edit?.uid === s.uid && (edit.mode === "edit" || edit.mode === "break") && edit.date === d.date && editor}
                              </Fragment>
                            );
                          })}
                          {openEmp[s.uid] && editMsg?.uid === s.uid && (
                            <tr><td colSpan={span}><div role={editMsg.ok ? "status" : "alert"} style={{ fontSize: "0.85rem", color: editMsg.ok ? "var(--accent)" : "var(--danger)" }}>{editMsg.text}</div></td></tr>
                          )}
                        </Fragment>
                      ))}
                    </tbody>
                  </table>
                </div>
              );
            })()}

            {data.summaries.length > 0 && <div style={{ fontWeight: 600, margin: "4px 0 10px" }}>{t.details}</div>}
            <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
              {data.summaries.map(s => {
                const incomplete = s.lines.some(l => l.amountCents === null);
                return (
                  <div key={s.uid} className="card" style={{ padding: 20 }}>
                    <div style={{ display: "flex", justifyContent: "space-between", flexWrap: "wrap", gap: 10, alignItems: "baseline" }}>
                      <div>
                        <div style={{ fontWeight: 600, fontSize: "1.05rem" }}>{s.name}</div>
                        <span style={{ fontSize: "0.8rem", color: STATUS_COLOR[s.status] }}>● {t.status[s.status]}</span>
                        {s.status !== "complete" && <span className="text-muted" style={{ fontSize: "0.8rem" }}> · {t.notFinal}</span>}
                      </div>
                      <div style={{ textAlign: "right" }}>
                        <div className="text-muted" style={{ fontSize: "0.8rem" }}>{t.hours}: {s.totalHours.toFixed(2)}</div>
                        {isAdmin && skTotals[s.uid] > 0 && <div className="text-muted" style={{ fontSize: "0.8rem" }}>{t.skriftir}: {kr(Math.round(skTotals[s.uid] * 100))}</div>}
                        <div style={{ fontSize: "1.3rem", fontWeight: 700 }}>{incomplete ? "—" : kr(s.grossCents)}</div>
                      </div>
                    </div>

                    {s.issues.length > 0 && (
                      <ul style={{ margin: "12px 0 0", paddingLeft: 18, fontSize: "0.85rem" }}>
                        {s.issues.map((i, n) => (
                          <li key={n} style={{ color: i.severity === "blocker" ? "var(--danger)" : "var(--text-secondary)" }}>
                            {ISSUE_TEXT[i.code]?.[lang] ?? i.code}{i.date ? ` (${i.date})` : ""}{i.detail ? ` — ${i.detail}` : ""}
                          </li>
                        ))}
                      </ul>
                    )}

                    <button className="btn btn--ghost btn--sm" style={{ marginTop: 12 }} aria-expanded={!!open[s.uid]} onClick={() => setOpen(o => ({ ...o, [s.uid]: !o[s.uid] }))}>
                      {open[s.uid] ? t.hideLines : t.lines} ({s.lines.length})
                    </button>
                    {open[s.uid] && (
                      <div style={{ overflowX: "auto", marginTop: 8 }}>
                        <table className="table" style={{ fontSize: "0.82rem" }}>
                          <thead><tr>{t.cols.map(c => <th key={c}>{c}</th>)}</tr></thead>
                          <tbody>
                            {s.lines.map((l, n) => (
                              <tr key={n} style={l.estimate ? { opacity: 0.75 } : undefined}>
                                <td>{l.date}</td>
                                <td style={{ fontFamily: "monospace" }}>{l.durationMs ? `${hhmm(l.start)}–${hhmm(l.end)}` : ""}</td>
                                <td>{lang === "is" ? l.labelIs : l.labelEn}{l.holiday ? ` · ${l.holiday}` : ""}</td>
                                <td>{l.durationMs ? (l.durationMs / 3_600_000).toFixed(2) : ""}</td>
                                <td>{l.rateCents === null ? "" : formatKr(l.rateCents)}</td>
                                <td>{kr(l.amountCents)}</td>
                                <td>{l.versionId ?? "—"}{l.versionStatus === "draft" && <span style={{ color: "#f0a500" }}> ({t.draftRate})</span>}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}

                    {s.cost && (
                      <details style={{ marginTop: 10, fontSize: "0.85rem" }}>
                        <summary>{t.cost}: {kr(s.cost.totalCents)}{s.cost.rateStatus !== "verified" && ` (${t.notFinal})`}</summary>
                        <div style={{ display: "grid", gridTemplateColumns: "1fr auto", gap: "4px 16px", marginTop: 8, maxWidth: 420 }}>
                          <span>{t.gross}</span><span>{kr(s.cost.grossCents)}</span>
                          <span>{t.orlof}</span><span>{kr(s.cost.orlofCents)}</span>
                          <span>{t.pension}</span><span>{kr(s.cost.employerPensionCents)}</span>
                          <span>{t.funds}</span><span>{kr(s.cost.unionFundsCents)}</span>
                          <span>{t.tg}</span><span>{kr(s.cost.tryggingagjaldCents)}</span>
                          <strong>{t.total}</strong><strong>{kr(s.cost.totalCents)}</strong>
                        </div>
                        <div className="text-muted" style={{ marginTop: 8 }}>{t.excluded}: {s.cost.excluded.join(" · ")}</div>
                      </details>
                    )}
                  </div>
                );
              })}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
