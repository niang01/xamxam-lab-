import { z } from "zod";
import { ok, readInput, endpoint, mustBeAdmin } from "@/server/api";
import { sql } from "@/server/db";
import { audit } from "@/server/audit";
import { TEST_DOMAIN } from "@/server/test-accounts";

/** Comptes de test (domaine réservé e2e.local) : nombre de comptes et de données créées par les parcours automatisés. */
export const GET = endpoint(async (req) => {
  await mustBeAdmin(req);
  const r = (await sql<{ users: number; listings: number }>(`SELECT (SELECT COUNT(*)::int FROM users WHERE email LIKE '%@${TEST_DOMAIN}') AS users,
    (SELECT COUNT(*)::int FROM market_listings l JOIN users u ON u.id=l.seller_id WHERE u.email LIKE '%@${TEST_DOMAIN}') AS listings`))[0];
  return ok({ domain: TEST_DOMAIN, ...r });
});
/** Purge définitive des comptes de test et de leurs données (confirmation explicite exigée). */
export const DELETE = endpoint(async (req) => {
  const a = await mustBeAdmin(req);
  await readInput(req, z.object({ confirm: z.literal(`PURGER ${TEST_DOMAIN}`) }));
  const gone = await sql<{ id: string }>(`DELETE FROM users WHERE email LIKE '%@${TEST_DOMAIN}' AND is_admin = false RETURNING id`);
  await audit(a.id, "human", "admin.test_accounts.purge", null, { count: gone.length });
  return ok({ deleted: gone.length });
});
