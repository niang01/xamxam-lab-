"use client";
/** Classes virtuelles : séances planifiées des cours suivis ou animés ; salle ouverte de 15 min avant à 15 min après. */
import { useState } from "react";
import { useApp } from "../providers";
import { Btn, Card, ErrorBox, Field, Input, Pill, Select } from "../ui";
import { MeetingRoom } from "../MeetingRoom";
import { useData } from "@/lib/client/hooks";
import { del, post } from "@/lib/client/api";

type S = { id: string; title: string; starts_at: string; duration_min: number; cancelled_at: string | null; course_id: string; course_title: string; is_author: boolean };
const MARGIN = 15 * 60_000;
function state(s: S, now: number) { const t0 = new Date(s.starts_at).getTime(); return s.cancelled_at ? "cancelled" : now < t0 - MARGIN ? "before" : now > t0 + s.duration_min * 60_000 + MARGIN ? "ended" : "open"; }

export function VirtualClasses() {
  const { t, me } = useApp();
  const { data, reload } = useData<{ items: S[]; now: string }>("/api/classes");
  const { data: courses } = useData<{ items: { id: string; title: string; author_id: string }[] }>("/api/courses");
  const mine = courses?.items.filter((c) => c.author_id === me?.id) ?? [];
  const [f, setF] = useState({ course: "", title: "", date: "", time: "", duration: "60" });
  const [live, setLive] = useState<string | null>(null); const [err, setErr] = useState<unknown>(null);
  const now = data ? new Date(data.now).getTime() : 0;   // heure du serveur (aucun appel impur pendant le rendu)
  async function plan() {
    setErr(null);
    try {
      const starts = new Date(`${f.date}T${f.time}`);   // heure locale de l'appareil
      if (Number.isNaN(starts.getTime())) throw new Error(t("vc.badDate"));
      await post(`/api/courses/${f.course}/sessions`, { title: f.title, starts_at: starts.toISOString(), duration_min: Number(f.duration) });
      setF({ ...f, title: "" }); reload();
    } catch (e) { setErr(e); }
  }
  return (
    <Card title={t("vc.title")} testId="virtual-classes">
      <ul className="space-y-2 text-sm">{data?.items.map((s) => { const st = state(s, now); return (
        <li key={s.id} className="rounded-lg border border-[var(--line)] p-2" data-class={s.title}>
          <div className="flex flex-wrap items-center gap-2"><strong>{s.title}</strong><span className="text-xs text-[var(--fg-3)]">{s.course_title}</span>
            <Pill tone={st === "open" ? "ok" : st === "cancelled" ? "danger" : "info"}>{t(`vc.st.${st}`)}</Pill></div>
          <p className="text-xs">{new Date(s.starts_at).toLocaleString()} · {s.duration_min} min</p>
          <div className="mt-1 flex flex-wrap gap-2">
            {st === "open" && live !== s.id && <Btn onClick={() => setLive(s.id)} data-testid="vc-enter">{t("vc.enter")}</Btn>}
            <a className="rounded-lg border border-[var(--line)] px-2 py-1 text-xs" href={`/api/classes/${s.id}/ics`} data-testid="vc-ics">{t("vc.ics")}</a>
            {s.is_author && !s.cancelled_at && <Btn kind="danger" onClick={async () => { try { await del(`/api/classes/${s.id}`); reload(); } catch (e) { setErr(e); } }}>{t("vc.cancel")}</Btn>}
          </div>
          {live === s.id && <div className="mt-2"><MeetingRoom key={s.id} projectId={s.id} base={`/api/classes/${s.id}`} /></div>}
        </li>); })}
        {!data?.items.length && <li className="text-[var(--fg-3)]">{t("vc.none")}</li>}</ul>
      {!!mine.length && (
        <div className="mt-3 rounded-lg border border-[var(--line)] p-2" data-testid="vc-plan">
          <p className="text-xs font-semibold">{t("vc.plan")}</p>
          <div className="mt-1 grid gap-2 sm:grid-cols-5">
            <Field label={t("vc.course")}><Select name="vc-course" value={f.course} onChange={(e) => setF({ ...f, course: e.target.value })}><option value="">…</option>{mine.map((c) => <option key={c.id} value={c.id}>{c.title}</option>)}</Select></Field>
            <Field label={t("c.title")}><Input name="vc-title" value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} /></Field>
            <Field label={t("vc.date")}><Input name="vc-date" type="date" value={f.date} onChange={(e) => setF({ ...f, date: e.target.value })} /></Field>
            <Field label={t("vc.time")}><Input name="vc-time" type="time" value={f.time} onChange={(e) => setF({ ...f, time: e.target.value })} /></Field>
            <Field label={t("vc.duration")}><Input name="vc-duration" inputMode="numeric" value={f.duration} onChange={(e) => setF({ ...f, duration: e.target.value })} /></Field>
          </div>
          <Btn className="mt-2" onClick={plan} disabled={!f.course || f.title.trim().length < 3 || !f.date || !f.time} data-testid="vc-save">{t("vc.save")}</Btn>
        </div>)}
      <p className="mt-2 text-[11px] text-[var(--fg-3)]">{t("vc.help")}</p>
      <ErrorBox error={err} />
    </Card>
  );
}
