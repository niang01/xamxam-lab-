/**
 * Boutique — règles commerciales pures (testées) : codes promotionnels, synthèse des ventes déclarées.
 * Aucun encaissement : montants « déclarés » (paiement et remboursement à convenir avec le vendeur).
 */
import { z } from "zod";

export const discountInput = z.object({
  code: z.string().trim().toUpperCase().regex(/^[A-Z0-9_-]{3,24}$/, "3 à 24 caractères : lettres, chiffres, - ou _"),
  kind: z.enum(["percent", "amount"]),
  value: z.number().int().positive().max(1_000_000_000),
  min_total_xof: z.number().int().min(0).max(1_000_000_000_000).default(0),
  starts_at: z.iso.datetime({ offset: true }).nullable().default(null),
  ends_at: z.iso.datetime({ offset: true }).nullable().default(null),
  max_uses: z.number().int().positive().max(1_000_000).nullable().default(null),
  active: z.boolean().default(true),
}).superRefine((d, ctx) => {
  if (d.kind === "percent" && d.value > 90) ctx.addIssue({ code: "custom", path: ["value"], message: "Remise en pourcentage : 90 % au maximum" });
  if (d.starts_at && d.ends_at && Date.parse(d.ends_at) <= Date.parse(d.starts_at)) ctx.addIssue({ code: "custom", path: ["ends_at"], message: "La fin doit suivre le début" });
});

export const collectionInput = z.object({ title: z.string().trim().min(2).max(80), description: z.string().trim().max(500).nullable().default(null), items: z.array(z.uuid()).max(200).default([]), published: z.boolean().default(true) });

export type Discount = { code: string; kind: "percent" | "amount"; value: number; min_total_xof: number; starts_at: string | null; ends_at: string | null; max_uses: number | null; uses: number; active: boolean };

/** Raison pour laquelle un code ne s'applique pas (null = applicable) à un montant chiffré donné. */
export function discountIssue(d: Discount, pricedTotal: number, now = new Date()): string | null {
  if (!d.active) return "Code désactivé";
  if (d.starts_at && now < new Date(d.starts_at)) return "Code pas encore valable";
  if (d.ends_at && now >= new Date(d.ends_at)) return "Code expiré";
  if (d.max_uses != null && d.uses >= d.max_uses) return "Code épuisé";
  if (pricedTotal <= 0) return "Aucun article chiffré à remiser";
  if (pricedTotal < d.min_total_xof) return `Montant minimal : ${d.min_total_xof.toLocaleString("fr-FR")} FCFA`;
  return null;
}
/** Remise en FCFA (arrondie à l'unité inférieure, jamais supérieure au montant chiffré). */
export function discountAmount(d: Pick<Discount, "kind" | "value">, pricedTotal: number): number {
  const v = d.kind === "percent" ? Math.floor((pricedTotal * d.value) / 100) : d.value;
  return Math.max(0, Math.min(pricedTotal, v));
}

type O = { status: string; total_xof: number | null; discount_xof: number; refund_xof: number | null; has_unpriced: boolean; created_at: string | Date; items: { title: string; qty: number; unit_price_xof: number | null }[] };
const CLOSED_LOST = new Set(["cancelled", "refused"]);
/** Synthèse des ventes déclarées d'un vendeur (commandes livrées = chiffre déclaré ; remboursements déduits). */
export function salesSummary(orders: O[]) {
  const byStatus: Record<string, number> = {};
  let delivered = 0, refunded = 0, inProgress = 0, unpriced = 0;
  const products = new Map<string, { qty: number; amount: number }>();
  const days = new Map<string, number>();
  for (const o of orders) {
    byStatus[o.status] = (byStatus[o.status] ?? 0) + 1;
    if (o.has_unpriced) unpriced++;
    if (["placed", "confirmed", "shipped", "return_requested"].includes(o.status)) inProgress++;
    if (["delivered", "return_refused", "returned", "refunded"].includes(o.status)) {
      delivered += Number(o.total_xof ?? 0);
      const day = new Date(o.created_at).toISOString().slice(0, 10); days.set(day, (days.get(day) ?? 0) + Number(o.total_xof ?? 0));
      for (const i of o.items) { const p = products.get(i.title) ?? { qty: 0, amount: 0 }; p.qty += i.qty; p.amount += i.qty * Number(i.unit_price_xof ?? 0); products.set(i.title, p); }
    }
    if (o.status === "refunded") refunded += Number(o.refund_xof ?? o.total_xof ?? 0);
  }
  const counted = orders.filter((o) => !CLOSED_LOST.has(o.status)).length;
  return {
    orders: orders.length, inProgress, byStatus, unpriced,
    revenueDeclared: delivered - refunded, refunded,
    averageBasket: counted ? Math.round(orders.filter((o) => !CLOSED_LOST.has(o.status)).reduce((s, o) => s + Number(o.total_xof ?? 0), 0) / counted) : null,
    topProducts: [...products.entries()].map(([title, v]) => ({ title, ...v })).sort((a, b) => b.qty - a.qty).slice(0, 10),
    perDay: [...days.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([day, amount]) => ({ day, amount })),
  };
}
