/**
 * Notifications push (Web Push) : clés VAPID créées une fois (clé privée chiffrée en base), abonnements des
 * navigateurs, envoi chiffré (aes128gcm, RFC 8291) avec signature VAPID (RFC 8292). Envoi uniquement vers les
 * services push des navigateurs (liste fermée : pas de requête vers une adresse arbitraire). Statut honnête :
 * « accepté par le service push » (code 201), jamais « remis » — l'affichage dépend de l'appareil.
 */
import webpush from "web-push";
import { ApiFailure, type User } from "./api";
import { sql, sqlOne } from "./db";
import { decryptSecret, encryptSecret } from "./security/crypto";
import { outboundFetch } from "./outbound";

const PUSH_HOSTS = /^(fcm\.googleapis\.com|android\.googleapis\.com|updates\.push\.services\.mozilla\.com|web\.push\.apple\.com|[a-z0-9-]+\.notify\.windows\.com)$/;
let pushFetch: typeof fetch = outboundFetch as typeof fetch;
/** Tests : transport HTTP injecté (aucun envoi réel simulé comme réussi par l'application). */
export function setPushFetchForTests(f: typeof fetch) { pushFetch = f; }

export function allowedEndpoint(endpoint: string): boolean {
  try { const u = new URL(endpoint); return u.protocol === "https:" && PUSH_HOSTS.test(u.hostname); } catch { return false; }
}

export async function vapidKeys(): Promise<{ publicKey: string; privateKey: string }> {
  const row = async () => (await sqlOne<{ value: string }>("SELECT value FROM server_keys WHERE name='vapid_keys'"))?.value;
  let v = await row();
  if (!v) {
    const k = webpush.generateVAPIDKeys();
    await sql("INSERT INTO server_keys(name, value) VALUES ('vapid_keys', $1) ON CONFLICT (name) DO NOTHING", [JSON.stringify({ publicKey: k.publicKey, privateKey: encryptSecret(Buffer.from(k.privateKey), "vapid") })]);
    v = await row();
  }
  const j = JSON.parse(v!) as { publicKey: string; privateKey: string };
  return { publicKey: j.publicKey, privateKey: decryptSecret(j.privateKey, "vapid").toString() };
}
function subject() {
  const url = process.env.XX_APP_URL || process.env.RENDER_EXTERNAL_URL;
  return url && url.startsWith("https://") ? new URL(url).origin : "https://xamxam-lab.onrender.com";
}

export async function subscribe(u: User, s: { endpoint: string; keys: { p256dh: string; auth: string } }, ua: string | null) {
  if (!allowedEndpoint(s.endpoint)) throw new ApiFailure(400, "Service push non reconnu", "push.err.endpoint");
  await sql(`INSERT INTO push_subscriptions(user_id, endpoint, p256dh, auth, user_agent) VALUES ($1,$2,$3,$4,$5)
    ON CONFLICT (endpoint) DO UPDATE SET user_id=EXCLUDED.user_id, p256dh=EXCLUDED.p256dh, auth=EXCLUDED.auth, failures=0`, [u.id, s.endpoint, s.keys.p256dh, s.keys.auth, ua?.slice(0, 200) ?? null]);
}
export async function unsubscribe(u: User, endpoint: string) { await sql("DELETE FROM push_subscriptions WHERE user_id=$1 AND endpoint=$2", [u.id, endpoint]); }
export async function mySubscriptions(u: User) { return sql("SELECT id, user_agent, created_at, last_accepted_at, failures FROM push_subscriptions WHERE user_id=$1 ORDER BY created_at", [u.id]); }

/** Envoi à tous les navigateurs abonnés de l'utilisateur : nombre accepté par les services push, nombre refusé. */
export async function sendPush(userId: string, payload: { title: string; body: string | null; link: string | null }) {
  const subs = await sql<{ id: string; endpoint: string; p256dh: string; auth: string }>("SELECT id, endpoint, p256dh, auth FROM push_subscriptions WHERE user_id=$1", [userId]);
  if (!subs.length) return { accepted: 0, rejected: 0 };
  const k = await vapidKeys();
  let accepted = 0, rejected = 0;
  for (const s of subs) {
    if (!allowedEndpoint(s.endpoint)) { rejected++; continue; }
    const d = webpush.generateRequestDetails({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, JSON.stringify(payload),
      { vapidDetails: { subject: subject(), publicKey: k.publicKey, privateKey: k.privateKey }, TTL: 3600, contentEncoding: "aes128gcm" });
    try {
      const r = await pushFetch(d.endpoint, { method: d.method, headers: d.headers as Record<string, string>, body: d.body as unknown as BodyInit, signal: AbortSignal.timeout(10_000) });
      if (r.status === 201 || r.status === 200 || r.status === 202) { accepted++; await sql("UPDATE push_subscriptions SET last_accepted_at=now(), failures=0 WHERE id=$1", [s.id]); }
      else if (r.status === 404 || r.status === 410) { rejected++; await sql("DELETE FROM push_subscriptions WHERE id=$1", [s.id]); }   // abonnement expiré
      else { rejected++; await sql("UPDATE push_subscriptions SET failures=failures+1 WHERE id=$1", [s.id]); }
    } catch { rejected++; await sql("UPDATE push_subscriptions SET failures=failures+1 WHERE id=$1", [s.id]); }
  }
  return { accepted, rejected };
}
