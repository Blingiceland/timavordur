"use client";
import { useState } from "react";
import type { User } from "firebase/auth";
import type { PortalShift } from "./types";

// "Lausar vaktir" on the clock tab: open shifts in the coming weeks that the
// person may take with one tap. First come, first served; the server refuses
// overlaps and too-short rest, and the managers are told who took it.

const ERRORS: Record<string, [string, string]> = {
  shift_taken: ["Einhver annar var á undan.", "Somebody else got there first."],
  shift_started: ["Vaktin er þegar byrjuð.", "The shift has already started."],
  overlaps_own_shift: ["Þú ert þegar á vakt á þessum tíma.", "You already have a shift at that time."],
  short_rest: ["Of stutt hvíld að eða frá annarri vakt þinni (undir 11 klst).", "Too little rest to or from another shift of yours (under 11 h)."],
  shift_not_open: ["Vaktin er ekki laus lengur.", "The shift is no longer open."],
  shift_not_found: ["Vaktin finnst ekki lengur.", "The shift no longer exists."],
};

export function OpenShifts({ user, slug, lang, shifts, onClaimed }: { user: User; slug: string; lang: "is" | "en"; shifts: PortalShift[]; onClaimed: () => void }) {
  const is = lang !== "en";
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  if (shifts.length === 0) return null;

  const claim = async (sh: PortalShift) => {
    const label = `${new Date(sh.date + "T00:00:00Z").toLocaleDateString(is ? "is-IS" : "en-GB", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" })} ${sh.startTime}–${sh.endTime}`;
    if (!confirm(is ? `Taka vaktina ${label}?` : `Take the shift ${label}?`)) return;
    setBusy(sh.id); setMsg(null);
    try {
      const res = await fetch(`/api/${slug}/schedule/claim`, {
        method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${await user.getIdToken()}` }, body: JSON.stringify({ shiftId: sh.id }),
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) {
        const t = ERRORS[d.error as string];
        setMsg({ ok: false, text: t ? (is ? t[0] : t[1]) : `${is ? "Tókst ekki" : "Failed"} (${d.error || res.status})` });
      } else {
        setMsg({ ok: true, text: is ? `Vaktin er þín: ${label}.` : `The shift is yours: ${label}.` });
      }
      onClaimed();
    } catch {
      setMsg({ ok: false, text: is ? "Netvilla — reyndu aftur." : "Network error — try again." });
    } finally { setBusy(null); }
  };

  return (
    <div className="card" style={{ width: "100%", maxWidth: 440, padding: "16px 20px", border: "1px dashed var(--brand)" }}>
      <div style={{ fontSize: "0.72rem", color: "var(--brand-light)", textTransform: "uppercase", letterSpacing: "0.06em", marginBottom: 12 }}>
        ✨ {is ? "Lausar vaktir" : "Open shifts"}
      </div>
      <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
        {shifts.map((sh) => {
          const nextDay = sh.endTime <= sh.startTime;
          const label = new Date(sh.date + "T00:00:00Z").toLocaleDateString(is ? "is-IS" : "en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });
          return (
            <div key={sh.id} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, padding: "9px 14px", background: "var(--bg-surface)", borderRadius: "var(--radius-md)" }}>
              <div>
                <div style={{ fontSize: "0.9rem", fontWeight: 500, textTransform: "capitalize" }}>{label}</div>
                <div style={{ fontSize: "0.85rem", color: "var(--text-secondary)", fontFamily: "monospace" }}>{sh.startTime}–{sh.endTime}{nextDay ? " (+1)" : ""}{sh.notes ? ` · ${sh.notes}` : ""}</div>
              </div>
              <button className="btn btn--primary btn--sm" onClick={() => claim(sh)} disabled={busy !== null}>{busy === sh.id ? "…" : (is ? "Grípa" : "Take it")}</button>
            </div>
          );
        })}
      </div>
      {msg && <p role={msg.ok ? "status" : "alert"} style={{ marginTop: 10, marginBottom: 0, fontSize: "0.85rem", color: msg.ok ? "var(--accent)" : "var(--danger)" }}>{msg.text}</p>}
    </div>
  );
}
