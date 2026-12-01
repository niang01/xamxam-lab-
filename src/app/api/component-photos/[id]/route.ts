import { ok, endpoint, mustBeSignedIn, uuidParam } from "@/server/api";
import { image, remove } from "@/server/component-photos";

type Ctx = { params: Promise<{ id: string }> };

export const GET = endpoint<Ctx>(async (req, ctx) => {
  const img = await image(await mustBeSignedIn(req), await uuidParam(ctx));
  return new Response(new Uint8Array(img.data) as BodyInit, { headers: { "Content-Type": img.mime, "Cache-Control": "private, no-cache", "X-Content-Type-Options": "nosniff" } });
});

export const DELETE = endpoint<Ctx>(async (req, ctx) => ok(await remove(await mustBeSignedIn(req), await uuidParam(ctx))));
