import { z } from "zod";
import { ok, readInput, endpoint, mustBeSignedIn, throttle, ApiFailure } from "@/server/api";
import { cart, sellerDiscount } from "@/server/shop";
import { discountAmount } from "@/lib/shop-commerce";
import { orderTotal } from "@/lib/shop";

/** Vérifie un code promotionnel sur le panier actuel : vendeur concerné et remise calculée (rien n'est réservé). */
export const POST = endpoint(async (req) => {
  const u = await mustBeSignedIn(req);
  throttle(req, `discount-check-${u.id}`, 30, 10 * 60_000);
  const { code } = await readInput(req, z.object({ code: z.string().trim().toUpperCase().max(24) }));
  const c = await cart(u);
  const sellers = new Map<string, { seller: string; lines: { qty: number; unit_price_xof: number | null }[] }>();
  for (const i of c.items) { const g = sellers.get(i.seller_id) ?? { seller: i.seller, lines: [] }; g.lines.push({ qty: i.qty, unit_price_xof: i.price_xof }); sellers.set(i.seller_id, g); }
  for (const [id, g] of sellers) {
    const total = orderTotal(g.lines).total;
    const d = await sellerDiscount(id, [code], total);
    if (d) return ok({ code: d.code, seller: g.seller, discount_xof: discountAmount({ kind: d.kind, value: Number(d.value) }, total), kind: d.kind, value: Number(d.value) });
  }
  throw new ApiFailure(404, "Code inconnu pour les vendeurs de ce panier", "shop.err.discount");
});
