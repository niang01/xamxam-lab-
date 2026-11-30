/** Clés d'accès (WebAuthn) : authentificateur logiciel (ES256, CBOR) pour tester la vérification réelle côté serveur. */
import { beforeAll, describe, expect, it } from "vitest";
import { createHash, generateKeyPairSync, sign, type KeyObject } from "node:crypto";
import { isoBase64URL, isoCBOR } from "@simplewebauthn/server/helpers";
import { call, register, type Session } from "./helpers";
import * as registerRoute from "@/app/api/auth/register/route";
import * as pkReg from "@/app/api/auth/passkey/register/route";
import * as pkLogin from "@/app/api/auth/passkey/login/route";
import * as mine from "@/app/api/me/passkeys/route";
import * as one from "@/app/api/me/passkeys/[id]/route";
import { sqlOne } from "@/server/db";

const ORIGIN = "http://localhost", RP = "localhost";
const sha = (b: Uint8Array | string) => new Uint8Array(createHash("sha256").update(b).digest());
const b64 = (b: Uint8Array | string) => isoBase64URL.fromBuffer((typeof b === "string" ? new TextEncoder().encode(b) : b) as Uint8Array<ArrayBuffer>);
const cat = (...a: Uint8Array[]) => { const o = new Uint8Array(a.reduce((s, x) => s + x.length, 0)); let i = 0; for (const x of a) { o.set(x, i); i += x.length; } return o; };
const u32 = (n: number) => new Uint8Array([(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255]);
class SoftAuthenticator {
  key = generateKeyPairSync("ec", { namedCurve: "P-256" }); credId = new Uint8Array(Array.from({ length: 32 }, (_, i) => i + 7)); counter = 0;
  cose() { const j = (this.key.publicKey as KeyObject).export({ format: "jwk" }); return isoCBOR.encode(new Map<number, number | Uint8Array>([[1, 2], [3, -7], [-1, 1], [-2, isoBase64URL.toBuffer(j.x!)], [-3, isoBase64URL.toBuffer(j.y!)]])); }
  create(challenge: string, flags = 0x45) {
    const cd = JSON.stringify({ type: "webauthn.create", challenge, origin: ORIGIN, crossOrigin: false });
    const auth = cat(sha(RP), new Uint8Array([flags]), u32(this.counter), new Uint8Array(16), new Uint8Array([0, this.credId.length]), this.credId, this.cose());
    const att = isoCBOR.encode(new Map<string, unknown>([["fmt", "none"], ["attStmt", new Map()], ["authData", auth]]) as never);
    return { id: b64(this.credId), rawId: b64(this.credId), type: "public-key", response: { clientDataJSON: b64(cd), attestationObject: b64(att), transports: ["internal"] }, clientExtensionResults: {} };
  }
  get(challenge: string, userHandle: string, flags = 0x05, origin = ORIGIN) {
    this.counter++;
    const cd = JSON.stringify({ type: "webauthn.get", challenge, origin, crossOrigin: false });
    const auth = cat(sha(RP), new Uint8Array([flags]), u32(this.counter));
    const sig = sign("sha256", cat(auth, sha(cd)), this.key.privateKey);
    return { id: b64(this.credId), rawId: b64(this.credId), type: "public-key", response: { clientDataJSON: b64(cd), authenticatorData: b64(auth), signature: b64(new Uint8Array(sig)), userHandle: b64(userHandle) }, clientExtensionResults: {} };
  }
}

let s: Session, uid = "";
const a = new SoftAuthenticator();
beforeAll(async () => { s = await register(registerRoute.POST as never, "cle-acces@test.local", "student"); uid = (await sqlOne<{ id: string }>("SELECT id FROM users WHERE email=$1", ["cle-acces@test.local"]))!.id; });

describe("Clés d'accès (passkeys)", () => {
  it("enregistrement : attestation vérifiée ; vérification de l'utilisateur exigée ; défi à usage unique", async () => {
    expect((await call(pkReg.GET as never, "GET", "/x", {})).status).toBe(401);
    const o1 = (await call(pkReg.GET as never, "GET", "/x", { session: s })).json as { challenge_id: string; options: { challenge: string; rp: { id: string }; authenticatorSelection: { userVerification: string } } };
    expect(o1.options.rp.id).toBe(RP); expect(o1.options.authenticatorSelection.userVerification).toBe("required");
    // Sans vérification de l'utilisateur (UV absent) : refusé
    expect((await call(pkReg.POST as never, "POST", "/x", { session: s, body: { challenge_id: o1.challenge_id, name: "Test", response: a.create(o1.options.challenge, 0x41) } })).status).toBe(400);
    const o2 = (await call(pkReg.GET as never, "GET", "/x", { session: s })).json as { challenge_id: string; options: { challenge: string } };
    const r = await call(pkReg.POST as never, "POST", "/x", { session: s, body: { challenge_id: o2.challenge_id, name: "Téléphone", response: a.create(o2.options.challenge) } });
    expect(r.status, JSON.stringify(r.json)).toBe(201);
    expect((await call(pkReg.POST as never, "POST", "/x", { session: s, body: { challenge_id: o2.challenge_id, name: "Rejeu", response: a.create(o2.options.challenge) } })).status).toBe(400);
    expect(((await call(mine.GET as never, "GET", "/x", { session: s })).json.items as { name: string }[]).map((x) => x.name)).toEqual(["Téléphone"]);
  });
  it("connexion sans mot de passe : signature vérifiée, session ouverte ; origine, rejeu et UV contrôlés", async () => {
    const opt = async () => (await call(pkLogin.GET as never, "GET", "/x", {})).json as { challenge_id: string; options: { challenge: string; userVerification: string } };
    const o = await opt(); expect(o.options.userVerification).toBe("required");
    const ok = await call(pkLogin.POST as never, "POST", "/x", { body: { challenge_id: o.challenge_id, response: a.get(o.options.challenge, uid) } });
    expect(ok.status, JSON.stringify(ok.json)).toBe(200);
    expect(ok.headers.get("set-cookie")).toMatch(/xx_session|session/i);
    expect((await call(pkLogin.POST as never, "POST", "/x", { body: { challenge_id: o.challenge_id, response: a.get(o.options.challenge, uid) } })).status).toBe(400);   // défi consommé
    const o2 = await opt();
    expect((await call(pkLogin.POST as never, "POST", "/x", { body: { challenge_id: o2.challenge_id, response: a.get(o2.options.challenge, uid, 0x05, "https://site-pirate.example") } })).status).toBe(401);
    const o3 = await opt();
    expect((await call(pkLogin.POST as never, "POST", "/x", { body: { challenge_id: o3.challenge_id, response: a.get(o3.options.challenge, uid, 0x01) } })).status).toBe(401);   // sans UV
    const other = new SoftAuthenticator(); const o4 = await opt();
    expect((await call(pkLogin.POST as never, "POST", "/x", { body: { challenge_id: o4.challenge_id, response: { ...other.get(o4.options.challenge, uid), id: b64(a.credId), rawId: b64(a.credId) } } })).status).toBe(401);   // signature d'une autre clé
  });
  it("suppression : la clé ne permet plus de se connecter", async () => {
    const id = ((await call(mine.GET as never, "GET", "/x", { session: s })).json.items as { id: string }[])[0].id;
    expect((await call(one.DELETE as never, "DELETE", "/x", { session: s, params: { id } })).status).toBe(200);
    const o = (await call(pkLogin.GET as never, "GET", "/x", {})).json as { challenge_id: string; options: { challenge: string } };
    expect((await call(pkLogin.POST as never, "POST", "/x", { body: { challenge_id: o.challenge_id, response: a.get(o.options.challenge, uid) } })).status).toBe(401);
  });
});
