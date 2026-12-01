"use client";
/** Modération des photos de composants proposées par les membres : publier (référence exacte, licence vérifiée) ou refuser avec motif. */
import { useState } from "react";
import { useT } from "../providers";
import { Btn, Card, ErrorBox, Input, Pill } from "../ui";
import { useData } from "@/lib/client/hooks";
import { patch } from "@/lib/client/api";

type Row = { id: string; component_name: string; manufacturer: string | null; mpn: string | null; origin: string; licence: string; author: string; source_url: string | null; caption: string | null; submitter: string; created_at: string };

export function PhotoModeration() {
  const t = useT();
  const { data, reload } = useData<{ items: Row[] }>("/api/admin/component-photos");
  const [notes, setNotes] = useState<Record<string, string>>({}); const [err, setErr] = useState<unknown>(null);
  const decide = async (id: string, status: "approved" | "rejected") => { setErr(null); try { await patch(`/api/admin/component-photos/${id}`, { status, note: notes[id] || (status === "approved" ? null : "") }); reload(); } catch (e) { setErr(e); } };
  return (
    <Card title={t("cph.mod.title")} testId="photo-moderation">
      <p className="text-sm text-[var(--fg-2)]">{t("cph.mod.desc")}</p>
      {!data?.items.length && <p className="mt-2 text-sm text-[var(--fg-3)]">{t("cph.mod.empty")}</p>}
      <ul className="mt-2 space-y-3">{data?.items.map((r) => (
        <li key={r.id} className="flex flex-wrap gap-3 rounded-lg border border-[var(--line)] p-2 text-sm" data-moderation={r.id}>
          {/* eslint-disable-next-line @next/next/no-img-element -- photo servie par l'API */}
          <img src={`/api/component-photos/${r.id}`} alt="" className="h-32 w-44 rounded bg-white object-contain" />
          <div className="min-w-0 flex-1 space-y-1">
            <p><strong>{r.component_name}</strong>{r.mpn && r.mpn !== "generic" ? ` · ${r.manufacturer ?? ""} ${r.mpn}` : ""}</p>
            <p className="text-xs"><Pill>{t(r.origin === "own_photo" ? "cph.origin.own" : "cph.origin.free")}</Pill> {r.licence} · {r.author} · {t("cph.mod.by", { u: r.submitter })}</p>
            {r.source_url && <a className="break-all text-xs underline" href={r.source_url} target="_blank" rel="noreferrer noopener">{r.source_url}</a>}
            {r.caption && <p className="text-xs">{r.caption}</p>}
            <div className="flex flex-wrap items-center gap-2">
              <Input name={`mod-note-${r.id}`} placeholder={t("cph.mod.note")} value={notes[r.id] ?? ""} onChange={(e) => setNotes((n) => ({ ...n, [r.id]: e.target.value }))} className="!w-64" />
              <Btn kind="ok" onClick={() => decide(r.id, "approved")} data-testid="mod-approve">{t("cph.mod.approve")}</Btn>
              <Btn kind="danger" disabled={(notes[r.id] ?? "").trim().length < 3} onClick={() => decide(r.id, "rejected")} data-testid="mod-reject">{t("cph.mod.reject")}</Btn>
            </div>
          </div>
        </li>))}</ul>
      <ErrorBox error={err} />
    </Card>
  );
}
