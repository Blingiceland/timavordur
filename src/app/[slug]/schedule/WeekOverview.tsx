"use client";
import { useCallback, useEffect, useState } from "react";
import type { User } from "firebase/auth";
import type { SickEntitlementResult } from "@/lib/payroll/sick-entitlement";
import {
  barGeometry, buildWeekOverview, hoursOf, plannedSpan, weekDates, addDays,
  type ActualShiftLite, type CellStatus, type PlannedShiftLite, type SickShiftLite, type WeekCell,
} from "@/lib/week-overview";
import { ABSENCE_ERRORS, CORRECTION_ERRORS, errorText, type Lang } from "../_portal/shift-errors";

// Vikuyfirlit — the week as MyTimePlan's planning view shows it: a row per employee, a
// cell per day with the planned shift, what was clocked and any sick shift as bars on
// one time axis. A manager opens a day to record sick leave for the planned shift (the
// pay then follows that shift), fix or add the clocked times, or confirm the shift as
// planned. Plan edits stay in the day view's modal (onEditPlanned).

const T = {
  is: {
    attendance: "Viðvera", plan: "Plan", actual: "Raun", sick: "Veikindi", hours: "klst", totals: "Samtals",
    noPlan: "Engin vakt í plani", noActual: "Engin stimplun", inProgress: "í gangi", loading: "Hleður…",
    markSick: "Veikindi", markSickTitle: "Skrá veikindi fyrir þessa vakt — greidd eins og vaktin með sama álagi",
    confirmPlanned: "Skrá eins og plan", confirmPlannedTitle: "Skrá vaktina sem unna með tímum úr plani (stimpilklukka ekki notuð)",
    editPlan: "Breyta plani", edit: "Breyta", remove: "Fjarlægja", add: "+ Bæta við vakt", addSick: "+ Veikindi án plans",
    inT: "Inn", outT: "Út", reason: "Ástæða", note: "Athugasemd", save: "Vista", cancel: "Hætta við", close: "Loka",
    removeConfirm: "Fjarlægja þessa vakt úr tímaskýrslunni?", removeSickConfirm: "Fella niður þessa veikindaskráningu?",
    removedReason: "Fjarlægt í vikuyfirliti", plannedReason: "Vakt skv. plani, staðfest í vikuyfirliti",
    requestSent: "Beiðni send til samþykktar annars stjórnanda", saved: "Vistað", sickSaved: "Veikindi skráð",
    entExhausted: "Veikindaréttur fullnýttur", entConfirm: "Skrá samt og greiða eins og unna vakt?", beyond: "umfram rétt",
    timeRequired: "Settu inn a.m.k. einn tíma", bothRequired: "Settu inn upphaf og lok",
    breakBtn: "Hlé", breakFrom: "Hlé frá", breakTo: "Hlé til", breakSaved: "Hlé sett inn",
    breakHint: "Ólaunað hlé: vaktin skiptist í tvennt um hléð og hver hluti er verðlagður eftir sínum tíma.",
    status: { empty: "", planned: "Í plani", worked: "Unnin", unplanned: "Unnin, ekki í plani", sick: "Veikindi", missed: "Vakt ekki stimpluð" } as Record<CellStatus, string>,
    legend: "Stikan sýnir daginn frá 00:00 til 06:00 næsta morgun. Ljós = plan, dökk = stimplað, gul = veikindi. Smelltu á dag til að breyta viðveru.",
    legendStaff: "Stikan sýnir daginn frá 00:00 til 06:00 næsta morgun. Ljós = plan, dökk = stimplað, gul = veikindi.",
    netErr: "Netvilla",
  },
  en: {
    attendance: "Attendance", plan: "Plan", actual: "Actual", sick: "Sick", hours: "h", totals: "Totals",
    noPlan: "No planned shift", noActual: "Not clocked", inProgress: "in progress", loading: "Loading…",
    markSick: "Sick leave", markSickTitle: "Record sick leave for this shift — paid like the shift, same premiums",
    confirmPlanned: "Record as planned", confirmPlannedTitle: "Record the shift as worked with the planned times (no clock-in)",
    editPlan: "Edit plan", edit: "Edit", remove: "Remove", add: "+ Add shift", addSick: "+ Sick leave without a plan",
    inT: "In", outT: "Out", reason: "Reason", note: "Note", save: "Save", cancel: "Cancel", close: "Close",
    removeConfirm: "Remove this shift from the timesheet?", removeSickConfirm: "Cancel this sick-leave record?",
    removedReason: "Removed in the week overview", plannedReason: "Shift as planned, confirmed in the week overview",
    requestSent: "Request sent for another manager's approval", saved: "Saved", sickSaved: "Sick leave recorded",
    entExhausted: "Sick-leave entitlement used up", entConfirm: "Record anyway and pay as if worked?", beyond: "beyond entitlement",
    timeRequired: "Enter at least one time", bothRequired: "Enter start and end",
    breakBtn: "Break", breakFrom: "Break from", breakTo: "Break to", breakSaved: "Break inserted",
    breakHint: "Unpaid break: the shift is split in two around it and each part is priced on its own time.",
    status: { empty: "", planned: "Planned", worked: "Worked", unplanned: "Worked, not planned", sick: "Sick leave", missed: "Shift not clocked" } as Record<CellStatus, string>,
    legend: "The bar shows the day from 00:00 to 06:00 the next morning. Light = plan, dark = clocked, amber = sick. Click a day to change attendance.",
    legendStaff: "The bar shows the day from 00:00 to 06:00 the next morning. Light = plan, dark = clocked, amber = sick.",
    netErr: "Network error",
  },
};

const STATUS_EDGE: Record<CellStatus, string> = { empty: "transparent", planned: "var(--border)", worked: "#10b981", unplanned: "#3b82f6", sick: "#f0a500", missed: "var(--danger)" };
const SICK = "#f0a500";
const hhmm = (iso: string) => iso.slice(11, 16);

export interface StaffColor { bg: string; border: string; text: string }

interface Props {
  slug: string;
  user: User;
  lang: Lang;
  /** Monday, YYYY-MM-DD. */
  weekStart: string;
  staff: { uid: string; name: string }[];
  planned: PlannedShiftLite[];
  planLoading: boolean;
  isManager: boolean;
  colorOf: (uid: string) => StaffColor;
  /** Open the plan editor for a one-off shift (the day view's modal). */
  onEditPlanned: (shiftId: string) => void;
}

interface Attendance { shifts: ActualShiftLite[]; absences: SickShiftLite[] }
interface Dialog { uid: string; name: string; date: string }
/** A worked shift being edited (punchIds) or added (null), a break splitting a shift (punchIds), or sick leave typed by hand. */
interface RowEdit { kind: "work" | "sick" | "break"; punchIds: string[] | null; inTime: string; outTime: string; reason: string }

export default function WeekOverview(p: Props) {
  const { slug, user, lang, weekStart, isManager } = p;
  const t = T[lang];
  const dates = weekDates(weekStart);
  const loc = lang === "is" ? "is-IS" : "en-GB";
  const fmtH = (h: number) => { const s = (Math.round(h * 100) / 100).toFixed(2).replace(/\.?0+$/, ""); return lang === "is" ? s.replace(".", ",") : s; };
  const dayLabel = (date: string, long = false) =>
    new Date(`${date}T00:00:00Z`).toLocaleDateString(loc, long ? { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" } : { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });

  const [att, setAtt] = useState<Attendance | null>(null);
  const [attLoading, setAttLoading] = useState(true);
  const [version, setVersion] = useState(0);
  const refresh = () => setVersion(v => v + 1);
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    let cancelled = false;
    (async () => {
      setAttLoading(true);
      try {
        const tok = await user.getIdToken();
        const res = await fetch(`/api/${slug}/attendance?from=${weekStart}&to=${addDays(weekStart, 6)}`, { headers: { Authorization: `Bearer ${tok}` } });
        const d = await res.json().catch(() => ({}));
        if (!cancelled) { setAtt(res.ok ? { shifts: d.shifts ?? [], absences: d.absences ?? [] } : { shifts: [], absences: [] }); setNow(Date.now()); }
      } catch { if (!cancelled) setAtt({ shifts: [], absences: [] }); }
      finally { if (!cancelled) setAttLoading(false); }
    })();
    return () => { cancelled = true; };
  }, [user, slug, weekStart, version]);

  const rows = buildWeekOverview({ dates, staff: p.staff, planned: p.planned, actual: att?.shifts ?? [], sick: att?.absences ?? [], now });

  // ── Dialog: one employee, one day ─────────────────────────────────────────────
  const [dialog, setDialog] = useState<Dialog | null>(null);
  const [rowEdit, setRowEdit] = useState<RowEdit | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ text: string; ok: boolean } | null>(null);
  const openDialog = (uid: string, name: string, date: string) => { if (!isManager) return; setDialog({ uid, name, date }); setRowEdit(null); setMsg(null); };
  const closeDialog = () => { setDialog(null); setRowEdit(null); setMsg(null); };
  const cell: WeekCell | null = dialog ? rows.find(r => r.uid === dialog.uid)?.cells.find(c => c.date === dialog.date) ?? null : null;

  const api = useCallback(async (path: string, init: RequestInit) => {
    const tok = await user.getIdToken();
    const res = await fetch(`/api/${slug}/${path}`, { ...init, headers: { "Content-Type": "application/json", Authorization: `Bearer ${tok}` } });
    const body = await res.json().catch(() => ({})) as Record<string, unknown>;
    return { ok: res.ok, status: res.status, body };
  }, [user, slug]);

  /** A direct correction for those below the caller; for anyone else it files a request. A break goes to corrections/split. */
  const correction = async (uid: string, body: Record<string, unknown>, path: "corrections" | "corrections/split" = "corrections") => {
    setBusy(true); setMsg(null);
    try {
      const r = await api(path, { method: "POST", body: JSON.stringify({ uid, ...body }) });
      if (!r.ok) { setMsg({ ok: false, text: errorText(CORRECTION_ERRORS, r.body.error, lang, `${r.body.error || r.status}`) }); return false; }
      setMsg({ ok: true, text: r.body.applied === false ? t.requestSent : path === "corrections/split" ? t.breakSaved : t.saved });
      setRowEdit(null); refresh();
      return true;
    } catch { setMsg({ ok: false, text: t.netErr }); return false; }
    finally { setBusy(false); }
  };
  const recordSick = async (uid: string, body: Record<string, unknown>) => {
    setBusy(true); setMsg(null);
    try {
      let r = await api("absences", { method: "POST", body: JSON.stringify({ uid, ...body }) });
      if (!r.ok && r.body.error === "entitlement_exhausted") {
        // Past the employee's veikindaréttur: the manager decides, and the record says so.
        const e = r.body.entitlement as SickEntitlementResult | undefined;
        const state = e?.ok ? ` (${fmtH(e.usedDays)} / ${fmtH(e.entitledDays)})` : "";
        if (!window.confirm(`${t.entExhausted}${state}. ${t.entConfirm}`)) return false;
        r = await api("absences", { method: "POST", body: JSON.stringify({ uid, ...body, overEntitlement: true }) });
      }
      if (!r.ok) { setMsg({ ok: false, text: errorText(ABSENCE_ERRORS, r.body.error, lang, `${r.body.error || r.status}`) }); return false; }
      setMsg({ ok: true, text: t.sickSaved });
      setRowEdit(null); refresh();
      return true;
    } catch { setMsg({ ok: false, text: t.netErr }); return false; }
    finally { setBusy(false); }
  };
  const voidSick = async (id: string) => {
    if (!window.confirm(t.removeSickConfirm)) return;
    setBusy(true); setMsg(null);
    try {
      const r = await api(`absences?id=${encodeURIComponent(id)}`, { method: "DELETE" });
      if (!r.ok) { setMsg({ ok: false, text: errorText(ABSENCE_ERRORS, r.body.error, lang, `${r.body.error || r.status}`) }); return; }
      refresh();
    } catch { setMsg({ ok: false, text: t.netErr }); }
    finally { setBusy(false); }
  };
  const submitRow = async () => {
    if (!dialog || !rowEdit) return;
    if (rowEdit.kind === "sick") {
      if (!rowEdit.inTime || !rowEdit.outTime) { setMsg({ ok: false, text: t.bothRequired }); return; }
      await recordSick(dialog.uid, { date: dialog.date, startTime: rowEdit.inTime, endTime: rowEdit.outTime, note: rowEdit.reason });
      return;
    }
    if (rowEdit.kind === "break") {
      if (!rowEdit.inTime || !rowEdit.outTime) { setMsg({ ok: false, text: errorText(CORRECTION_ERRORS, "invalid_break", lang, t.bothRequired) }); return; }
      await correction(dialog.uid, { date: dialog.date, punchIds: rowEdit.punchIds ?? [], breakStart: rowEdit.inTime, breakEnd: rowEdit.outTime, reason: rowEdit.reason }, "corrections/split");
      return;
    }
    if (!rowEdit.inTime && !rowEdit.outTime) { setMsg({ ok: false, text: t.timeRequired }); return; }
    await correction(dialog.uid, { date: dialog.date, inTime: rowEdit.inTime, outTime: rowEdit.outTime, reason: rowEdit.reason, replaces: rowEdit.punchIds ?? [] });
  };

  // ── Rendering ────────────────────────────────────────────────────────────────
  type BarSpec = { left: number; width: number; color: string; outline?: boolean; title: string };
  const bar = ({ left, width, color, outline, title }: BarSpec, i: number) => (
    <div key={i} title={title} style={{ position: "absolute", left: `${left}%`, width: `${Math.max(width, 0.8)}%`, top: outline ? 2 : 11, height: outline ? 7 : 8, borderRadius: 3,
      background: outline ? "transparent" : color, border: outline ? `1.5px solid ${color}` : "none", opacity: outline ? 0.9 : 1 }} />
  );
  const renderCell = (uid: string, name: string, c: WeekCell) => {
    const color = p.colorOf(uid);
    const bars: BarSpec[] = [];
    for (const s of c.planned) { const sp = plannedSpan(s); const g = barGeometry(sp.start, sp.end, c.date); if (g) bars.push({ ...g, color: color.border, outline: true, title: `${t.plan} ${s.startTime}–${s.endTime}` }); }
    for (const a of c.actual) { const g = barGeometry(Date.parse(a.start), Date.parse(a.end), c.date); if (g) bars.push({ ...g, color: color.border, title: `${t.actual} ${hhmm(a.start)}–${a.open ? "…" : hhmm(a.end)}` }); }
    for (const s of c.sick) { const g = barGeometry(Date.parse(s.start), Date.parse(s.end), c.date); if (g) bars.push({ ...g, color: SICK, title: `${t.sick} ${s.startTime}–${s.endTime}` }); }
    const clickable = isManager;
    return (
      <td key={c.date} onClick={() => openDialog(uid, name, c.date)} title={t.status[c.status] || undefined}
        role={clickable ? "button" : undefined} tabIndex={clickable ? 0 : undefined} aria-label={clickable ? `${name} · ${dayLabel(c.date)}` : undefined}
        onKeyDown={e => { if (clickable && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); openDialog(uid, name, c.date); } }}
        style={{ padding: "6px 6px", border: "1px solid var(--border)", borderTop: "none", verticalAlign: "top", cursor: clickable ? "pointer" : "default", borderLeft: `3px solid ${STATUS_EDGE[c.status]}`, minWidth: 108 }}>
        <div style={{ position: "relative", height: 21, background: "repeating-linear-gradient(90deg, var(--bg-surface) 0 19.9%, var(--border) 19.9% 20%)", borderRadius: 3 }}>
          {bars.map(bar)}
        </div>
        <div style={{ fontSize: "0.7rem", fontFamily: "monospace", lineHeight: 1.35, marginTop: 3 }}>
          {c.planned.map(s => <div key={s.id} style={{ color: "var(--text-muted)" }}>{s.source === "template" ? "↻ " : "• "}{s.startTime}–{s.endTime}</div>)}
          {c.actual.map((a, i) => <div key={i} style={{ fontWeight: 700 }}>{hhmm(a.start)}–{a.open ? "…" : hhmm(a.end)}</div>)}
          {c.sick.map(s => <div key={s.id} style={{ color: SICK, fontWeight: 600 }}>{t.sick} {s.startTime}–{s.endTime}</div>)}
          {c.status === "missed" && <div style={{ color: "var(--danger)" }}>{t.status.missed}</div>}
        </div>
      </td>
    );
  };

  return (
    <div className="container" style={{ padding: "16px 24px" }}>
      <div style={{ overflowX: "auto" }}>
        <table style={{ width: "100%", borderCollapse: "separate", borderSpacing: 0, minWidth: 900, fontSize: "0.82rem" }}>
          <thead>
            <tr>
              <th style={{ padding: "10px 8px", textAlign: "left", border: "1px solid var(--border)", borderRadius: "8px 0 0 0", background: "var(--bg-card)", position: "sticky", left: 0, zIndex: 1 }}>{t.attendance}</th>
              {dates.map(d => {
                const dow = new Date(`${d}T00:00:00Z`).getUTCDay();
                const isToday = d === new Date().toISOString().slice(0, 10);
                return (
                  <th key={d} style={{ padding: "10px 8px", textAlign: "center", border: "1px solid var(--border)", borderLeft: "none", fontWeight: 700, background: isToday ? "var(--brand)" : dow === 0 || dow === 6 ? "var(--bg-surface)" : "var(--bg-card)", color: isToday ? "#fff" : "var(--text-primary)" }}>
                    {dayLabel(d)}
                  </th>
                );
              })}
              <th style={{ padding: "10px 8px", textAlign: "right", border: "1px solid var(--border)", borderLeft: "none", borderRadius: "0 8px 0 0", background: "var(--bg-card)", whiteSpace: "nowrap" }}>{t.plan} / {t.actual} / {t.sick}</th>
            </tr>
          </thead>
          <tbody>
            {(p.planLoading || attLoading) && rows.length === 0 && (
              <tr><td colSpan={9} style={{ padding: 24, textAlign: "center", color: "var(--text-muted)", border: "1px solid var(--border)", borderTop: "none" }}>{t.loading}</td></tr>
            )}
            {rows.map(r => {
              const color = p.colorOf(r.uid);
              return (
                <tr key={r.uid}>
                  <td style={{ padding: "8px", border: "1px solid var(--border)", borderTop: "none", fontWeight: 700, color: color.text, background: color.bg, position: "sticky", left: 0, whiteSpace: "nowrap" }}>{r.name}</td>
                  {r.cells.map(c => renderCell(r.uid, r.name, c))}
                  <td style={{ padding: "8px", border: "1px solid var(--border)", borderTop: "none", borderLeft: "none", textAlign: "right", fontFamily: "monospace", whiteSpace: "nowrap" }}>
                    <span style={{ color: "var(--text-muted)" }}>{fmtH(r.totals.planned)}</span> / <strong>{fmtH(r.totals.actual)}</strong> / <span style={{ color: r.totals.sick > 0 ? SICK : "var(--text-muted)" }}>{fmtH(r.totals.sick)}</span>
                  </td>
                </tr>
              );
            })}
            {rows.length > 0 && (
              <tr>
                <td style={{ padding: "8px", border: "1px solid var(--border)", borderTop: "none", fontWeight: 700, position: "sticky", left: 0, background: "var(--bg-card)" }}>{t.totals}</td>
                <td colSpan={7} style={{ border: "1px solid var(--border)", borderTop: "none" }}></td>
                <td style={{ padding: "8px", border: "1px solid var(--border)", borderTop: "none", borderLeft: "none", textAlign: "right", fontFamily: "monospace", fontWeight: 700, whiteSpace: "nowrap" }}>
                  {fmtH(rows.reduce((s, r) => s + r.totals.planned, 0))} / {fmtH(rows.reduce((s, r) => s + r.totals.actual, 0))} / {fmtH(rows.reduce((s, r) => s + r.totals.sick, 0))}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      <div style={{ marginTop: 10, fontSize: "0.75rem", color: "var(--text-muted)", display: "flex", gap: 14, flexWrap: "wrap", alignItems: "center" }}>
        <span>{isManager ? t.legend : t.legendStaff}</span>
        {(["worked", "unplanned", "sick", "missed"] as CellStatus[]).map(s => (
          <span key={s} style={{ display: "inline-flex", alignItems: "center", gap: 5 }}><span style={{ width: 3, height: 12, background: STATUS_EDGE[s], display: "inline-block" }} />{t.status[s]}</span>
        ))}
      </div>

      {dialog && cell && (
        <div style={{ position: "fixed", inset: 0, zIndex: 300, display: "flex", alignItems: "center", justifyContent: "center", background: "rgba(0,0,0,0.45)", padding: 24 }} onClick={closeDialog}>
          <div className="card" role="dialog" aria-modal="true" style={{ width: "100%", maxWidth: 560, padding: 24, maxHeight: "90vh", overflowY: "auto" }} onClick={e => e.stopPropagation()}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: 10, marginBottom: 14 }}>
              <div style={{ fontFamily: "var(--font-heading)", fontWeight: 700, fontSize: "1rem" }}>{t.attendance} · {dialog.name}</div>
              <div style={{ color: "var(--text-muted)", fontSize: "0.85rem" }}>{dayLabel(dialog.date, true)}</div>
            </div>

            {/* Plan */}
            <div style={{ fontWeight: 600, fontSize: "0.8rem", color: "var(--text-muted)", textTransform: "uppercase", letterSpacing: 0.4, marginBottom: 6 }}>{t.plan}</div>
            {cell.planned.length === 0 && <div className="text-muted" style={{ fontSize: "0.85rem", marginBottom: 12 }}>{t.noPlan}</div>}
            {cell.planned.map(s => {
              const sp = plannedSpan(s);
              const over = sp.end <= now;
              const alreadySick = cell.sick.some(x => x.shiftId === s.id);
              return (
                <div key={s.id} style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", padding: "8px 10px", background: "var(--bg-surface)", borderRadius: 8, marginBottom: 8, fontSize: "0.85rem" }}>
                  <span style={{ fontFamily: "monospace", fontWeight: 600 }}>{s.source === "template" ? "↻ " : ""}{s.startTime}–{s.endTime}</span>
                  <span className="text-muted">{fmtH(hoursOf(sp.start, sp.end))} {t.hours}</span>
                  {s.notes && <span className="text-muted" style={{ fontStyle: "italic" }}>{s.notes}</span>}
                  <span style={{ marginLeft: "auto", display: "flex", gap: 6, flexWrap: "wrap" }}>
                    {!alreadySick && <button className="btn btn--secondary btn--sm" disabled={busy} title={t.markSickTitle} onClick={() => recordSick(dialog.uid, { shiftId: s.id })}>{t.markSick}</button>}
                    {over && cell.actual.length === 0 && !alreadySick && (
                      <button className="btn btn--ghost btn--sm" disabled={busy} title={t.confirmPlannedTitle}
                        onClick={() => correction(dialog.uid, { date: s.date, inTime: s.startTime, outTime: s.endTime, reason: t.plannedReason, replaces: [] })}>{t.confirmPlanned}</button>
                    )}
                    {s.source === "single" && <button className="btn btn--ghost btn--sm" disabled={busy} onClick={() => { closeDialog(); p.onEditPlanned(s.id); }}>{t.editPlan}</button>}
                  </span>
                </div>
              );
            })}

            {/* Actual */}
            <div style={{ fontWeight: 600, fontSize: "0.8rem", color: "var(--text-muted)", textTransform: "uppercase", letterSpacing: 0.4, margin: "14px 0 6px" }}>{t.actual}</div>
            {cell.actual.length === 0 && <div className="text-muted" style={{ fontSize: "0.85rem", marginBottom: 8 }}>{t.noActual}</div>}
            {cell.actual.map((a, i) => {
              const editing = rowEdit?.kind === "work" && rowEdit.punchIds?.join() === a.punchIds.join();
              return (
                <div key={i} style={{ padding: "8px 10px", background: "var(--bg-surface)", borderRadius: 8, marginBottom: 8, fontSize: "0.85rem" }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                    <span style={{ fontFamily: "monospace", fontWeight: 700 }}>{hhmm(a.start)}–{a.open ? "…" : hhmm(a.end)}</span>
                    <span className="text-muted">{fmtH(hoursOf(Date.parse(a.start), Date.parse(a.end)))} {t.hours}{a.open ? ` · ${t.inProgress}` : ""}</span>
                    <span style={{ marginLeft: "auto", display: "flex", gap: 6 }}>
                      {!editing && <button className="btn btn--ghost btn--sm" disabled={busy} onClick={() => { setMsg(null); setRowEdit({ kind: "work", punchIds: a.punchIds, inTime: hhmm(a.start), outTime: a.open ? "" : hhmm(a.end), reason: "" }); }}>{t.edit}</button>}
                      {!a.open && <button className="btn btn--ghost btn--sm" disabled={busy} title={t.breakHint} onClick={() => { setMsg(null); setRowEdit({ kind: "break", punchIds: a.punchIds, inTime: "", outTime: "", reason: "" }); }}>{t.breakBtn}</button>}
                      <button className="btn btn--ghost btn--sm" disabled={busy} onClick={() => { if (window.confirm(t.removeConfirm)) correction(dialog.uid, { date: dialog.date, replaces: a.punchIds, reason: t.removedReason }); }}>{t.remove}</button>
                    </span>
                  </div>
                </div>
              );
            })}

            {/* Sick */}
            {cell.sick.length > 0 && <div style={{ fontWeight: 600, fontSize: "0.8rem", color: "var(--text-muted)", textTransform: "uppercase", letterSpacing: 0.4, margin: "14px 0 6px" }}>{t.sick}</div>}
            {cell.sick.map(s => (
              <div key={s.id} style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", padding: "8px 10px", background: "rgba(240,165,0,0.1)", borderRadius: 8, marginBottom: 8, fontSize: "0.85rem" }}>
                <span style={{ fontFamily: "monospace", fontWeight: 600, color: SICK }}>{s.startTime}–{s.endTime}</span>
                <span className="text-muted">{fmtH(hoursOf(Date.parse(s.start), Date.parse(s.end)))} {t.hours}</span>
                {s.shiftId && <span className="badge" style={{ color: "var(--accent)" }}>{t.plan}</span>}
                {s.beyondEntitlement && <span className="badge" style={{ color: "var(--danger)" }}>{t.beyond}</span>}
                <button className="btn btn--ghost btn--sm" disabled={busy} style={{ marginLeft: "auto" }} onClick={() => voidSick(s.id)}>{t.remove}</button>
              </div>
            ))}

            {/* Editor: a worked shift (edit/add) or sick leave typed by hand */}
            {rowEdit && (
              <div style={{ marginTop: 10, padding: "10px 12px", border: "1px solid var(--border)", borderRadius: 8 }}>
                <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(120px, 1fr))", gap: 8 }}>
                  <label className="form-group" style={{ margin: 0 }}><span className="form-label">{rowEdit.kind === "break" ? t.breakFrom : t.inT}</span><input type="time" className="form-input" value={rowEdit.inTime} onChange={e => setRowEdit(r => r && { ...r, inTime: e.target.value })} /></label>
                  <label className="form-group" style={{ margin: 0 }}><span className="form-label">{rowEdit.kind === "break" ? t.breakTo : t.outT}</span><input type="time" className="form-input" value={rowEdit.outTime} onChange={e => setRowEdit(r => r && { ...r, outTime: e.target.value })} /></label>
                  <label className="form-group" style={{ margin: 0 }}><span className="form-label">{rowEdit.kind === "sick" ? t.note : t.reason}</span><input className="form-input" value={rowEdit.reason} onChange={e => setRowEdit(r => r && { ...r, reason: e.target.value })} /></label>
                </div>
                {rowEdit.kind === "break" && <div className="text-muted" style={{ fontSize: "0.75rem", marginTop: 6 }}>{t.breakHint}</div>}
                <div style={{ display: "flex", gap: 8, marginTop: 8, alignItems: "center" }}>
                  {rowEdit.kind === "sick" && <span className="badge" style={{ color: SICK }}>{t.sick}</span>}
                  {rowEdit.kind === "break" && <span className="badge">{t.breakBtn}</span>}
                  <button className="btn btn--primary btn--sm" disabled={busy} onClick={submitRow}>{busy ? "…" : t.save}</button>
                  <button className="btn btn--ghost btn--sm" disabled={busy} onClick={() => setRowEdit(null)}>{t.cancel}</button>
                </div>
              </div>
            )}
            {!rowEdit && (
              <div style={{ display: "flex", gap: 8, marginTop: 10, flexWrap: "wrap" }}>
                <button className="btn btn--ghost btn--sm" disabled={busy} onClick={() => { setMsg(null); setRowEdit({ kind: "work", punchIds: null, inTime: cell.planned[0]?.startTime ?? "", outTime: cell.planned[0]?.endTime ?? "", reason: "" }); }}>{t.add}</button>
                <button className="btn btn--ghost btn--sm" disabled={busy} onClick={() => { setMsg(null); setRowEdit({ kind: "sick", punchIds: null, inTime: "", outTime: "", reason: "" }); }}>{t.addSick}</button>
              </div>
            )}

            {msg && <div role={msg.ok ? "status" : "alert"} style={{ marginTop: 10, fontSize: "0.85rem", color: msg.ok ? "var(--accent)" : "var(--danger)" }}>{msg.text}</div>}
            <div style={{ display: "flex", justifyContent: "flex-end", marginTop: 14 }}>
              <button className="btn btn--ghost btn--sm" onClick={closeDialog}>{t.close}</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
