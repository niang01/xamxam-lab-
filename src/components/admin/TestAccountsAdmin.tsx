"use client";
/** Comptes de test (domaine e2e.local) : invisibles des visiteurs réels ; purge définitive sur confirmation écrite. */
import { useState } from "react";
import { useT } from "../providers";
import { Btn, Card, ErrorBox, Input, Pill } from "../ui";
import { useData } from "@/lib/client/hooks";
import { api } from "@/lib/client/api";

export function TestAccountsAdmin() {
  const t = useT();
  const { data, reload } = useData<{ domain: string; users: number; listings: number }>("/api/admin/test-accounts");
  const [confirm, setConfirm] = useState(""); const [msg, setMsg] = useState(""); const [err, setErr] = useState<unknown>(null);
  const phrase = data ? `PURGER ${data.domain}` : "";
  return (
    <Card title={t("tst.title")} testId="test-accounts">
      <p className="text-sm text-[var(--fg-2)]">{t("tst.desc")}</p>
      {data && <p className="mt-2 text-sm"><Pill tone={data.users ? "warn" : "ok"}>{t("tst.count", { u: data.users, l: data.listings })}</Pill></p>}
      {!!data?.users && <div className="mt-2 flex flex-wrap items-center gap-2">
        <Input name="tst-confirm" value={confirm} onChange={(e) => setConfirm(e.target.value)} placeholder={phrase} className="!w-56" />
        <Btn kind="danger" disabled={confirm !== phrase} onClick={async () => { setErr(null); try { const r = await api<{ deleted: number }>("/api/admin/test-accounts", { method: "DELETE" }, { confirm }); setMsg(t("tst.done", { n: r.deleted })); setConfirm(""); reload(); } catch (e) { setErr(e); } }}>{t("tst.purge")}</Btn>
      </div>}
      {msg && <p className="mt-2 text-sm">{msg}</p>}
      <ErrorBox error={err} />
    </Card>
  );
}
