"use client";
// "Stofna lágmarkskjör": starting terms for everyone who has none, in one go.
// The employer picks the wage class and arrangement for the group (and may
// override the class and the start date per person); the engine then pays each
// person the agreement minimum for their age and seniority.
import { useCallback, useEffect, useMemo, useState } from "react";
import { type Step, type WageClass } from "@/lib/payroll/agreements";
import { ISSUE_TEXT, type IssueCode } from "@/lib/payroll/issues";
import { formatRate } from "@/lib/payroll/money";
import { resolveRates } from "@/lib/payroll/rates";
import type { EmploymentTerms, WorkingArrangement } from "@/lib/payroll/terms";

type Lang = "is" | "en";
type Api = (path: string, init?: RequestInit) => Promise<{ res: Response; d: Record<string, unknown> & { error?: string } }>;
interface Candidate { uid: string; name: string; hasKennitala: boolean; birthDate: string | null; firstPunchDate: string | null }
interface RowState { on: boolean; wageClass: "" | "6" | "7"; start: string }
interface Result { created: { uid: string; name: string; wageClass: number; effectiveFrom: string }[]; skipped: { uid: string; reason: string }[] }

const STEP_LABEL: Record<Step, [string, string]> = { start: ["Byrjun", "Start"], y1: ["1 ár", "1 yr"], y3: ["3 ár", "3 yrs"], y5: ["5 ár", "5 yrs"] };

const TEXT = {
  is: {
    button: (n: number) => `Stofna lágmarkskjör fyrir ${n} sem vantar`, none: "Allir hafa skráð kjör.", title: "Lágmarkskjör fyrir þá sem vantar",
    intro: "Veldu launaflokk og vinnufyrirkomulag fyrir hópinn. Kerfið reiknar lágmark kjarasamnings fyrir hvern og einn eftir aldri (úr kennitölu) og starfsaldri (frá upphafsdegi). Eingöngu byrjunarkjör: þeir sem eiga kjör nú þegar eru ekki á listanum.",
    cls: "Launaflokkur hópsins", cls6: "6 — almennt starfsfólk veitingahúsa", cls7: "7 — sérþjálfað starfsfólk", arr: "Vinnufyrirkomulag", shift: "Vaktavinna", casual: "Tilfallandi vinna", day: "Dagvinna",
    pct: "Starfshlutfall %", reason: "Ástæða / heimild", name: "Nafn", birth: "Fæðingardagur", noKt: "kennitölu vantar í prófíl", start: "Upphaf ráðningar", firstPunch: "fyrsta stimplun", today: "í dag",
    rowCls: "Flokkur", group: "hópsins", preview: "Lágmark nú", submit: (n: number) => `Skrá kjör fyrir ${n}`, close: "Loka", busy: "...", loading: "Hleður...",
    done: (n: number) => `✅ Kjör skráð fyrir ${n}.`, skipped: "Sleppt", hasTerms: "átti kjör", netErr: "Netvilla — ekki vistað", notSaved: "Ekki vistað",
    warnNoBirth: "Án fæðingardags gildir 22 ára reglan ekki — skráðu kennitölu í prófílinn eða kjörin sér.",
  },
  en: {
    button: (n: number) => `Create minimum terms for ${n} without any`, none: "Everyone has terms.", title: "Minimum terms for those without any",
    intro: "Pick the wage class and working arrangement for the group. The engine pays each person the agreement minimum for their age (from the kennitala) and seniority (from the start date). Starting terms only: anyone who already has terms is not listed.",
    cls: "Group wage class", cls6: "6 — general restaurant staff", cls7: "7 — specially trained staff", arr: "Working arrangement", shift: "Shift work", casual: "Casual work", day: "Day work",
    pct: "Employment %", reason: "Reason / source", name: "Name", birth: "Birth date", noKt: "no kennitala on profile", start: "Employment start", firstPunch: "first punch", today: "today",
    rowCls: "Class", group: "group", preview: "Minimum now", submit: (n: number) => `Record terms for ${n}`, close: "Close", busy: "...", loading: "Loading...",
    done: (n: number) => `✅ Terms recorded for ${n}.`, skipped: "Skipped", hasTerms: "had terms", netErr: "Network error — not saved", notSaved: "Not saved",
    warnNoBirth: "Without a birth date the age-22 rule cannot apply — add the kennitala to the profile or record terms individually.",
  },
};

export default function BulkTerms({ api, lang, onDone }: { api: Api; lang: Lang; onDone: () => Promise<void> | void }) {
  const t = TEXT[lang];
  const [data, setData] = useState<{ date: string; reason: string; candidates: Candidate[] } | null>(null);
  const [err, setErr] = useState("");
  const [open, setOpen] = useState(false);
  const [cls, setCls] = useState<"6" | "7">("6");
  const [arr, setArr] = useState<WorkingArrangement>("shift");
  const [pct, setPct] = useState("100");
  const [reason, setReason] = useState("");
  const [rows, setRows] = useState<Record<string, RowState>>({});
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<Result | null>(null);

  const load = useCallback(async () => {
    const { res, d } = await api("/terms/bulk");
    if (!res.ok) { setErr(String(d.error ?? res.status)); return; }
    const next = d as unknown as { date: string; reason: string; candidates: Candidate[] };
    setData(next);
    setReason((r) => r || next.reason);
    setRows((prev) => Object.fromEntries(next.candidates.map((c) => [c.uid, prev[c.uid] ?? { on: true, wageClass: "", start: c.firstPunchDate ?? next.date }])));
  }, [api]);
  useEffect(() => { load(); }, [load]);

  const chosen = useMemo(() => (data?.candidates ?? []).filter((c) => rows[c.uid]?.on), [data, rows]);

  // Same engine as payroll: what each person would be paid today, nothing saved.
  const preview = (c: Candidate) => {
    const r = rows[c.uid];
    if (!data || !r) return null;
    const terms: EmploymentTerms = {
      id: "preview", uid: c.uid, effectiveFrom: "1900-01-01", recordedAt: "", recordedBy: "", reason: "", status: "active",
      agreementId: "efling_sa_hotel", workingArrangement: arr, payType: "hourly", employmentPercentage: Number(pct) || 100,
      wageClass: Number(r.wageClass || cls) as WageClass, managementRole: false, birthDate: c.birthDate, employerStartDate: r.start || data.date,
      priorIndustryMonths: null, experienceVerifiedOn: null, stepOverride: null, personalDayRate: null, monthlySalary: null, fixedAdditions: [], orlofOverrideBp: null,
    };
    const res = resolveRates([terms], data.date);
    if (!res.ok) return { ok: false as const, issues: res.issues.map((i) => i.code) };
    return { ok: true as const, step: res.rates.step, dayCents: res.rates.dayCents, issues: res.rates.issues.map((i) => i.code).filter((c) => c !== "unverified_rate_version") as IssueCode[] };
  };

  const submit = async () => {
    if (!data || chosen.length === 0) return;
    setBusy(true); setResult(null); setErr("");
    const body = {
      wageClass: Number(cls), workingArrangement: arr, employmentPercentage: Number(pct) || 100, reason,
      rows: chosen.map((c) => ({ uid: c.uid, wageClass: rows[c.uid].wageClass ? Number(rows[c.uid].wageClass) : null, employerStartDate: rows[c.uid].start || null })),
    };
    try {
      const { res, d } = await api("/terms/bulk", { method: "POST", body: JSON.stringify(body) });
      if (res.ok) { setResult(d as unknown as Result); await Promise.all([load(), onDone()]); }
      else setErr(`${t.notSaved} (${res.status}): ${String(d.error ?? "")}`);
    } catch { setErr(t.netErr); }
    finally { setBusy(false); }
  };

  if (!data && !err) return <span className="text-muted" style={{ fontSize: "0.85rem" }}>{t.loading}</span>;
  const n = data?.candidates.length ?? 0;
  if (!open) {
    return (
      <div style={{ display: "flex", gap: 12, alignItems: "center", flexWrap: "wrap" }}>
        {n > 0
          ? <button className="btn btn--primary btn--sm" onClick={() => { setOpen(true); setResult(null); }}>{t.button(n)}</button>
          : <span className="text-muted" style={{ fontSize: "0.85rem" }}>{t.none}</span>}
        {result && <span role="status" style={{ color: "var(--accent)", fontSize: "0.88rem" }}>{t.done(result.created.length)}</span>}
        {err && <span role="alert" style={{ color: "var(--danger)", fontSize: "0.88rem" }}>{err}</span>}
      </div>
    );
  }
  const nameOf = (uid: string) => data?.candidates.find((c) => c.uid === uid)?.name ?? uid;
  return (
    <div style={{ border: "1px solid var(--border)", borderRadius: 10, padding: 16, background: "var(--bg-surface)" }}>
      <h3 style={{ fontSize: "1rem", margin: "0 0 6px" }}>{t.title}</h3>
      <p className="text-secondary" style={{ fontSize: "0.85rem", marginTop: 0 }}>{t.intro}</p>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))", gap: 12 }}>
        <label className="form-group" style={{ margin: 0 }}><span className="form-label">{t.cls}</span>
          <select className="form-input" value={cls} onChange={(e) => setCls(e.target.value as "6" | "7")}><option value="6">{t.cls6}</option><option value="7">{t.cls7}</option></select></label>
        <label className="form-group" style={{ margin: 0 }}><span className="form-label">{t.arr}</span>
          <select className="form-input" value={arr} onChange={(e) => setArr(e.target.value as WorkingArrangement)}><option value="shift">{t.shift}</option><option value="casual">{t.casual}</option><option value="day">{t.day}</option></select></label>
        <label className="form-group" style={{ margin: 0 }}><span className="form-label">{t.pct}</span>
          <input className="form-input" type="number" min={1} max={100} value={pct} onChange={(e) => setPct(e.target.value)} /></label>
        <label className="form-group" style={{ margin: 0, gridColumn: "1 / -1" }}><span className="form-label">{t.reason}</span>
          <input className="form-input" value={reason} onChange={(e) => setReason(e.target.value)} /></label>
      </div>
      <div style={{ overflowX: "auto", marginTop: 12 }}>
        <table className="table" style={{ fontSize: "0.84rem" }}>
          <thead><tr><th></th><th>{t.name}</th><th>{t.birth}</th><th>{t.start}</th><th>{t.rowCls}</th><th>{t.preview}</th></tr></thead>
          <tbody>
            {(data?.candidates ?? []).map((c) => {
              const r = rows[c.uid];
              if (!r) return null;
              const p = r.on ? preview(c) : null;
              return (
                <tr key={c.uid} style={r.on ? undefined : { opacity: 0.5 }}>
                  <td><input type="checkbox" aria-label={c.name} checked={r.on} onChange={(e) => setRows((s) => ({ ...s, [c.uid]: { ...s[c.uid], on: e.target.checked } }))} /></td>
                  <td>{c.name}</td>
                  <td>{c.birthDate ?? <span style={{ color: "var(--danger)" }}>{t.noKt}</span>}</td>
                  <td>
                    <input className="form-input" type="date" style={{ width: "auto" }} value={r.start} onChange={(e) => setRows((s) => ({ ...s, [c.uid]: { ...s[c.uid], start: e.target.value } }))} />
                    <div className="text-muted" style={{ fontSize: "0.75rem" }}>{c.firstPunchDate ? `${t.firstPunch} ${c.firstPunchDate}` : t.today}</div>
                  </td>
                  <td>
                    <select className="form-input" style={{ width: "auto" }} value={r.wageClass} onChange={(e) => setRows((s) => ({ ...s, [c.uid]: { ...s[c.uid], wageClass: e.target.value as RowState["wageClass"] } }))}>
                      <option value="">{cls} ({t.group})</option><option value="6">6</option><option value="7">7</option>
                    </select>
                  </td>
                  <td>
                    {p && (p.ok
                      ? <>{formatRate(p.dayCents)} kr · {STEP_LABEL[p.step!][lang === "is" ? 0 : 1]}{p.issues.length > 0 && <div style={{ color: "#f0a500", fontSize: "0.78rem" }}>{p.issues.map((x) => ISSUE_TEXT[x]?.[lang] ?? x).join("; ")}</div>}</>
                      : <span style={{ color: "var(--danger)" }}>{p.issues.map((x) => ISSUE_TEXT[x]?.[lang] ?? x).join("; ")}</span>)}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {chosen.some((c) => !c.birthDate) && <p style={{ color: "#f0a500", fontSize: "0.82rem" }}>{t.warnNoBirth}</p>}
      <div style={{ display: "flex", gap: 12, alignItems: "center", marginTop: 12, flexWrap: "wrap" }}>
        <button className="btn btn--primary" disabled={busy || chosen.length === 0 || reason.trim().length < 3} onClick={submit}>{busy ? t.busy : t.submit(chosen.length)}</button>
        <button className="btn btn--ghost btn--sm" onClick={() => setOpen(false)}>{t.close}</button>
        {result && <span role="status" style={{ color: "var(--accent)", fontSize: "0.88rem" }}>{t.done(result.created.length)}{result.skipped.length > 0 && ` · ${t.skipped}: ${result.skipped.map((s) => `${nameOf(s.uid)} (${s.reason === "has_terms" ? t.hasTerms : s.reason})`).join(", ")}`}</span>}
        {err && <span role="alert" style={{ color: "var(--danger)", fontSize: "0.88rem" }}>{err}</span>}
      </div>
    </div>
  );
}
