import { ok, endpoint, mustBeAdmin } from "@/server/api";
import { queue } from "@/server/component-photos";

/** File de modération des photos proposées. */
export const GET = endpoint(async (req) => {
  await mustBeAdmin(req);
  const s = new URL(req.url).searchParams.get("statut");
  return ok({ items: await queue(s === "approved" || s === "rejected" ? s : "pending") });
});
