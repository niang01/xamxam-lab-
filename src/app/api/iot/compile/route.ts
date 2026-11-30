import { z } from "zod";
import { ok, readInput, endpoint, mustBeSignedIn, throttle } from "@/server/api";
import { AVAILABLE_LIBRARIES, compileFor, toolchainStatus } from "@/server/firmware";
import { SIM_BOARDS } from "@/lib/iot/sim-boards";

/** État de la chaîne de compilation du serveur, cartes compilables et bibliothèques disponibles. */
export const GET = endpoint(async (req) => { await mustBeSignedIn(req); return ok({ board: "Arduino Uno (ATmega328P)", boards: SIM_BOARDS.map((b) => ({ key: b.key, name: b.name })), libraries: AVAILABLE_LIBRARIES, ...toolchainStatus() }); });

/** Compilation d'un croquis pour une carte AVR → fichier .hex et table des lignes (le programme n'est jamais exécuté sur le serveur). */
export const POST = endpoint(async (req) => {
  await mustBeSignedIn(req);
  throttle(req, "iot-compile", 20);
  const b = await readInput(req, z.object({ source: z.string().min(1).max(100_000), board: z.string().max(60).default("arduino-uno-r3") }));
  return ok(await compileFor(b.source, b.board));
});
