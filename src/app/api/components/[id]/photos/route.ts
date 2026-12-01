import { ok, endpoint, mustBeSignedIn, uuidParam, throttle, ApiFailure } from "@/server/api";
import { listFor, submit } from "@/server/component-photos";

type Ctx = { params: Promise<{ id: string }> };

/** Photos publiées de la référence et propositions de l'utilisateur. */
export const GET = endpoint<Ctx>(async (req, ctx) => {
  const u = await mustBeSignedIn(req);
  return ok({ items: await listFor(u, await uuidParam(ctx)) });
});

/** Proposition d'une photo (fichier ou caméra) : champs « file », « origin », « licence », « author », « source_url », « caption », « exact », « rights ». */
export const POST = endpoint<Ctx>(async (req, ctx) => {
  const u = await mustBeSignedIn(req);
  throttle(req, "component-photo", 30, 10 * 60_000);
  const f = await req.formData().catch(() => null);
  const file = f?.get("file");
  if (!(file instanceof File)) throw new ApiFailure(400, "Fichier manquant", "err.invalid");
  const s = (k: string) => { const v = f?.get(k); return typeof v === "string" ? v : ""; };
  const origin = s("origin") === "free_licence" ? "free_licence" : s("origin") === "own_photo" ? "own_photo" : null;
  if (!origin) throw new ApiFailure(400, "Origine de la photo requise", "err.invalid");
  const r = await submit(u, await uuidParam(ctx), file, {
    origin, licence: s("licence"), author: s("author"), source_url: s("source_url") || null, caption: s("caption") || null,
    exact: s("exact") === "1", rights: s("rights") === "1", w: Number(s("w")) || undefined, h: Number(s("h")) || undefined,
  });
  return ok(r, 201);
});
