/**
 * Clés d'accès (passkeys, WebAuthn niveau 2) avec @simplewebauthn/server : enregistrement par un utilisateur connecté,
 * connexion sans mot de passe (identifiants découvrables). Vérification de l'utilisateur exigée (UV) : une clé d'accès
 * vaut double authentification. Défis à usage unique, valables 5 minutes. Compteur de signatures contrôlé.
 */
import { generateAuthenticationOptions, generateRegistrationOptions, verifyAuthenticationResponse, verifyRegistrationResponse,
  type AuthenticationResponseJSON, type AuthenticatorTransport, type RegistrationResponseJSON } from "@simplewebauthn/server";
import { isoBase64URL, isoUint8Array } from "@simplewebauthn/server/helpers";
import { ApiFailure, type User } from "./api";
import { sql, sqlOne } from "./db";
import { audit } from "./audit";

const TTL_MS = 5 * 60_000;
/** Origine publique et identifiant de la partie de confiance (RP ID = nom d'hôte, sans port). */
export function relyingParty(req: Request): { origin: string; rpID: string } {
  const configured = process.env.XX_APP_URL || process.env.RENDER_EXTERNAL_URL;
  const origin = configured ? new URL(configured).origin : (req.headers.get("origin") ?? new URL(req.url).origin);
  return { origin, rpID: new URL(origin).hostname };
}
async function saveChallenge(kind: "register" | "login", challenge: string, userId: string | null) {
  await sql("DELETE FROM webauthn_challenges WHERE expires_at < now()");
  return (await sql<{ id: string }>("INSERT INTO webauthn_challenges(user_id, kind, challenge, expires_at) VALUES ($1,$2,$3,$4) RETURNING id", [userId, kind, challenge, new Date(Date.now() + TTL_MS).toISOString()]))[0].id;
}
async function takeChallenge(id: string, kind: "register" | "login", userId: string | null) {
  const c = await sqlOne<{ challenge: string; user_id: string | null; expires_at: string }>("DELETE FROM webauthn_challenges WHERE id=$1 AND kind=$2 RETURNING challenge, user_id, expires_at", [id, kind]);
  if (!c || new Date(c.expires_at).getTime() < Date.now() || (userId && c.user_id !== userId)) throw new ApiFailure(400, "Défi expiré ou inconnu : recommencez", "pk.err.challenge");
  return c.challenge;
}

export async function registrationOptions(u: User & { email?: string; display_name?: string }, req: Request) {
  const { rpID } = relyingParty(req);
  const row = await sqlOne<{ email: string; display_name: string }>("SELECT email, display_name FROM users WHERE id=$1", [u.id]);
  const existing = await sql<{ credential_id: string; transports: string[] }>("SELECT credential_id, transports FROM user_passkeys WHERE user_id=$1", [u.id]);
  const options = await generateRegistrationOptions({
    rpName: "XAM-XAM LAB", rpID, userName: row!.email, userDisplayName: row!.display_name, userID: isoUint8Array.fromUTF8String(u.id),
    attestationType: "none", excludeCredentials: existing.map((c) => ({ id: c.credential_id, transports: c.transports as AuthenticatorTransport[] })),
    authenticatorSelection: { residentKey: "required", userVerification: "required" },
  });
  return { challenge_id: await saveChallenge("register", options.challenge, u.id), options };
}

export async function registerPasskey(u: User, req: Request, challengeId: string, response: RegistrationResponseJSON, name: string) {
  const expectedChallenge = await takeChallenge(challengeId, "register", u.id), { origin, rpID } = relyingParty(req);
  let v;
  try { v = await verifyRegistrationResponse({ response, expectedChallenge, expectedOrigin: origin, expectedRPID: rpID, requireUserVerification: true }); }
  catch (e) { throw new ApiFailure(400, `Clé d'accès refusée : ${(e as Error).message}`, "pk.err.verify"); }
  if (!v.verified || !v.registrationInfo) throw new ApiFailure(400, "Clé d'accès refusée", "pk.err.verify");
  const { credential, credentialDeviceType, credentialBackedUp } = v.registrationInfo;
  const r = (await sql<{ id: string }>(`INSERT INTO user_passkeys(user_id, credential_id, public_key, counter, transports, device_type, backed_up, name) VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING id`,
    [u.id, credential.id, isoBase64URL.fromBuffer(credential.publicKey), credential.counter, credential.transports ?? [], credentialDeviceType, credentialBackedUp, name]))[0];
  await audit(u.id, "human", "account.passkey.add", { kind: "user", id: u.id }, { passkey: r.id });
  return { id: r.id };
}

export async function authenticationOptions(req: Request) {
  const { rpID } = relyingParty(req);
  const options = await generateAuthenticationOptions({ rpID, userVerification: "required" });
  return { challenge_id: await saveChallenge("login", options.challenge, null), options };
}

/** Vérifie l'assertion ; renvoie l'utilisateur à connecter (la route ouvre la session). */
export async function verifyLogin(req: Request, challengeId: string, response: AuthenticationResponseJSON) {
  const expectedChallenge = await takeChallenge(challengeId, "login", null), { origin, rpID } = relyingParty(req);
  const pk = await sqlOne<{ id: string; user_id: string; credential_id: string; public_key: string; counter: string; transports: string[] }>("SELECT * FROM user_passkeys WHERE credential_id=$1", [response.id]);
  if (!pk) throw new ApiFailure(401, "Clé d'accès inconnue sur ce site", "pk.err.unknown");
  let v;
  try {
    v = await verifyAuthenticationResponse({ response, expectedChallenge, expectedOrigin: origin, expectedRPID: rpID, requireUserVerification: true,
      credential: { id: pk.credential_id, publicKey: isoBase64URL.toBuffer(pk.public_key), counter: Number(pk.counter), transports: pk.transports as AuthenticatorTransport[] } });
  } catch (e) { throw new ApiFailure(401, `Clé d'accès refusée : ${(e as Error).message}`, "pk.err.verify"); }
  if (!v.verified) throw new ApiFailure(401, "Clé d'accès refusée", "pk.err.verify");
  await sql("UPDATE user_passkeys SET counter=$2, last_used_at=now() WHERE id=$1", [pk.id, v.authenticationInfo.newCounter]);
  const u = await sqlOne<{ id: string; email: string; status: string; session_version: number }>("SELECT id, email, status, session_version FROM users WHERE id=$1", [pk.user_id]);
  if (!u || u.status !== "active") throw new ApiFailure(403, "Ce compte est désactivé : contactez l'administrateur", "err.disabled");
  await sql("UPDATE users SET last_login_at=now(), failed_logins=0, locked_until=NULL WHERE id=$1", [u.id]);
  await audit(u.id, "human", "account.login.passkey", { kind: "user", id: u.id }, { passkey: pk.id });
  return u;
}

export async function listPasskeys(u: User) {
  return sql("SELECT id, name, device_type, backed_up, created_at, last_used_at FROM user_passkeys WHERE user_id=$1 ORDER BY created_at", [u.id]);
}
export async function deletePasskey(u: User, id: string) {
  const r = await sql("DELETE FROM user_passkeys WHERE id=$1 AND user_id=$2 RETURNING id", [id, u.id]);
  if (!r.length) throw new ApiFailure(404, "Clé d'accès introuvable", "err.notFound");
  await audit(u.id, "human", "account.passkey.remove", { kind: "user", id: u.id }, { passkey: id });
}
