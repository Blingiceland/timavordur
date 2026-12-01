"use client";
import { useCallback, useEffect, useState } from "react";
import type { User } from "firebase/auth";
import { formatKr } from "@/lib/payroll/money";
import { labourShareBp } from "@/lib/payroll/plan-cost";

// The week's labour cost for admin/owner on the schedule page: what the plan
// costs, what the clock says it has cost so far, per day and per person, and
// the labour share of an expected turnover the owner types in (kept on this
// device only). Data: GET /api/[slug]/plan-cost.

interface Bucket { items: number; hours: number; grossCents: number | null; costCents: number | null; unpriced: number }
interface Summary { total: Bucket; byDay: (Bucket & { date: string })[]; byPerson: (Bucket & { uid: string; name: string })[] }
interface View { from: string; to: string; planned: Summary; actual: Summary; unpricedPeople: string[]; openShifts?: number }

const kr = (c: number | null) => (c === null ? "—" : `${formatKr(c)} kr`);
const krShort = (c: number | null) => (c === null ? "—" : `${Math.round(c / 100_000)} þ.`);
const h = (n: number) => (n === 0 ? "" : n.toFixed(1).replace(".", ","));
const pct = (bp: number | null) => (bp === null ? "—" : `${(bp / 100).toFixed(1).replace(".", ",")}%`);

export default function PlanCost({ slug, user, lang, from, to, refreshKey }: { slug: string; user: User; lang: "is" | "en"; from: string; to: string; refreshKey: string }) {
  const is = lang !== "en";
  const [view, setView] = useState<View | null>(null);
  const [error, setError] = useState(false);
  const [open, setOpen] = useState(false);
  const salesKey = `tv_sales_${slug}_${from}`;
  const [sales, setSales] = useState("");

  useEffect(() => {
    try { setSales(localStorage.getItem(salesKey) ?? ""); } catch { setSales(""); }
  }, [salesKey]);

  const load = useCallback(async () => {
    try {
      const res = await fetch(`/api/${slug}/plan-cost?from=${from}&to=${to}`, { headers: { Authorization: `Bearer ${await user.getIdToken()}` } });
      if (!res.ok) { setError(true); return; }
      setView(await res.json());
      setError(false);
    } catch { setError(true); }
  }, [slug, user, from, to]);
  useEffect(() => { load(); }, [load, refreshKey]);

  if (error) return null;
  const salesCents = sales.trim() ? Math.round(Number(sales.replace(/[^\d]/g, "")) * 100) : null;
  const onSales = (v: string) => { setSales(v); try { if (v.trim()) localStorage.setItem(salesKey, v); else localStorage.removeItem(salesKey); } catch { /* per-device convenience only */ } };
  const days = view?.planned.byDay.map((d) => d.date) ?? [];
  const dayLabel = (d: string) => new Date(`${d}T00:00:00Z`).toLocaleDateString(is ? "is-IS" : "en-GB", { weekday: "short", timeZone: "UTC" });
  const today = new Date().toISOString().slice(0, 10);

  return (
    <div className="container" style={{ marginTop: 14 }}>
      <div className="card" style={{ padding: "12px 16px" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 14, flexWrap: "wrap" }}>
          <span style={{ fontSize: "0.72rem", color: "var(--text-muted)", textTransform: "uppercase", letterSpacing: "0.06em" }}>💸 {is ? "Launakostnaður vikunnar" : "Labour cost this week"}</span>
          {!view ? (
            <span className="text-muted" style={{ fontSize: "0.85rem" }}>{is ? "Reikna…" : "Calculating…"}</span>
          ) : (
            <>
              <span style={{ fontSize: "0.95rem" }}>
                <span className="text-muted">{is ? "Plan" : "Plan"}: </span>
                <strong style={{ color: "var(--warning)" }}>{kr(view.planned.total.costCents)}</strong>
                <span className="text-muted" style={{ fontSize: "0.8rem" }}> · {view.planned.total.hours.toFixed(1).replace(".", ",")} {is ? "klst" : "h"}{view.planned.total.grossCents !== null ? ` · ${is ? "brúttó" : "gross"} ${kr(view.planned.total.grossCents)}` : ""}</span>
              </span>
              <span style={{ fontSize: "0.95rem" }}>
                <span className="text-muted">{is ? "Raun til þessa" : "Actual so far"}: </span>
                <strong style={{ color: "var(--accent)" }}>{kr(view.actual.total.costCents)}</strong>
                <span className="text-muted" style={{ fontSize: "0.8rem" }}> · {view.actual.total.hours.toFixed(1).replace(".", ",")} {is ? "klst" : "h"}</span>
              </span>
              {salesCents !== null && (
                <span style={{ fontSize: "0.85rem" }}>
                  <span className="text-muted">{is ? "Launahlutfall" : "Labour share"}: </span>
                  <strong>{pct(labourShareBp(view.planned.total.costCents, salesCents))}</strong>
                  <span className="text-muted"> {is ? "plan" : "plan"} · </span>
                  <strong>{pct(labourShareBp(view.actual.total.costCents, salesCents))}</strong>
                  <span className="text-muted"> {is ? "raun" : "actual"}</span>
                </span>
              )}
              {(view.openShifts ?? 0) > 0 && (
                <span className="text-muted" style={{ fontSize: "0.8rem" }}>
                  ✨ {is ? `${view.openShifts} ${view.openShifts === 1 ? "laus vakt" : "lausar vaktir"} ekki verðlagðar` : `${view.openShifts} open ${view.openShifts === 1 ? "shift" : "shifts"} not priced`}
                </span>
              )}
              {view.unpricedPeople.length > 0 && (
                <span style={{ fontSize: "0.8rem", color: "#f0a500" }} title={view.unpricedPeople.join(", ")}>
                  ⚠ {is ? `Kjör vantar hjá ${view.unpricedPeople.length}` : `Terms missing for ${view.unpricedPeople.length}`}: {view.unpricedPeople.slice(0, 3).join(", ")}{view.unpricedPeople.length > 3 ? "…" : ""}
                </span>
              )}
              <button type="button" className="btn btn--ghost btn--sm" style={{ marginLeft: "auto", padding: "3px 10px" }} onClick={() => setOpen((o) => !o)} aria-expanded={open}>
                {open ? (is ? "Fela" : "Hide") : (is ? "Sundurliðun" : "Breakdown")}
              </button>
            </>
          )}
        </div>

        {open && view && (
          <div style={{ marginTop: 12 }}>
            <div style={{ overflowX: "auto" }}>
              <table style={{ borderCollapse: "collapse", fontSize: "0.82rem", minWidth: 560, width: "100%" }}>
                <thead>
                  <tr style={{ color: "var(--text-muted)", fontSize: "0.72rem", textTransform: "uppercase", letterSpacing: "0.05em" }}>
                    <th style={{ textAlign: "left", padding: "4px 8px 6px 0", fontWeight: 600 }} />
                    {days.map((d) => <th key={d} style={{ textAlign: "right", padding: "4px 6px 6px", fontWeight: 600, color: d === today ? "var(--brand-light)" : undefined }}>{dayLabel(d)}</th>)}
                    <th style={{ textAlign: "right", padding: "4px 0 6px 10px", fontWeight: 700 }}>{is ? "Vika" : "Week"}</th>
                  </tr>
                </thead>
                <tbody>
                  {([
                    [is ? "Plan klst" : "Plan h", view.planned.byDay.map((d) => h(d.hours)), h(view.planned.total.hours), "var(--text-secondary)"],
                    [is ? "Plan kostnaður" : "Plan cost", view.planned.byDay.map((d) => (d.items ? krShort(d.costCents) : "")), kr(view.planned.total.costCents), "var(--warning)"],
                    [is ? "Raun klst" : "Actual h", view.actual.byDay.map((d) => h(d.hours)), h(view.actual.total.hours), "var(--text-secondary)"],
                    [is ? "Raun kostnaður" : "Actual cost", view.actual.byDay.map((d) => (d.items ? krShort(d.costCents) : "")), kr(view.actual.total.costCents), "var(--accent)"],
                  ] as [string, string[], string, string][]).map(([label, cells, total, color]) => (
                    <tr key={label} style={{ borderTop: "1px solid var(--border)" }}>
                      <td style={{ padding: "6px 8px 6px 0", whiteSpace: "nowrap" }}>{label}</td>
                      {cells.map((c, i) => <td key={i} style={{ padding: "6px", textAlign: "right", fontFamily: "monospace", color }}>{c}</td>)}
                      <td style={{ padding: "6px 0 6px 10px", textAlign: "right", fontFamily: "monospace", fontWeight: 700, color }}>{total}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div style={{ display: "flex", gap: 24, flexWrap: "wrap", marginTop: 14, alignItems: "flex-start" }}>
              <table style={{ borderCollapse: "collapse", fontSize: "0.82rem", flex: "1 1 320px" }}>
                <thead>
                  <tr style={{ color: "var(--text-muted)", fontSize: "0.72rem", textTransform: "uppercase", letterSpacing: "0.05em" }}>
                    <th style={{ textAlign: "left", padding: "4px 8px 6px 0", fontWeight: 600 }}>{is ? "Starfsmaður" : "Person"}</th>
                    <th style={{ textAlign: "right", padding: "4px 6px 6px", fontWeight: 600 }}>{is ? "Plan klst" : "Plan h"}</th>
                    <th style={{ textAlign: "right", padding: "4px 6px 6px", fontWeight: 600 }}>{is ? "Plan kr" : "Plan kr"}</th>
                    <th style={{ textAlign: "right", padding: "4px 6px 6px", fontWeight: 600 }}>{is ? "Raun klst" : "Actual h"}</th>
                    <th style={{ textAlign: "right", padding: "4px 0 6px 6px", fontWeight: 600 }}>{is ? "Raun kr" : "Actual kr"}</th>
                  </tr>
                </thead>
                <tbody>
                  {[...new Map([...view.planned.byPerson, ...view.actual.byPerson].map((p) => [p.uid, p.name])).entries()]
                    .sort((a, b) => a[1].localeCompare(b[1], "is"))
                    .map(([uid, name]) => {
                      const p = view.planned.byPerson.find((x) => x.uid === uid);
                      const a = view.actual.byPerson.find((x) => x.uid === uid);
                      return (
                        <tr key={uid} style={{ borderTop: "1px solid var(--border)" }}>
                          <td style={{ padding: "5px 8px 5px 0" }}>{name}</td>
                          <td style={{ padding: "5px 6px", textAlign: "right", fontFamily: "monospace", color: "var(--text-secondary)" }}>{p ? h(p.hours) : ""}</td>
                          <td style={{ padding: "5px 6px", textAlign: "right", fontFamily: "monospace", color: "var(--warning)" }}>{p ? kr(p.costCents) : ""}</td>
                          <td style={{ padding: "5px 6px", textAlign: "right", fontFamily: "monospace", color: "var(--text-secondary)" }}>{a ? h(a.hours) : ""}</td>
                          <td style={{ padding: "5px 0 5px 6px", textAlign: "right", fontFamily: "monospace", color: "var(--accent)" }}>{a ? kr(a.costCents) : ""}</td>
                        </tr>
                      );
                    })}
                </tbody>
              </table>

              <div style={{ flex: "0 1 260px" }}>
                <label className="form-group" style={{ margin: 0 }}>
                  <span className="form-label">{is ? "Áætluð velta vikunnar (kr)" : "Expected turnover this week (kr)"}</span>
                  <input className="form-input" inputMode="numeric" value={sales} onChange={(e) => onSales(e.target.value)} placeholder="4.800.000" />
                </label>
                <p className="text-muted" style={{ fontSize: "0.75rem", marginTop: 6 }}>
                  {is
                    ? "Geymt aðeins í þessu tæki. Kostnaður = brúttólaun + orlof + mótframlag í lífeyrissjóð + sjóðsgjöld + tryggingagjald. Vakt yfir miðnætti telst með deginum sem hún byrjar."
                    : "Kept on this device only. Cost = gross + holiday pay + employer pension + union funds + social security tax. An overnight shift counts on the day it starts."}
                </p>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
