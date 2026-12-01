"use client";
import { useCallback, useEffect, useState } from "react";
import type { User } from "firebase/auth";
import { formatKr } from "@/lib/payroll/money";
import type { MyPayView } from "./types";

// "Launin mín" on the clock tab: the person's own gross pay for the period so
// far (before tax), the payslip rows behind it, holiday pay apart, and what the
// planned shifts still ahead would add. Data: GET /api/[slug]/pay/me.

const kr = (c: number | null) => (c === null ? "—" : `${formatKr(c)} kr`);
const dm = (d: string) => `${Number(d.slice(8, 10))}.${Number(d.slice(5, 7))}.`;

export function MyPay({ user, slug, lang, refreshKey }: { user: User; slug: string; lang: "is" | "en"; refreshKey: string }) {
  const is = lang !== "en";
  const [pay, setPay] = useState<MyPayView | null>(null);
  const [error, setError] = useState(false);
  const [open, setOpen] = useState(false);

  const load = useCallback(async () => {
    try {
      const res = await fetch(`/api/${slug}/pay/me`, { headers: { Authorization: `Bearer ${await user.getIdToken()}` } });
      if (!res.ok) { setError(true); return; }
      setPay(await res.json());
      setError(false);
    } catch {
      setError(true);
    }
  }, [slug, user]);

  // refreshKey changes after a punch, so the figure follows the clock.
  useEffect(() => { load(); }, [load, refreshKey]);

  if (error) return null;
  const blocked = pay?.status === "blocked" || pay?.grossCents === null;
  const projectedTotal = pay && pay.grossCents !== null && pay.projected.grossCents !== null && pay.projected.shifts > 0 ? pay.grossCents + pay.projected.grossCents : null;
  const warnings = pay?.issues.filter((i) => i.severity === "blocker" || i.severity === "warning") ?? [];

  return (
    <div className="card" style={{ width: "100%", maxWidth: 440, padding: "16px 20px" }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: 12 }}>
        <div style={{ fontSize: "0.72rem", color: "var(--text-muted)", textTransform: "uppercase", letterSpacing: "0.06em" }}>
          💰 {is ? "Launin mín" : "My pay"}
          {pay && <span style={{ textTransform: "none", letterSpacing: 0, marginLeft: 8 }}>{dm(pay.period.startDate)}–{dm(pay.period.endDateInclusive)}</span>}
        </div>
        {pay?.fromSnapshot && <span style={{ fontSize: "0.72rem", color: "var(--accent)" }}>{is ? "Læst uppgjör" : "Locked"}</span>}
      </div>

      {!pay ? (
        <div className="text-muted" style={{ fontSize: "0.85rem", marginTop: 8 }}>{is ? "Reikna…" : "Calculating…"}</div>
      ) : (
        <>
          <div style={{ display: "flex", alignItems: "baseline", gap: 10, marginTop: 6, flexWrap: "wrap" }}>
            <div style={{ fontSize: "1.9rem", fontWeight: 700, color: blocked ? "var(--text-muted)" : "var(--accent)" }}>{blocked ? "—" : kr(pay.grossCents)}</div>
            <div className="text-muted" style={{ fontSize: "0.8rem" }}>
              {is ? "fyrir skatt, til þessa" : "before tax, so far"}{pay.status === "estimate" && !blocked ? (is ? " · áætlun" : " · estimate") : ""}
            </div>
          </div>
          {blocked && (
            <p style={{ fontSize: "0.85rem", color: "#f0a500", margin: "4px 0 0" }}>
              {is ? "Ekki hægt að reikna launin enn." : "Pay cannot be calculated yet."} {warnings[0] ? (is ? warnings[0].textIs : warnings[0].textEn) : ""}
            </p>
          )}
          {!blocked && projectedTotal !== null && (
            <div className="text-secondary" style={{ fontSize: "0.85rem", marginTop: 6 }}>
              {is
                ? `Með ${pay.projected.shifts === 1 ? "vaktinni" : `${pay.projected.shifts} vöktunum`} sem eftir eru í planinu: um ${kr(projectedTotal)}`
                : `With the ${pay.projected.shifts === 1 ? "shift" : `${pay.projected.shifts} shifts`} still planned: about ${kr(projectedTotal)}`}
            </div>
          )}

          <button type="button" className="btn btn--ghost btn--sm" style={{ marginTop: 10, padding: "4px 10px" }} onClick={() => setOpen((o) => !o)} aria-expanded={open}>
            {open ? (is ? "Fela sundurliðun" : "Hide breakdown") : (is ? "Sundurliðun" : "Breakdown")}
          </button>

          {open && (
            <div style={{ marginTop: 10 }}>
              {pay.rows.length === 0 ? (
                <div className="text-muted" style={{ fontSize: "0.85rem" }}>{is ? "Engar vaktir á tímabilinu enn." : "No shifts in this period yet."}</div>
              ) : (
                <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "0.88rem" }}>
                  <tbody>
                    {pay.rows.map((r) => (
                      <tr key={r.key} style={{ borderTop: "1px solid var(--border)" }}>
                        <td style={{ padding: "6px 0" }}>{is ? r.labelIs : r.labelEn}</td>
                        <td style={{ padding: "6px 8px", textAlign: "right", color: "var(--text-secondary)", fontFamily: "monospace" }}>{r.hours > 0 ? `${r.hours.toFixed(2)} ${is ? "klst" : "h"}` : ""}</td>
                        <td style={{ padding: "6px 0", textAlign: "right", fontFamily: "monospace" }}>{kr(r.amountCents)}</td>
                      </tr>
                    ))}
                    <tr style={{ borderTop: "2px solid var(--border)", fontWeight: 700 }}>
                      <td style={{ padding: "6px 0" }}>{is ? "Samtals fyrir skatt" : "Total before tax"}</td>
                      <td style={{ padding: "6px 8px", textAlign: "right", color: "var(--text-secondary)", fontFamily: "monospace", fontWeight: 400 }}>{(pay.hours + pay.absenceHours).toFixed(2)} {is ? "klst" : "h"}</td>
                      <td style={{ padding: "6px 0", textAlign: "right", fontFamily: "monospace" }}>{kr(pay.grossCents)}</td>
                    </tr>
                    {pay.orlofCents !== null && pay.orlofBp !== null && (
                      <tr style={{ color: "var(--text-secondary)" }}>
                        <td style={{ padding: "6px 0" }}>{is ? `Orlof ${(pay.orlofBp / 100).toFixed(2).replace(".", ",")}%` : `Holiday pay ${(pay.orlofBp / 100).toFixed(2)}%`}<span className="text-muted" style={{ fontSize: "0.78rem" }}> · {is ? "greitt sér" : "paid separately"}</span></td>
                        <td />
                        <td style={{ padding: "6px 0", textAlign: "right", fontFamily: "monospace" }}>{kr(pay.orlofCents)}</td>
                      </tr>
                    )}
                  </tbody>
                </table>
              )}
              {warnings.length > 0 && (
                <ul style={{ margin: "10px 0 0", paddingLeft: 18, fontSize: "0.8rem", color: "var(--text-secondary)" }}>
                  {warnings.slice(0, 4).map((w, i) => <li key={i}>{is ? w.textIs : w.textEn}</li>)}
                </ul>
              )}
              <div style={{ marginTop: 10, display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
                <span className="text-muted" style={{ fontSize: "0.75rem" }}>
                  {is ? "Reiknað úr stimplunum, veikindum og kjörunum þínum. Skattur og lífeyrir dragast frá á launaseðli." : "From your punches, sick leave and terms. Tax and pension are deducted on the payslip."}
                </span>
                <a href={`/${slug}/timesheets`} style={{ fontSize: "0.8rem" }}>{is ? "Tímaskýrslan mín →" : "My timesheet →"}</a>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}
