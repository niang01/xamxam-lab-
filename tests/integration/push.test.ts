/**
 * Notifications push : la requête envoyée au service push est interceptée (transport injecté) puis vérifiée par une
 * implémentation indépendante : déchiffrement aes128gcm (RFC 8291) avec la clé privée de l'abonné et contrôle de la
 * signature VAPID ES256 (RFC 8292).
 */
import { beforeAll, describe, expect, it } from "vitest";
import { createDecipheriv, createECDH, createPublicKey, hkdfSync, randomBytes, verify } from "node:crypto";
import { call, register, type Session } from "./helpers";
import * as registerRoute from "@/app/api/auth/register/route";
import * as push from "@/app/api/push/route";
import * as pushTest from "@/app/api/push/test/route";
import { setPushFetchForTests } from "@/server/push";

const b64u = (b: Buffer) => b.toString("base64url");
let s: Session;
const ua = createECDH("prime256v1"); ua.generateKeys();
const auth = randomBytes(16);
const ENDPOINT = "https://fcm.googleapis.com/fcm/send/abonnement-de-test";
const captured: { url: string; headers: Record<string, string>; body: Buffer }[] = [];
let reply = 201;

beforeAll(async () => {
  s = await register(registerRoute.POST as never, "push@test.local", "student");
  setPushFetchForTests((async (url: string, init: RequestInit) => {
    captured.push({ url: String(url), headers: init.headers as Record<string, string>, body: Buffer.from(init.body as Uint8Array) });
    return new Response(null, { status: reply });
  }) as never);
});

/** Déchiffrement RFC 8291 (aes128gcm), écrit indépendamment de la bibliothèque d'envoi. */
function decrypt(body: Buffer): string {
  const salt = body.subarray(0, 16), idlen = body[20], asPub = body.subarray(21, 21 + idlen), ct = body.subarray(21 + idlen);
  const shared = ua.computeSecret(asPub);
  const ikm = Buffer.from(hkdfSync("sha256", shared, auth, Buffer.concat([Buffer.from("WebPush: info\0"), ua.getPublicKey(), asPub]), 32));
  const cek = Buffer.from(hkdfSync("sha256", ikm, salt, Buffer.from("Content-Encoding: aes128gcm\0"), 16));
  const nonce = Buffer.from(hkdfSync("sha256", ikm, salt, Buffer.from("Content-Encoding: nonce\0"), 12));
  const d = createDecipheriv("aes-128-gcm", cek, nonce); d.setAuthTag(ct.subarray(ct.length - 16));
  const plain = Buffer.concat([d.update(ct.subarray(0, ct.length - 16)), d.final()]);
  let end = plain.length - 1; while (plain[end] === 0) end--;   // remplissage : délimiteur 0x02 puis zéros
  expect(plain[end]).toBe(2);
  return plain.subarray(0, end).toString();
}

describe("Notifications push (Web Push)", () => {
  it("abonnement : service push reconnu exigé ; clé VAPID stable", async () => {
    const k1 = (await call(push.GET as never, "GET", "/x", { session: s })).json.publicKey as string;
    expect(Buffer.from(k1, "base64url")).toHaveLength(65);
    expect((await call(push.GET as never, "GET", "/x", { session: s })).json.publicKey).toBe(k1);
    const keys = { p256dh: b64u(ua.getPublicKey()), auth: b64u(auth) };
    expect((await call(push.POST as never, "POST", "/x", { session: s, body: { endpoint: "https://evil.example.com/push", keys } })).status).toBe(400);
    expect((await call(push.POST as never, "POST", "/x", { session: s, body: { endpoint: "http://127.0.0.1:9/x", keys } })).status).toBe(400);
    expect((await call(push.POST as never, "POST", "/x", { session: s, body: { endpoint: ENDPOINT, keys } })).status).toBe(201);
  });
  it("envoi : charge utile chiffrée lisible seulement par l'abonné, signature VAPID valide, statut « accepté »", async () => {
    const r = await call(pushTest.POST as never, "POST", "/x", { session: s });
    expect(r.json).toEqual({ accepted: 1, rejected: 0 });
    const req = captured.at(-1)!;
    expect(req.url).toBe(ENDPOINT);
    expect(req.headers["Content-Encoding"]).toBe("aes128gcm");
    expect(JSON.parse(decrypt(req.body))).toMatchObject({ title: "XAM-XAM LAB", link: "/notifications" });
    // VAPID : « vapid t=<JWT>, k=<clé publique> »
    const m = /^vapid t=([^,]+), k=(.+)$/.exec(req.headers.Authorization)!;
    const [h, p, sig] = m[1].split(".");
    const claims = JSON.parse(Buffer.from(p, "base64url").toString());
    expect(claims.aud).toBe("https://fcm.googleapis.com"); expect(claims.exp * 1000).toBeGreaterThan(Date.now()); expect(claims.sub).toMatch(/^https:\/\//);
    const pub = Buffer.from(m[2], "base64url");
    const key = createPublicKey({ key: { kty: "EC", crv: "P-256", x: b64u(pub.subarray(1, 33)), y: b64u(pub.subarray(33, 65)) }, format: "jwk" });
    expect(verify("sha256", Buffer.from(`${h}.${p}`), { key, dsaEncoding: "ieee-p1363" }, Buffer.from(sig, "base64url"))).toBe(true);
  });
  it("abonnement expiré (410) : retiré ; refus temporaire compté, jamais présenté comme remis", async () => {
    reply = 500;
    expect((await call(pushTest.POST as never, "POST", "/x", { session: s })).json).toEqual({ accepted: 0, rejected: 1 });
    expect(((await call(push.GET as never, "GET", "/x", { session: s })).json.items as { failures: number }[])[0].failures).toBe(1);
    reply = 410;
    expect((await call(pushTest.POST as never, "POST", "/x", { session: s })).json).toEqual({ accepted: 0, rejected: 1 });
    expect((await call(push.GET as never, "GET", "/x", { session: s })).json.items).toEqual([]);
  });
});
