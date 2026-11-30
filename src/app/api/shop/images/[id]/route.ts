import { ok, endpoint, mustBeSignedIn, uuidParam, ApiFailure } from "@/server/api";
import { sqlOne } from "@/server/db";
import { deleteImage, replaceImage } from "@/server/shop-products";

type Ctx = { params: Promise<{ id: string }> };
export const GET = endpoint<Ctx>(async (req, ctx) => {
  await mustBeSignedIn(req);
  const img = await sqlOne<{ mime: string; data: Uint8Array }>("SELECT mime, data FROM listing_images WHERE id=$1", [await uuidParam(ctx)]);
  if (!img) throw new ApiFailure(404, "Image introuvable", "err.notFound");
  return new Response(new Uint8Array(img.data) as BodyInit, { headers: { "Content-Type": img.mime, "Cache-Control": "private, no-cache", "X-Content-Type-Options": "nosniff" } });
});

/** Remplacement (photo recadrée ou nouvelle photo) par le vendeur : champ « file ». */
export const PUT = endpoint<Ctx>(async (req, ctx) => {
  const u = await mustBeSignedIn(req);
  const form = await req.formData().catch(() => null);
  const f = form?.get("file");
  if (!(f instanceof File)) throw new ApiFailure(400, "Fichier manquant", "err.invalid");
  await replaceImage(u, await uuidParam(ctx), f, { w: Number(form?.get("w")) || undefined, h: Number(form?.get("h")) || undefined });
  return ok({ ok: true });
});

export const DELETE = endpoint<Ctx>(async (req, ctx) => {
  await deleteImage(await mustBeSignedIn(req), await uuidParam(ctx));
  return ok({ ok: true });
});
