import { z } from "zod";
import { ok, readInput, endpoint, mustBeSignedIn, uuidParam, throttle, ApiFailure } from "@/server/api";
import { addMedia, mediaOf, orderImages, ownProduct } from "@/server/shop-products";

type Ctx = { params: Promise<{ id: string }> };
export const GET = endpoint<Ctx>(async (req, ctx) => {
  const u = await mustBeSignedIn(req); const id = await uuidParam(ctx);
  await ownProduct(u, id);
  return ok(await mediaOf(id));
});

/** Téléversement : champ « file » (photo, vidéo ou PDF) ; dimensions facultatives « w » et « h » de la photo réduite. */
export const POST = endpoint<Ctx>(async (req, ctx) => {
  const u = await mustBeSignedIn(req);
  throttle(req, "shop-media", 120, 10 * 60_000);
  const form = await req.formData().catch(() => null);
  const f = form?.get("file");
  if (!(f instanceof File)) throw new ApiFailure(400, "Fichier manquant", "err.invalid");
  return ok(await addMedia(u, await uuidParam(ctx), f, { w: Number(form?.get("w")) || undefined, h: Number(form?.get("h")) || undefined }), 201);
});

/** Ordre des photos et image principale. */
export const PUT = endpoint<Ctx>(async (req, ctx) => {
  const u = await mustBeSignedIn(req);
  const b = await readInput(req, z.object({ order: z.array(z.uuid()).max(50), main: z.uuid().nullable().default(null) }));
  await orderImages(u, await uuidParam(ctx), b.order, b.main);
  return ok({ ok: true });
});
