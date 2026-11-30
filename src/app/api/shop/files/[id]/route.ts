import { ok, endpoint, mustBeSignedIn, uuidParam, ApiFailure } from "@/server/api";
import { sqlOne } from "@/server/db";
import { deleteFile } from "@/server/shop-products";

type Ctx = { params: Promise<{ id: string }> };
/** Vidéo ou fiche technique PDF d'un produit (servie par la plateforme ; lecture partielle pour la vidéo). */
export const GET = endpoint<Ctx>(async (req, ctx) => {
  await mustBeSignedIn(req);
  const f = await sqlOne<{ mime: string; name: string; data: Uint8Array }>("SELECT mime, name, data FROM listing_files WHERE id=$1", [await uuidParam(ctx)]);
  if (!f) throw new ApiFailure(404, "Fichier introuvable", "err.notFound");
  const data = new Uint8Array(f.data), total = data.length;
  const headers: Record<string, string> = { "Content-Type": f.mime, "Accept-Ranges": "bytes", "Cache-Control": "private, max-age=3600", "X-Content-Type-Options": "nosniff",
    "Content-Disposition": `inline; filename*=UTF-8''${encodeURIComponent(f.name)}` };
  const m = /^bytes=(\d*)-(\d*)$/.exec(req.headers.get("range") ?? "");
  if (m && (m[1] || m[2])) {
    const start = m[1] ? Number(m[1]) : Math.max(0, total - Number(m[2])), end = m[1] && m[2] ? Math.min(total - 1, Number(m[2])) : total - 1;
    if (start >= total || start > end) return new Response(null, { status: 416, headers: { "Content-Range": `bytes */${total}` } });
    return new Response(data.slice(start, end + 1) as BodyInit, { status: 206, headers: { ...headers, "Content-Range": `bytes ${start}-${end}/${total}`, "Content-Length": String(end - start + 1) } });
  }
  return new Response(data as BodyInit, { headers: { ...headers, "Content-Length": String(total) } });
});

export const DELETE = endpoint<Ctx>(async (req, ctx) => {
  await deleteFile(await mustBeSignedIn(req), await uuidParam(ctx));
  return ok({ ok: true });
});
