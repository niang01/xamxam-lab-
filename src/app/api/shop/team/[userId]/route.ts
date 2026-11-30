import { ok, endpoint, mustBeSignedIn, ApiFailure } from "@/server/api";
import { removeStaff } from "@/server/shop-team";

type Ctx = { params: Promise<{ userId: string }> };
/** Retrait d'un membre de l'équipe (propriétaire seulement : la requête porte toujours sur sa propre boutique). */
export const DELETE = endpoint<Ctx>(async (req, ctx) => {
  const u = await mustBeSignedIn(req);
  const { userId } = await ctx.params;
  if (!/^[0-9a-f-]{36}$/i.test(userId)) throw new ApiFailure(400, "Identifiant invalide", "err.validation");
  await removeStaff(u, userId);
  return ok({ ok: true });
});
