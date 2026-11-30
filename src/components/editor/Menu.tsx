"use client";
/** Barre de menus et boutons d'outils des éditeurs professionnels (schémas, électronique). */
import { useState, type ReactNode } from "react";

export type MenuItem = { label: string; key?: string; run: () => void; disabled?: boolean; testId?: string } | "-";
export function Menu({ label, items, testId }: { label: string; items: MenuItem[]; testId?: string }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="relative" onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setOpen(false); }}>
      <button type="button" className={`rounded px-2 py-1 text-sm ${open ? "bg-[var(--panel-2)]" : "hover:bg-[var(--panel-2)]"}`} aria-haspopup="menu" aria-expanded={open} data-menu={testId} onClick={() => setOpen((o) => !o)}>{label}</button>
      {open && (
        <ul role="menu" className="absolute left-0 top-full z-30 min-w-56 rounded-lg border border-[var(--line)] bg-[var(--panel)] py-1 shadow-xl">
          {items.map((it, i) => it === "-" ? <li key={i} role="separator" className="my-1 border-t border-[var(--line)]" /> : (
            <li key={i}><button type="button" role="menuitem" disabled={it.disabled} data-testid={it.testId} className="flex w-full justify-between gap-6 px-3 py-1.5 text-left text-sm hover:bg-[var(--panel-2)] disabled:opacity-40" onClick={() => { setOpen(false); it.run(); }}>
              <span>{it.label}</span>{it.key && <kbd className="text-xs text-[var(--fg-3)]">{it.key}</kbd>}</button></li>))}
        </ul>)}
    </div>);
}
export function ToolBtn({ on, children, ...p }: { on?: boolean; children: ReactNode } & React.ButtonHTMLAttributes<HTMLButtonElement>) {
  return <button type="button" {...p} className={`rounded-md border px-2 py-1 text-xs ${on ? "border-[var(--cyan)] bg-[var(--cyan)]/15 text-[var(--cyan)]" : "border-[var(--line)] hover:bg-[var(--panel-2)]"} disabled:opacity-40 ${p.className ?? ""}`}>{children}</button>;
}

