"use client";
/** Clés d'accès (passkeys) : enregistrement sur cet appareil (biométrie ou code de l'appareil), liste, suppression. */
import { useState } from "react";
import { startRegistration, browserSupportsWebAuthn } from "@simplewebauthn/browser";
import { useT } from "./providers";
import { Btn, Card, ErrorBox, Field, Input, Pill } from "./ui";
import { useData } from "@/lib/client/hooks";
import { api, del, post } from "@/lib/client/api";

export function PasskeysCard() {
  const t = useT();
  const { data, reload } = useData<{ items: { id: string; name: string; device_type: string | null; backed_up: boolean; created_at: string; last_used_at: string | null }[] }>("/api/me/passkeys");
  const [name, setName] = useState(""); const [err, setErr] = useState<unknown>(null); const [busy, setBusy] = useState(false);
  const supported = typeof window !== "undefined" && browserSupportsWebAuthn();
  async function add() {
    setErr(null); setBusy(true);
    try {
      const o = await api<{ challenge_id: string; options: Parameters<typeof startRegistration>[0]["optionsJSON"] }>("/api/auth/passkey/register");
      const response = await startRegistration({ optionsJSON: o.options });
      await post("/api/auth/passkey/register", { challenge_id: o.challenge_id, name: name.trim() || t("pk.defaultName"), response });
      setName(""); reload();
    } catch (e) { setErr(e); } finally { setBusy(false); }
  }
  return (
    <Card title={t("pk.title")} testId="passkeys">
      <p className="text-sm text-[var(--fg-2)]">{t("pk.desc")}</p>
      {!supported && <p className="mt-2 text-xs"><Pill tone="warn">{t("c.unavailable")}</Pill> {t("pk.unsupported")}</p>}
      <ul className="mt-2 divide-y divide-[var(--line)] text-sm">{data?.items.map((k) => (
        <li key={k.id} className="flex flex-wrap items-center justify-between gap-2 py-1" data-passkey={k.name}>
          <span>{k.name}{k.backed_up ? <Pill tone="info">{t("pk.synced")}</Pill> : null} <span className="text-xs text-[var(--fg-3)]">{new Date(k.created_at).toLocaleDateString()}{k.last_used_at ? ` · ${t("pk.lastUsed")} ${new Date(k.last_used_at).toLocaleString()}` : ""}</span></span>
          <Btn kind="danger" onClick={async () => { try { await del(`/api/me/passkeys/${k.id}`); reload(); } catch (e) { setErr(e); } }}>{t("c.delete")}</Btn>
        </li>))}
        {!data?.items.length && <li className="py-1 text-[var(--fg-3)]">{t("pk.none")}</li>}</ul>
      {supported && <div className="mt-2 flex flex-wrap items-end gap-2">
        <Field label={t("pk.name")}><Input name="passkey-name" value={name} onChange={(e) => setName(e.target.value)} placeholder={t("pk.defaultName")} /></Field>
        <Btn onClick={add} disabled={busy} data-testid="passkey-add">{t("pk.add")}</Btn>
      </div>}
      <ErrorBox error={err} />
    </Card>
  );
}
