// Landing-page product showcase. Pure presentational mockups (no data/auth) built
// with the same design tokens as the real app, so they read like real screenshots.

import type { CSSProperties, ReactNode } from "react";

const PERSON = [
  { name: "Anna", bg: "#ede9fe", border: "#8b5cf6", text: "#5b21b6" },
  { name: "Jón", bg: "#d1fae5", border: "#10b981", text: "#065f46" },
  { name: "Klara", bg: "#fef3c7", border: "#f59e0b", text: "#92400e" },
  { name: "Mihai", bg: "#dbeafe", border: "#3b82f6", text: "#1e40af" },
];

function WindowFrame({ url, children }: { url: string; children: ReactNode }) {
  return (
    <div style={{ background: "var(--bg-card)", border: "1px solid var(--border)", borderRadius: "var(--radius-xl)", overflow: "hidden", boxShadow: "0 20px 60px rgba(0,0,0,0.45), 0 0 70px rgba(108,99,255,0.07)", width: "100%" }}>
      <div style={{ background: "var(--bg-surface)", borderBottom: "1px solid var(--border)", padding: "10px 16px", display: "flex", gap: 7, alignItems: "center" }}>
        <span style={{ width: 11, height: 11, borderRadius: "50%", background: "#ff5f57" }} />
        <span style={{ width: 11, height: 11, borderRadius: "50%", background: "#ffbd2e" }} />
        <span style={{ width: 11, height: 11, borderRadius: "50%", background: "#28c840" }} />
        <span style={{ marginLeft: 10, color: "var(--text-muted)", fontSize: "0.78rem" }}>{url}</span>
      </div>
      <div style={{ padding: 18 }}>{children}</div>
    </div>
  );
}

/** A phone, for the things staff see in their pocket. */
function PhoneFrame({ children, time = "18:50" }: { children: ReactNode; time?: string }) {
  return (
    <div style={{ margin: "0 auto", width: "100%", maxWidth: 300, background: "#0b0c12", border: "1px solid var(--border)", borderRadius: 36, padding: 12, boxShadow: "0 20px 60px rgba(0,0,0,0.5), 0 0 70px rgba(108,99,255,0.08)" }}>
      <div style={{ background: "var(--bg-base)", borderRadius: 26, overflow: "hidden", minHeight: 440, display: "flex", flexDirection: "column" }}>
        <div style={{ display: "flex", justifyContent: "space-between", padding: "10px 18px 0", fontSize: "0.7rem", color: "var(--text-secondary)", fontWeight: 600 }}>
          <span>{time}</span><span>●●● ᯤ ▮</span>
        </div>
        <div style={{ padding: 14, flex: 1 }}>{children}</div>
      </div>
    </div>
  );
}

const pill: CSSProperties = { padding: "1px 7px", borderRadius: 999, fontSize: "0.66rem", fontWeight: 600, whiteSpace: "nowrap" };
const label: CSSProperties = { fontSize: "0.66rem", color: "var(--text-muted)", textTransform: "uppercase", letterSpacing: "0.06em" };

// ── Clock + my pay (the staff phone) ─────────────────────────────────────────
function ClockMock() {
  return (
    <PhoneFrame time="17:58">
      <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 14 }}>
        <div style={{ textAlign: "center" }}>
          <div style={{ fontWeight: 600, fontSize: "0.85rem" }}>Anna · Barþjónn</div>
          <div style={{ fontSize: "0.66rem", color: "var(--text-muted)" }}>Föstudagur · 17:58</div>
        </div>
        <button className="punch-btn" style={{ pointerEvents: "none", width: 118, height: 118 }}>
          <span style={{ fontSize: "1.4rem" }}>▶</span>
          <span style={{ fontSize: "0.82rem" }}>KLUKKA INN</span>
        </button>
        <div style={{ display: "flex", gap: 22 }}>
          {[["86,5h", "Tímabil", "var(--accent)"], ["0h", "Í dag", "var(--text-primary)"], ["14", "Vaktir", "var(--brand-light)"]].map(([v, l, c]) => (
            <div key={l} style={{ textAlign: "center" }}>
              <div style={{ fontSize: "1rem", color: c, fontWeight: 700 }}>{v}</div>
              <div style={{ fontSize: "0.62rem", color: "var(--text-muted)" }}>{l}</div>
            </div>
          ))}
        </div>
        <div style={{ width: "100%", background: "var(--bg-card)", border: "1px solid var(--border)", borderRadius: 12, padding: "10px 12px" }}>
          <div style={label}>🗓 Mínar vaktir</div>
          {[["fös. 5. des.", "19:00–03:00", "8,0 klst · ≈ 41.300 kr"], ["lau. 6. des.", "20:00–04:00", "8,0 klst · ≈ 46.100 kr"]].map(([d, t, e]) => (
            <div key={d} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "7px 0", borderTop: "1px solid var(--border)", fontSize: "0.74rem" }}>
              <span style={{ fontWeight: 500 }}>{d}</span>
              <span style={{ textAlign: "right", fontFamily: "monospace", color: "var(--text-secondary)" }}>{t}<span style={{ display: "block", color: "var(--accent)", fontSize: "0.66rem" }}>{e}</span></span>
            </div>
          ))}
        </div>
      </div>
    </PhoneFrame>
  );
}

// ── My pay, live ─────────────────────────────────────────────────────────────
function MyPayMock() {
  const rows = [["Dagvinna", "42,0", "128.900"], ["33% álag", "18,5", "75.400"], ["45% álag", "22,0", "103.600"], ["55% álag", "9,0", "46.300"], ["Veikindi", "8,0", "32.000"]];
  return (
    <PhoneFrame time="09:12">
      <div style={{ background: "var(--bg-card)", border: "1px solid var(--border)", borderRadius: 12, padding: "12px 14px" }}>
        <div style={label}>💰 Launin mín <span style={{ textTransform: "none", letterSpacing: 0 }}>25.11.–24.12.</span></div>
        <div style={{ display: "flex", alignItems: "baseline", gap: 8, marginTop: 6, flexWrap: "wrap" }}>
          <div style={{ fontSize: "1.6rem", fontWeight: 700, color: "var(--accent)" }}>386.200 kr</div>
          <div style={{ fontSize: "0.66rem", color: "var(--text-muted)" }}>fyrir skatt, til þessa</div>
        </div>
        <div style={{ fontSize: "0.72rem", color: "var(--text-secondary)", marginTop: 4 }}>Með 4 vöktunum sem eftir eru í planinu: um 512.000 kr</div>
        <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "0.72rem", marginTop: 10 }}>
          <tbody>
            {rows.map(([l, h, kr]) => (
              <tr key={l} style={{ borderTop: "1px solid var(--border)" }}>
                <td style={{ padding: "5px 0" }}>{l}</td>
                <td style={{ padding: "5px 6px", textAlign: "right", color: "var(--text-secondary)", fontFamily: "monospace" }}>{h} klst</td>
                <td style={{ padding: "5px 0", textAlign: "right", fontFamily: "monospace" }}>{kr} kr</td>
              </tr>
            ))}
            <tr style={{ borderTop: "2px solid var(--border)", fontWeight: 700 }}>
              <td style={{ padding: "5px 0" }}>Samtals</td>
              <td style={{ padding: "5px 6px", textAlign: "right", fontFamily: "monospace", fontWeight: 400, color: "var(--text-secondary)" }}>99,5 klst</td>
              <td style={{ padding: "5px 0", textAlign: "right", fontFamily: "monospace" }}>386.200 kr</td>
            </tr>
            <tr style={{ color: "var(--text-secondary)" }}>
              <td style={{ padding: "5px 0" }}>Orlof 10,17% <span style={{ color: "var(--text-muted)", fontSize: "0.64rem" }}>· greitt sér</span></td>
              <td />
              <td style={{ padding: "5px 0", textAlign: "right", fontFamily: "monospace" }}>39.300 kr</td>
            </tr>
          </tbody>
        </table>
        <div style={{ fontSize: "0.62rem", color: "var(--text-muted)", marginTop: 8 }}>Reiknað úr stimplunum, veikindum og kjörunum þínum.</div>
      </div>
    </PhoneFrame>
  );
}

// ── Reminders (push) ─────────────────────────────────────────────────────────
function RemindersMock() {
  const notes = [
    { t: "nú", title: "Dillon", body: "Vaktin þín byrjar kl. 19:00. Muna að stimpla inn." },
    { t: "19:16", title: "Dillon: Mihai ekki mætt", body: "Mihai hefur ekki stimplað inn — vaktin átti að byrja kl. 19:00.", who: "til vaktstjóra" },
    { t: "03:31", title: "Dillon", body: "Þú ert enn með opna vakt — hún átti að enda kl. 03:00. Gleymdist að stimpla út?" },
  ];
  return (
    <PhoneFrame time="18:50">
      <div style={{ display: "flex", flexDirection: "column", gap: 10, paddingTop: 30 }}>
        {notes.map((n) => (
          <div key={n.t} style={{ background: "rgba(255,255,255,0.08)", backdropFilter: "blur(8px)", border: "1px solid var(--border)", borderRadius: 16, padding: "10px 12px" }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 4 }}>
              <span style={{ display: "flex", alignItems: "center", gap: 6, fontSize: "0.68rem", fontWeight: 600 }}>
                <span style={{ width: 16, height: 16, borderRadius: 4, background: "#6c63ff", display: "inline-block" }} /> Tímavörður
                {n.who && <span style={{ ...pill, background: "var(--brand-glow)", color: "var(--brand-light)" }}>{n.who}</span>}
              </span>
              <span style={{ fontSize: "0.62rem", color: "var(--text-muted)" }}>{n.t}</span>
            </div>
            <div style={{ fontSize: "0.76rem", fontWeight: 600 }}>{n.title}</div>
            <div style={{ fontSize: "0.72rem", color: "var(--text-secondary)", lineHeight: 1.35 }}>{n.body}</div>
          </div>
        ))}
      </div>
    </PhoneFrame>
  );
}

// ── Schedule (week grid) ─────────────────────────────────────────────────────
function ScheduleMock() {
  const days = ["Mán", "Þri", "Mið", "Fim", "Fös", "Lau", "Sun"];
  const shifts: Record<number, { p: number; t: string }[]> = {
    0: [{ p: 0, t: "11–18" }],
    1: [{ p: 1, t: "17–23" }],
    2: [{ p: 0, t: "11–18" }, { p: 2, t: "18–02" }],
    3: [{ p: 3, t: "16–23" }],
    4: [{ p: 1, t: "18–02" }, { p: 2, t: "20–04" }],
    5: [{ p: 0, t: "12–20" }, { p: 3, t: "20–04" }],
    6: [{ p: 2, t: "14–22" }],
  };
  return (
    <WindowFrame url="timavordur.bling.is/dillon/schedule">
      <div style={{ display: "flex", gap: 6, marginBottom: 10 }}>
        <span style={{ ...pill, background: "var(--brand)", color: "#fff" }}>Dagar</span>
        <span style={{ ...pill, border: "1px solid var(--border)", color: "var(--text-secondary)" }}>Vikuyfirlit</span>
        <span style={{ ...pill, marginLeft: "auto", border: "1px solid var(--border)", color: "var(--text-secondary)" }}>+ Ný vakt</span>
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(7, 1fr)", gap: 4 }}>
        {days.map((d, i) => (
          <div key={d} style={{ textAlign: "center", fontSize: "0.66rem", fontWeight: 700, padding: "5px 0", borderRadius: 6, background: i >= 5 ? "var(--bg-surface)" : "transparent", color: i >= 5 ? "var(--text-secondary)" : "var(--text-primary)" }}>{d}</div>
        ))}
        {days.map((_, i) => (
          <div key={i} style={{ display: "flex", flexDirection: "column", gap: 4, minHeight: 70 }}>
            {(shifts[i] || []).map((s, j) => {
              const c = PERSON[s.p];
              return (
                <div key={j} style={{ background: c.bg, border: `1px solid ${c.border}`, borderRadius: 6, padding: "4px 5px" }}>
                  <div style={{ fontSize: "0.64rem", fontWeight: 700, color: c.text, lineHeight: 1.1 }}>{c.name}</div>
                  <div style={{ fontSize: "0.6rem", fontFamily: "monospace", color: "var(--text-secondary)" }}>{s.t}</div>
                </div>
              );
            })}
          </div>
        ))}
      </div>
      <div style={{ marginTop: 10, display: "flex", justifyContent: "space-between", gap: 10, flexWrap: "wrap", fontSize: "0.68rem", color: "var(--text-muted)" }}>
        <span>Fastar vaktir endurtaka sig sjálfkrafa</span>
        <span>💸 Launakostnaður vikunnar · Plan: <strong style={{ color: "var(--warning)" }}>1.184.000 kr</strong> · Raun til þessa: <strong style={{ color: "var(--accent)" }}>612.400 kr</strong></span>
      </div>
    </WindowFrame>
  );
}

// ── Week overview: plan vs. actual vs. sick ──────────────────────────────────
function WeekOverviewMock() {
  const days = ["Mán", "Þri", "Mið", "Fim", "Fös", "Lau", "Sun"];
  // left/width in % of a 30-hour day axis; kind: planned outline, worked solid, sick amber, missed red edge
  type Bar = { l: number; w: number; k: "plan" | "work" | "sick" | "missed" | "extra" };
  const rows: { p: number; cells: Bar[][] }[] = [
    { p: 0, cells: [[{ l: 37, w: 23, k: "plan" }, { l: 36, w: 25, k: "work" }], [], [{ l: 37, w: 23, k: "plan" }, { l: 37, w: 24, k: "work" }], [], [{ l: 63, w: 27, k: "plan" }, { l: 62, w: 29, k: "work" }], [{ l: 40, w: 27, k: "plan" }, { l: 40, w: 27, k: "sick" }], []] },
    { p: 2, cells: [[], [{ l: 57, w: 20, k: "plan" }, { l: 57, w: 21, k: "work" }], [{ l: 60, w: 27, k: "plan" }, { l: 60, w: 26, k: "work" }], [], [{ l: 67, w: 27, k: "plan" }, { l: 67, w: 28, k: "work" }], [], [{ l: 47, w: 27, k: "plan" }, { l: 47, w: 24, k: "work" }]] },
    { p: 3, cells: [[], [], [], [{ l: 53, w: 23, k: "plan" }, { l: 54, w: 23, k: "work" }], [], [{ l: 67, w: 27, k: "plan" }, { l: 67, w: 27, k: "missed" }], [{ l: 50, w: 20, k: "extra" }]] },
  ];
  const style = (b: Bar, c: (typeof PERSON)[number]): CSSProperties => {
    const base: CSSProperties = { position: "absolute", left: `${b.l}%`, width: `${b.w}%`, borderRadius: 3 };
    if (b.k === "plan") return { ...base, top: 2, height: 6, border: `1px dashed ${c.border}`, opacity: 0.8 };
    if (b.k === "work" || b.k === "extra") return { ...base, top: 10, height: 8, background: c.border, boxShadow: b.k === "extra" ? "0 0 0 1px var(--warning)" : undefined };
    if (b.k === "sick") return { ...base, top: 10, height: 8, background: "#f0a500" };
    return { ...base, top: 10, height: 8, border: "1px solid var(--danger)", background: "rgba(255,77,106,0.15)" };
  };
  return (
    <WindowFrame url="timavordur.bling.is/dillon/schedule">
      <div style={{ display: "flex", gap: 6, marginBottom: 10 }}>
        <span style={{ ...pill, border: "1px solid var(--border)", color: "var(--text-secondary)" }}>Dagar</span>
        <span style={{ ...pill, background: "var(--brand)", color: "#fff" }}>Vikuyfirlit</span>
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "64px repeat(7, 1fr) 54px", gap: 4, fontSize: "0.62rem" }}>
        <div />
        {days.map((d) => <div key={d} style={{ textAlign: "center", fontWeight: 700 }}>{d}</div>)}
        <div style={{ textAlign: "right", color: "var(--text-muted)" }}>plan / raun</div>
        {rows.map((r) => {
          const c = PERSON[r.p];
          return [
            <div key={`n${r.p}`} style={{ fontWeight: 600, color: c.text, background: c.bg, borderRadius: 4, padding: "3px 6px", alignSelf: "center" }}>{c.name}</div>,
            ...r.cells.map((cell, i) => (
              <div key={`${r.p}-${i}`} style={{ position: "relative", height: 22, background: "var(--bg-surface)", borderRadius: 4 }}>
                {cell.map((b, j) => <span key={j} style={style(b, c)} />)}
              </div>
            )),
            <div key={`t${r.p}`} style={{ textAlign: "right", fontFamily: "monospace", color: "var(--text-secondary)", alignSelf: "center" }}>{["32 / 33", "30 / 29,5", "16 / 13"][rows.indexOf(r)]}</div>,
          ];
        })}
      </div>
      <div style={{ display: "flex", gap: 12, marginTop: 10, fontSize: "0.64rem", color: "var(--text-muted)", flexWrap: "wrap" }}>
        <span>┄ plan</span><span>▬ unnið</span><span><span style={{ color: "#f0a500" }}>▬</span> veikindi</span><span><span style={{ color: "var(--danger)" }}>▭</span> ekki mætt</span><span>smelltu á dag til að laga</span>
      </div>
    </WindowFrame>
  );
}

// ── Timesheet (rate bands → wage) ────────────────────────────────────────────
function TimesheetMock() {
  const bands = [
    { label: "Dagvinna", hrs: "62h", color: "#6c63ff" },
    { label: "33%", hrs: "28h", color: "#f59e0b" },
    { label: "45%", hrs: "19h", color: "#10b981" },
    { label: "55% næturálag", hrs: "9h", color: "#8b5cf6" },
    { label: "Veikindi", hrs: "8h", color: "#f0a500" },
  ];
  return (
    <WindowFrame url="timavordur.bling.is/dillon/timesheets">
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 14 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          <div style={{ width: 34, height: 34, borderRadius: "50%", background: "var(--brand-glow)", border: "2px solid var(--brand)", display: "flex", alignItems: "center", justifyContent: "center", fontWeight: 700, color: "var(--brand-light)", fontSize: "0.85rem" }}>A</div>
          <div>
            <div style={{ fontWeight: 600, fontSize: "0.85rem" }}>Anna Sigurðardóttir</div>
            <div style={{ fontSize: "0.68rem", color: "var(--text-muted)" }}>Launaflokkur 6 · þrep eftir 3 ár · 14 vaktir</div>
          </div>
        </div>
        <div style={{ textAlign: "right" }}>
          <div style={{ fontWeight: 700, color: "var(--accent)", fontSize: "0.95rem" }}>386.200 kr</div>
          <div style={{ fontSize: "0.66rem", color: "var(--text-muted)" }}>Brúttólaun · 25.11–24.12</div>
        </div>
      </div>
      <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginBottom: 12 }}>
        {bands.map(b => (
          <span key={b.label} style={{ ...pill, background: `${b.color}18`, color: b.color, border: `1px solid ${b.color}40` }}>
            <span style={{ display: "inline-block", width: 6, height: 6, borderRadius: "50%", background: b.color, marginRight: 5 }} />
            {b.label} · {b.hrs}
          </span>
        ))}
      </div>
      <div style={{ borderTop: "1px solid var(--border)", paddingTop: 10, display: "flex", gap: 14, flexWrap: "wrap", fontSize: "0.7rem", color: "var(--text-muted)" }}>
        <span>+ Orlof 10,17%: <strong style={{ color: "#10b981" }}>39.300 kr</strong></span>
        <span>+ Lífeyrir 11,5%</span>
        <span>+ Tryggingagjald</span>
        <span style={{ marginLeft: "auto", fontWeight: 700, color: "var(--warning)" }}>Launakostnaður: 509.600 kr</span>
      </div>
      <div style={{ marginTop: 10, display: "flex", gap: 6, flexWrap: "wrap" }}>
        <span style={{ ...pill, border: "1px solid var(--border)", color: "var(--text-secondary)" }}>Breyta vakt</span>
        <span style={{ ...pill, border: "1px solid var(--border)", color: "var(--text-secondary)" }}>Setja inn hlé</span>
        <span style={{ ...pill, border: "1px solid var(--border)", color: "var(--text-secondary)" }}>Skrá veikindi</span>
        <span style={{ ...pill, marginLeft: "auto", background: "rgba(0,212,170,0.12)", color: "var(--accent)", border: "1px solid rgba(0,212,170,0.3)" }}>Læsa uppgjöri · Excel fyrir bókarann</span>
      </div>
    </WindowFrame>
  );
}

// ── Shift swaps ──────────────────────────────────────────────────────────────
function SwapsMock() {
  return (
    <WindowFrame url="staff.dillon.is">
      <div style={{ ...label, marginBottom: 10 }}>Lausar vaktir og vaktaskipti</div>
      <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, padding: "9px 11px", border: "1px dashed var(--brand)", background: "var(--brand-glow)", borderRadius: 8 }}>
          <span style={{ fontSize: "0.78rem" }}>✨ <strong>Laus vakt</strong> lau 6. · 20–04 · Bar</span>
          <span style={{ ...pill, background: "var(--brand)", color: "#fff" }}>Grípa</span>
        </div>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, padding: "9px 11px", background: "var(--bg-surface)", borderRadius: 8 }}>
          <span style={{ fontSize: "0.78rem" }}><strong>Jón</strong> býður: Fös 27. · 11–18</span>
          <span style={{ ...pill, background: "var(--brand)", color: "#fff" }}>Taka</span>
        </div>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, padding: "9px 11px", background: "var(--bg-surface)", borderRadius: 8 }}>
          <span style={{ fontSize: "0.78rem" }}><strong>Klara</strong> ⇄ <strong>Anna</strong>: Lau 28. ⇄ Sun 29.</span>
          <span style={{ ...pill, background: "rgba(0,212,170,0.12)", color: "var(--accent)", border: "1px solid rgba(0,212,170,0.3)" }}>Samþykkja</span>
        </div>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, padding: "9px 11px", border: "1px dashed var(--brand-dark)", borderRadius: 8 }}>
          <span style={{ fontSize: "0.74rem", color: "var(--text-secondary)" }}>⏳ Bíður samþykkis vaktstjóra</span>
          <div style={{ display: "flex", gap: 5 }}>
            <span style={{ ...pill, background: "rgba(0,212,170,0.12)", color: "var(--accent)", border: "1px solid rgba(0,212,170,0.3)" }}>✓</span>
            <span style={{ ...pill, background: "rgba(255,77,106,0.1)", color: "var(--danger)", border: "1px solid rgba(255,77,106,0.3)" }}>✕</span>
          </div>
        </div>
      </div>
      <div style={{ ...label, margin: "16px 0 8px" }}>Leiðréttingar</div>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, padding: "9px 11px", background: "var(--bg-surface)", borderRadius: 8, fontSize: "0.76rem" }}>
        <span><strong>Mihai</strong>: gleymdi að stimpla út þri. · 17:00–23:10</span>
        <span style={{ ...pill, background: "rgba(0,212,170,0.12)", color: "var(--accent)", border: "1px solid rgba(0,212,170,0.3)" }}>Samþykkja</span>
      </div>
    </WindowFrame>
  );
}

const FEATURES: { tag: string; title: string; desc: string; mock: ReactNode }[] = [
  { tag: "Stimpilklukka", title: "Klukka inn og út á sekúndu", desc: "Starfsfólk stimplar sig inn með notendanafni og PIN í eigin síma eða á sameiginlegu tæki, aðeins á Wi-Fi staðarins ef þú vilt. Appið fer á heimaskjáinn og sýnir næstu vaktir með áætluðum launum.", mock: <ClockMock /> },
  { tag: "Laun í beinni", title: "Starfsfólk sér launin sín um leið", desc: "Brúttólaun tímabilsins til þessa, sundurliðuð í dagvinnu, álag, yfirvinnu og veikindi, og hvað vaktirnar sem eftir eru í planinu bæta við. Engar óvæntar tölur á launaseðli, færri spurningar til þín.", mock: <MyPayMock /> },
  { tag: "Vaktaplan", title: "Vikuplan sem allir sjá", desc: "Stakar vaktir og fastar vaktir sem endurtaka sig sjálfkrafa. Starfsfólk sér sínar vaktir og allt planið; vaktstjórar breyta með einum smelli. Eigandinn sér hvað vikan kostar áður en hún er unnin, og hvað hún hefur kostað til þessa, á dag og á starfsmann.", mock: <ScheduleMock /> },
  { tag: "Vikuyfirlit", title: "Plan, raun og veikindi á einum skjá", desc: "Hver mætti, hver ekki, hver er veikur og hver vann umfram plan. Smelltu á dag til að skrá veikindi á vaktina sem átti að vinna, staðfesta vakt eins og plan eða laga stimplun.", mock: <WeekOverviewMock /> },
  { tag: "Áminningar", title: "Ýtiskilaboð þegar það skiptir máli", desc: "Tíu mínútum fyrir vakt ef ekki er stimplað inn. Vaktstjórinn fær boð korteri eftir vaktbyrjun ef enginn mætti. Og „gleymdist að stimpla út?“ áður en 15 tíma vakt verður til í tímaskýrslunni.", mock: <RemindersMock /> },
  { tag: "Tímaskýrslur & laun", title: "Laun reiknuð eftir kjarasamningi", desc: "Álagstímabil SA og Eflingar, aldurs- og starfsaldursþrep úr kennitölu og ráðningardegi, orlof, lífeyrir og tryggingagjald. Leiðréttu vakt, settu inn ógreitt hlé, skráðu veikindi, læstu uppgjörinu og sendu bókaranum Excel.", mock: <TimesheetMock /> },
  { tag: "Vaktaskipti & leiðréttingar", title: "Starfsfólk sér um sitt, þú samþykkir", desc: "Bjóddu vakt eða skiptu beint við samstarfsmann. Sendu leiðréttingarbeiðni þegar stimplun gleymdist. Vaktstjóri samþykkir alltaf áður en breytingin tekur gildi, og allt fer í aðgerðaskrá.", mock: <SwapsMock /> },
];

export function Showcase() {
  return (
    <section style={{ padding: "40px 0 90px" }}>
      <div className="container" style={{ display: "flex", flexDirection: "column", gap: 64 }}>
        {FEATURES.map((f, i) => (
          <div key={f.tag} style={{ display: "flex", gap: 40, alignItems: "center", flexWrap: "wrap", flexDirection: i % 2 === 1 ? "row-reverse" : "row" }}>
            <div style={{ flex: "1 1 300px", minWidth: 280 }}>
              <div className="badge badge--brand" style={{ marginBottom: 14, fontSize: "0.75rem" }}>{f.tag}</div>
              <h3 style={{ fontSize: "1.6rem", lineHeight: 1.2, marginBottom: 12 }}>{f.title}</h3>
              <p style={{ color: "var(--text-secondary)", fontSize: "1rem", lineHeight: 1.65, maxWidth: 420 }}>{f.desc}</p>
            </div>
            <div style={{ flex: "1 1 360px", minWidth: 300, maxWidth: 520 }}>{f.mock}</div>
          </div>
        ))}
      </div>
    </section>
  );
}
