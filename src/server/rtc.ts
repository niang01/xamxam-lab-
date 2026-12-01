/** Signalisation WebRTC (salles de projet ou de séance de cours). Le média circule de pair à pair ; la plateforme ne relaie que la signalisation. */
import { ApiFailure, type User } from "./api";
import { sql, sqlOne } from "./db";

export const PEER_TIMEOUT_S = 20;
/** Salle : colonne de rattachement (projet ou séance) et identifiant. */
export type Room = { col: "project_id" | "session_id"; id: string };
const projectRoom = (id: string): Room => ({ col: "project_id", id });

export async function cleanupRoom(room: Room | string) {
  const r = typeof room === "string" ? projectRoom(room) : room;
  const stale = await sql<{ id: string }>(`DELETE FROM rtc_peers WHERE ${r.col}=$1 AND last_seen < now() - ($2 || ' seconds')::interval RETURNING id`, [r.id, String(PEER_TIMEOUT_S)]);
  if (stale.length) await sql("DELETE FROM rtc_signals WHERE to_peer = ANY($1::uuid[]) OR from_peer = ANY($1::uuid[])", [stale.map((s) => s.id)]);
  await sql(`DELETE FROM rtc_signals WHERE ${r.col}=$1 AND created_at < now() - interval '10 minutes'`, [r.id]);
}

export const peers = (room: Room | string) => { const r = typeof room === "string" ? projectRoom(room) : room; return sql<{ id: string; user_id: string; display_name: string; joined_at: string }>(`SELECT id, user_id, display_name, joined_at FROM rtc_peers WHERE ${r.col}=$1 ORDER BY joined_at`, [r.id]); };

async function myPeer(r: Room, peerId: string, userId: string) {
  if (!(await sqlOne(`SELECT 1 FROM rtc_peers WHERE id=$1 AND ${r.col}=$2 AND user_id=$3`, [peerId, r.id, userId]))) throw new ApiFailure(404, "Participant introuvable (session de réunion expirée)", "rtc.gone");
}
export async function joinRoom(r: Room, u: User & { display_name?: string }) {
  await cleanupRoom(r);
  const name = u.display_name ?? (await sqlOne<{ display_name: string }>("SELECT display_name FROM users WHERE id=$1", [u.id]))?.display_name ?? "—";
  const p = (await sql<{ id: string }>(`INSERT INTO rtc_peers(${r.col}, user_id, display_name) VALUES ($1,$2,$3) RETURNING id`, [r.id, u.id, name]))[0];
  return { peer_id: p.id, peers: (await peers(r)).filter((x) => x.id !== p.id) };
}
export async function pollRoom(r: Room, u: User, peer: string, after: number) {
  await myPeer(r, peer, u.id);
  await sql("UPDATE rtc_peers SET last_seen=now() WHERE id=$1", [peer]);
  await cleanupRoom(r);
  const signals = await sql("SELECT id, from_peer, kind, payload FROM rtc_signals WHERE to_peer=$1 AND id > $2 ORDER BY id LIMIT 200", [peer, after]);
  return { peers: (await peers(r)).filter((x) => x.id !== peer), signals };
}
export async function sendSignal(r: Room, u: User, b: { from: string; to: string; kind: "offer" | "answer" | "ice"; payload: Record<string, unknown> }) {
  if (JSON.stringify(b.payload).length > 64_000) throw new ApiFailure(413, "Message de signalisation trop volumineux", "err.invalid");
  await myPeer(r, b.from, u.id);
  if (!(await sqlOne(`SELECT 1 FROM rtc_peers WHERE id=$1 AND ${r.col}=$2`, [b.to, r.id]))) throw new ApiFailure(404, "Destinataire absent", "rtc.gone");
  await sql(`INSERT INTO rtc_signals(${r.col}, from_peer, to_peer, kind, payload) VALUES ($1,$2,$3,$4,$5)`, [r.id, b.from, b.to, b.kind, JSON.stringify(b.payload)]);
}
export async function leaveRoom(r: Room, u: User, peer: string) {
  await sql(`DELETE FROM rtc_peers WHERE id=$1 AND ${r.col}=$2 AND user_id=$3`, [peer, r.id, u.id]);
  await sql("DELETE FROM rtc_signals WHERE to_peer=$1 OR from_peer=$1", [peer]);
}

/** Serveurs ICE (STUN/TURN) fournis par la configuration : sans eux, les appels ne passent qu'au sein d'un même réseau. */
export function iceServers() {
  const list: { urls: string[]; username?: string; credential?: string }[] = [];
  const stun = (process.env.XX_STUN_URLS ?? "").split(",").map((s) => s.trim()).filter(Boolean);
  if (stun.length) list.push({ urls: stun });
  const turn = (process.env.XX_TURN_URLS ?? "").split(",").map((s) => s.trim()).filter(Boolean);
  if (turn.length && process.env.XX_TURN_USERNAME && process.env.XX_TURN_CREDENTIAL) list.push({ urls: turn, username: process.env.XX_TURN_USERNAME, credential: process.env.XX_TURN_CREDENTIAL });
  return list;
}
