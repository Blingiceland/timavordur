"use client";
import { useEffect, useState } from "react";
import type { User } from "firebase/auth";
import { DK_ITEM_KEYS, DK_ITEM_LABELS, type DkItemKey } from "@/lib/payroll/dk-csv";

// Owner settings: which launaliðanúmer in the bookkeeper's dk Laun each of our
// pay rows is booked to, and the "Deild" column. Saved on the company
// (PATCH /api/[slug]/admin/settings); used by the DK export on the payroll page.

export function DkSettings({ user, slug, lang }: { user: User; slug: string; lang: "is" | "en" }) {
  const is = lang !== "en";
  const [items, setItems] = useState<Record<string, string>>({});
  const [department, setDepartment] = useState("");
  const [loaded, setLoaded] = useState(false);
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch(`/api/${slug}/admin/settings`, { headers: { Authorization: `Bearer ${await user.getIdToken()}` } });
        if (!res.ok || cancelled) return;
        const d = await res.json();
        setItems(d.dkWageItems ?? {});
        setDepartment(d.dkDepartment ?? "");
      } finally { if (!cancelled) setLoaded(true); }
    })();
    return () => { cancelled = true; };
  }, [slug, user]);

  const save = async () => {
    setSaving(true); setMsg(null);
    try {
      const body = { dkWageItems: Object.fromEntries(DK_ITEM_KEYS.map((k) => [k, (items[k] ?? "").trim()])), dkDepartment: department.trim() };
      const res = await fetch(`/api/${slug}/admin/settings`, {
        method: "PATCH", headers: { "Content-Type": "application/json", Authorization: `Bearer ${await user.getIdToken()}` }, body: JSON.stringify(body),
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) { setMsg({ ok: false, text: `${is ? "Ekki vistað" : "Not saved"} (${d.error || res.status})` }); return; }
      setItems(d.dkWageItems ?? {});
      setMsg({ ok: true, text: is ? "Vistað." : "Saved." });
    } finally { setSaving(false); }
  };

  const mapped = DK_ITEM_KEYS.filter((k) => (items[k] ?? "").trim() !== "").length;

  return (
    <div className="card" style={{ padding: "28px", marginBottom: "16px" }}>
      <h2 style={{ fontSize: "1.05rem", marginBottom: "6px" }}>{is ? "Launakerfi bókarans: dk" : "Bookkeeper's payroll system: dk"}</h2>
      <p className="text-secondary" style={{ fontSize: "0.85rem", marginBottom: 16 }}>
        {is
          ? "Launavinnslan getur skilað skrá sem dk Laun les beint inn í launakeyrslu (Laun → Launakeyrsla → Skráning tíma/launa → Lesa úr CSV-skrá). Hér segir þú hvaða launaliðanúmer í launaliðaskrá bókarans hver liður fer á. Tómur reitur þýðir að liðurinn fer ekki í skrána, og þú færð viðvörun ef tímar eru þar."
          : "Payroll can produce the file dk Laun imports straight into a payroll run. Enter the bookkeeper's launaliðanúmer for each of our pay rows. An empty box means the row is left out of the file, with a warning if it holds hours."}
      </p>
      {!loaded ? (
        <div className="text-muted" style={{ fontSize: "0.85rem" }}>{is ? "Hleður…" : "Loading…"}</div>
      ) : (
        <>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 130px", gap: "6px 12px", alignItems: "center", maxWidth: 520 }}>
            <div className="text-muted" style={{ fontSize: "0.72rem", textTransform: "uppercase", letterSpacing: "0.06em" }}>{is ? "Liður hjá okkur" : "Our row"}</div>
            <div className="text-muted" style={{ fontSize: "0.72rem", textTransform: "uppercase", letterSpacing: "0.06em" }}>{is ? "Launaliður í dk" : "dk item no."}</div>
            {DK_ITEM_KEYS.map((k: DkItemKey) => (
              <div key={k} style={{ display: "contents" }}>
                <label htmlFor={`dk-${k}`} style={{ fontSize: "0.88rem" }}>
                  {is ? DK_ITEM_LABELS[k].is : DK_ITEM_LABELS[k].en}
                  <span className="text-muted" style={{ fontSize: "0.75rem" }}> · {DK_ITEM_LABELS[k].unit}</span>
                </label>
                <input id={`dk-${k}`} className="form-input" style={{ padding: "6px 10px", fontFamily: "monospace" }} value={items[k] ?? ""} maxLength={20}
                  onChange={(e) => setItems((s) => ({ ...s, [k]: e.target.value }))} placeholder="—" autoCapitalize="none" autoCorrect="off" />
              </div>
            ))}
            <label htmlFor="dk-deild" style={{ fontSize: "0.88rem", marginTop: 8 }}>{is ? "Deild (valfrjálst)" : "Department (optional)"}</label>
            <input id="dk-deild" className="form-input" style={{ padding: "6px 10px", fontFamily: "monospace", marginTop: 8 }} value={department} maxLength={40} onChange={(e) => setDepartment(e.target.value)} placeholder="—" />
          </div>
          <p className="text-muted" style={{ fontSize: "0.78rem", marginTop: 12 }}>
            {is
              ? "Sama númer má nota á fleiri en einn lið, þá leggjast tímarnir saman í einn dálk (t.d. öll veikindi á einn lið). Skriftir fara sem krónutala á frádráttarlið sem er stilltur með 1 kr á einingu. Mánaðarlaun og orlof reiknar dk sjálft og eru ekki í skránni."
              : "The same number may be used for several rows; their hours are summed into one column. The bar tab goes as krónur on a deduction item set up at 1 kr per unit. Monthly salary and holiday pay are computed by dk and are not in the file."}
          </p>
          <div style={{ display: "flex", alignItems: "center", gap: 12, marginTop: 12 }}>
            <button className="btn btn--primary" onClick={save} disabled={saving}>{saving ? "…" : (is ? "Vista" : "Save")}</button>
            <span className="text-muted" style={{ fontSize: "0.8rem" }}>{is ? `${mapped} af ${DK_ITEM_KEYS.length} liðum tengdir` : `${mapped} of ${DK_ITEM_KEYS.length} rows mapped`}</span>
            {msg && <span role={msg.ok ? "status" : "alert"} style={{ fontSize: "0.85rem", color: msg.ok ? "var(--accent)" : "var(--danger)" }}>{msg.text}</span>}
          </div>
        </>
      )}
    </div>
  );
}
