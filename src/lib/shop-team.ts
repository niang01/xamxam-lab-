/**
 * Équipe d'une boutique : rôles et permissions (fonctions pures, testées). Le vendeur (propriétaire) a tous les droits ;
 * l'administrateur de la plateforme modère mais n'agit pas dans la boutique d'un vendeur ; le client agit sur ses commandes.
 */
import type { OrderStatus } from "./shop";

export type StaffRole = "manager" | "preparer" | "stock";
export const STAFF_ROLES: StaffRole[] = ["manager", "preparer", "stock"];
export type Perm = "orders.view" | "stock" | "suppliers" | "products" | "dashboard" | "team";
const PERMS: Record<StaffRole, Perm[]> = {
  manager: ["orders.view", "stock", "suppliers", "products", "dashboard"],
  preparer: ["orders.view"],
  stock: ["stock", "suppliers"],
};
/** Transitions de commande « côté vendeur » permises à chaque rôle (le préparateur expédie et livre). */
const ORDER_ACTIONS: Record<StaffRole, OrderStatus[]> = {
  manager: ["confirmed", "refused", "shipped", "delivered", "cancelled", "returned", "return_refused", "refunded"],
  preparer: ["shipped", "delivered"],
  stock: [],
};
export type Actor = "owner" | StaffRole;
export function can(actor: Actor, p: Perm): boolean { return actor === "owner" || PERMS[actor].includes(p); }
export function canOrder(actor: Actor, to: OrderStatus): boolean { return actor === "owner" || ORDER_ACTIONS[actor].includes(to); }

/** Marge sur un prix de vente déclaré et un coût d'achat relevé ; null si l'une des deux valeurs manque (jamais estimée). */
export function margin(priceXof: number | null, costXof: number | null): { amount: number; rate: number | null } | null {
  if (priceXof == null || costXof == null) return null;
  return { amount: priceXof - costXof, rate: priceXof > 0 ? (priceXof - costXof) / priceXof : null };
}
