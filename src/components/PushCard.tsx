"use client";
/** Notifications push sur cet appareil : abonnement du navigateur (autorisation demandée), essai, désabonnement. */
import { useEffect, useState } from "react";
import { useT } from "./providers";
import { Btn, Card, ErrorBox, Pill } from "./ui";
import { useData } from "@/lib/client/hooks";
import { api, post } from "@/lib/client/api";

const toKey = (b64: string) => { const s = atob(b64.replace(/-/g, "+").replace(/_/g, "/") + "=".repeat((4 - (b64.length % 4)) % 4)); return Uint8Array.from(s, (c) => c.charCodeAt(0)); };

export function PushCard() {
  const t = useT();
  const { data, reload } = useData<{ publicKey: string; items: { id: string; user_agent: string | null; created_at: string; last_accepted_at: string | null; failures: number }[] }>("/api/push");
  const [supported, setSupported] = useState<boolean | null>(null);
  const [subscribed, setSubscribed] = useState(false);
  const [msg, setMsg] = useState(""); const [err, setErr] = useState<unknown>(null); const [busy, setBusy] = useState(false);
  useEffect(() => {
    const ok = "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- capacités du navigateur connues après le montage
    setSupported(ok);
    if (ok) void navigator.serviceWorker.getRegistration().then((r) => r?.pushManager.getSubscription()).then((s) => setSubscribed(!!s));
  }, []);
  async function enable() {
    setErr(null); setMsg(""); setBusy(true);
    try {
      if ((await Notification.requestPermission()) !== "granted") throw new Error(t("push.denied"));
      const reg = (await navigator.serviceWorker.getRegistration()) ?? (await navigator.serviceWorker.register("/sw.js"));
      await navigator.serviceWorker.ready;
      const sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: toKey(data!.publicKey) });
      await post("/api/push", sub.toJSON());
      setSubscribed(true); reload();
    } catch (e) { setErr(e); } finally { setBusy(false); }
  }
  async function disable() {
    setErr(null);
    try { const s = await (await navigator.serviceWorker.getRegistration())?.pushManager.getSubscription(); if (s) { await api("/api/push", { method: "DELETE" }, { endpoint: s.endpoint }); await s.unsubscribe(); } setSubscribed(false); reload(); }
    catch (e) { setErr(e); }
  }
  async function test() {
    setErr(null);
    try { const r = await post<{ accepted: number; rejected: number }>("/api/push/test", {}); setMsg(t("push.result", { a: r.accepted, r: r.rejected })); reload(); } catch (e) { setErr(e); }
  }
  return (
    <Card title={t("push.title")} testId="push-card">
      <p className="text-sm text-[var(--fg-2)]">{t("push.desc")}</p>
      {supported === false && <p className="mt-2 text-xs"><Pill tone="warn">{t("c.unavailable")}</Pill> {t("push.unsupported")}</p>}
      {supported && <div className="mt-2 flex flex-wrap gap-2">
        {!subscribed ? <Btn onClick={enable} disabled={busy || !data} data-testid="push-enable">{t("push.enable")}</Btn> : <Btn kind="ghost" onClick={disable}>{t("push.disable")}</Btn>}
        <Btn kind="ghost" onClick={test} disabled={!data?.items.length} data-testid="push-test">{t("push.test")}</Btn>
      </div>}
      <ul className="mt-2 text-xs text-[var(--fg-3)]">{data?.items.map((s) => <li key={s.id}>{(s.user_agent ?? "—").slice(0, 80)} · {s.last_accepted_at ? t("push.lastOk", { d: new Date(s.last_accepted_at).toLocaleString() }) : t("push.never")}{s.failures ? ` · ${t("push.failures", { n: s.failures })}` : ""}</li>)}</ul>
      {msg && <p className="mt-2 text-sm" data-testid="push-msg">{msg}</p>}
      <ErrorBox error={err} />
    </Card>
  );
}
