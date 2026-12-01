"use client";
import { useCallback, useEffect, useState } from "react";
import type { User } from "firebase/auth";
import type { Role } from "./types";

// The "Áminningar" card on the clock tab: turn push reminders on for this
// device (service worker + PushSubscription → /api/[slug]/push) and choose
// whether reminders also go by e-mail. The reminders themselves are sent by
// the server job; see README "Áminningar".

interface Status {
  configured: boolean;
  publicKey: string | null;
  devices: number;
  prefs: { push: boolean; email: boolean };
  email: string | null;
  mailConfigured: boolean;
}

function urlBase64ToUint8Array(base64: string): Uint8Array<ArrayBuffer> {
  const padding = "=".repeat((4 - (base64.length % 4)) % 4);
  const b64 = (base64 + padding).replace(/-/g, "+").replace(/_/g, "/");
  const raw = window.atob(b64);
  const out = new Uint8Array(new ArrayBuffer(raw.length));
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
}

const LEVEL: Record<Role, number> = { staff: 1, manager: 2, admin: 3, owner: 4 };

export function Reminders({ user, slug, lang, role }: { user: User; slug: string; lang: "is" | "en"; role: Role }) {
  const is = lang !== "en";
  const manager = LEVEL[role] >= LEVEL.manager;
  // Only ever mounted after sign-in on the client, so the browser can be inspected up front.
  const [supported] = useState<boolean>(() =>
    typeof window !== "undefined" && "serviceWorker" in navigator && "PushManager" in window && "Notification" in window);
  const [env] = useState(() => ({
    ios: typeof navigator !== "undefined" && /iPhone|iPad|iPod/.test(navigator.userAgent),
    standalone: typeof window !== "undefined" && (window.matchMedia?.("(display-mode: standalone)").matches || (navigator as { standalone?: boolean }).standalone === true),
  }));
  const [sub, setSub] = useState<PushSubscription | null>(null);
  const [status, setStatus] = useState<Status | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const api = useCallback(async (method: string, body?: unknown) => {
    const token = await user.getIdToken();
    return fetch(`/api/${slug}/push`, {
      method, headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  }, [slug, user]);

  const refresh = useCallback(async () => {
    const res = await api("GET");
    if (res.ok) setStatus(await res.json());
  }, [api]);

  useEffect(() => {
    refresh().catch(() => undefined);
    if (!supported) return;
    navigator.serviceWorker.register("/sw.js", { updateViaCache: "none" })
      .then((reg) => reg.pushManager.getSubscription())
      .then(setSub)
      .catch(() => undefined);
  }, [refresh, supported]);

  const enable = async () => {
    setBusy(true); setMsg(null);
    try {
      if (!status?.publicKey) throw new Error(is ? "ekki sett upp á þjóninum" : "not set up on the server");
      const perm = await Notification.requestPermission();
      if (perm !== "granted") {
        setMsg({ ok: false, text: is ? "Leyfi fyrir tilkynningum var ekki veitt. Kveiktu á því í stillingum vafrans og reyndu aftur." : "Notification permission was not granted. Allow it in the browser settings and try again." });
        return;
      }
      const reg = await navigator.serviceWorker.ready;
      const s = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: urlBase64ToUint8Array(status.publicKey) });
      const res = await api("POST", { subscription: s.toJSON() });
      if (!res.ok) {
        await s.unsubscribe().catch(() => undefined);
        const d = await res.json().catch(() => ({}));
        throw new Error(String(d.error || res.status));
      }
      setSub(s);
      await refresh();
      setMsg({ ok: true, text: is ? "Áminningar eru virkar í þessu tæki." : "Reminders are on for this device." });
    } catch (e) {
      setMsg({ ok: false, text: `${is ? "Tókst ekki að kveikja" : "Could not turn on"} (${(e as Error).message})` });
    } finally { setBusy(false); }
  };

  const disable = async () => {
    if (!sub) return;
    setBusy(true); setMsg(null);
    try {
      const endpoint = sub.endpoint;
      await sub.unsubscribe().catch(() => undefined);
      await api("DELETE", { endpoint });
      setSub(null);
      await refresh();
      setMsg({ ok: true, text: is ? "Slökkt á áminningum í þessu tæki." : "Reminders are off for this device." });
    } finally { setBusy(false); }
  };

  const setPref = async (key: "push" | "email", value: boolean) => {
    const res = await api("PATCH", { [key]: value });
    if (res.ok) {
      const d = await res.json();
      setStatus((s) => (s ? { ...s, prefs: d.prefs } : s));
    }
  };

  const others = status ? status.devices - (sub ? 1 : 0) : 0;
  const needsInstall = supported === false && env.ios && !env.standalone;

  return (
    <div className="card" style={{ width: "100%", maxWidth: 440, padding: "16px 20px" }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: 12, marginBottom: 8 }}>
        <div style={{ fontSize: "0.72rem", color: "var(--text-muted)", textTransform: "uppercase", letterSpacing: "0.06em" }}>
          🔔 {is ? "Áminningar" : "Reminders"}
        </div>
        {sub && <span style={{ fontSize: "0.78rem", color: "var(--accent)", fontWeight: 600 }}>{is ? "Virkar í þessu tæki" : "On for this device"}</span>}
      </div>
      <p className="text-secondary" style={{ fontSize: "0.85rem", margin: "0 0 12px" }}>
        {is
          ? "Við minnum þig á að stimpla inn tíu mínútum áður en vaktin þín byrjar, og látum vita ef vaktin er enn opin löngu eftir að hún átti að enda."
          : "We remind you to clock in ten minutes before your shift starts, and tell you if a shift is still open long after it should have ended."}
        {manager && (is ? " Sem vaktstjóri færðu líka boð ef einhver er ekki mættur korteri eftir vaktbyrjun." : " As a manager you are also told when someone has not clocked in a quarter of an hour after the start.")}
      </p>

      {needsInstall && (
        <p className="text-muted" style={{ fontSize: "0.82rem", margin: "0 0 12px" }}>
          {is
            ? "Á iPhone þarf appið að vera á heimaskjánum: ýttu á Deila-táknið í Safari, veldu „Bæta við heimaskjá“, opnaðu Tímavörð þaðan og kveiktu svo hér."
            : "On iPhone the app has to be on the home screen: tap Share in Safari, choose “Add to Home Screen”, open Tímavörður from there and turn reminders on here."}
        </p>
      )}
      {supported === false && !needsInstall && (
        <p className="text-muted" style={{ fontSize: "0.82rem", margin: "0 0 12px" }}>{is ? "Þessi vafri styður ekki tilkynningar." : "This browser does not support notifications."}</p>
      )}
      {supported && status && !status.configured && (
        <p className="text-muted" style={{ fontSize: "0.82rem", margin: "0 0 12px" }}>{is ? "Áminningar eru ekki settar upp á þessum þjóni enn." : "Reminders are not set up on this server yet."}</p>
      )}

      <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
        {sub ? (
          <button className="btn btn--ghost btn--sm" onClick={disable} disabled={busy}>{busy ? "..." : (is ? "Slökkva í þessu tæki" : "Turn off on this device")}</button>
        ) : (
          <button className="btn btn--primary btn--sm" onClick={enable} disabled={busy || !supported || !status?.configured}>
            {busy ? "..." : (is ? "Kveikja á áminningum í þessu tæki" : "Turn on reminders on this device")}
          </button>
        )}
        {others > 0 && (
          <span className="text-muted" style={{ fontSize: "0.78rem" }}>
            {is ? (others === 1 ? "Einnig virkar í einu öðru tæki" : `Einnig virkar í ${others} öðrum tækjum`) : (others === 1 ? "Also on in one other device" : `Also on in ${others} other devices`)}
          </span>
        )}
      </div>

      {status?.mailConfigured && (
        <label style={{ display: "flex", gap: 8, alignItems: "center", marginTop: 12, fontSize: "0.85rem" }}>
          <input type="checkbox" checked={status.prefs.email} onChange={(e) => setPref("email", e.target.checked)} />
          <span>
            {is ? "Senda líka í tölvupóst" : "Also send by e-mail"}
            {status.email ? <span className="text-muted"> ({status.email})</span> : <span className="text-muted"> — {is ? "ekkert netfang skráð" : "no e-mail on file"}</span>}
          </span>
        </label>
      )}
      {msg && <p role={msg.ok ? "status" : "alert"} style={{ marginTop: 10, marginBottom: 0, fontSize: "0.85rem", color: msg.ok ? "var(--accent)" : "var(--danger)" }}>{msg.text}</p>}
    </div>
  );
}
