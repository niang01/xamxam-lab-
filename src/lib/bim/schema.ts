/** Validation d'une maquette de bâtiment enregistrée (API). Unités : mètres. */
import { z } from "zod";
const pt = z.tuple([z.number().finite().min(-1000).max(1000), z.number().finite().min(-1000).max(1000)]);
const id = z.string().min(1).max(24);
export const buildingSchema = z.object({
  name: z.string().trim().min(1).max(120),
  levels: z.array(z.object({ id, name: z.string().max(80), elevation: z.number().min(-50).max(500), height: z.number().positive().max(20) })).min(1).max(50),
  walls: z.array(z.object({ id, level: id, a: pt, b: pt, thickness: z.number().positive().max(3), height: z.number().positive().max(30), name: z.string().max(80).optional() })).max(2000),
  openings: z.array(z.object({ id, wall: id, kind: z.enum(["door", "window"]), offset: z.number().min(0).max(1000), width: z.number().positive().max(20), height: z.number().positive().max(20), sill: z.number().min(0).max(20) })).max(2000),
  slabs: z.array(z.object({ id, level: id, points: z.array(pt).min(3).max(500), thickness: z.number().positive().max(3) })).max(200),
  stairs: z.array(z.object({ id, level: id, x: z.number().finite(), y: z.number().finite(), rot: z.number().min(-360).max(360), width: z.number().positive().max(10), risers: z.number().int().min(2).max(60), going: z.number().positive().max(1) })).max(100),
  roof: z.object({ kind: z.enum(["flat", "gable"]), thickness: z.number().positive().max(2), overhang: z.number().min(0).max(5), pitch: z.number().min(0).max(75) }).nullable(),
});
