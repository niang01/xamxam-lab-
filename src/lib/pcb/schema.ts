/** Validation d'une carte de circuit imprimé enregistrée (API). */
import { z } from "zod";
const pt = z.tuple([z.number().finite(), z.number().finite()]);
export const boardSchema = z.object({
  width: z.number().min(5).max(500), height: z.number().min(5).max(500),
  components: z.array(z.object({ ref: z.string().max(16), footprint: z.string().max(40), x: z.number().finite(), y: z.number().finite(), rot: z.union([z.literal(0), z.literal(90), z.literal(180), z.literal(270)]), value: z.string().max(200).optional() })).max(300),
  nets: z.array(z.object({ name: z.string().max(40), pads: z.array(z.string().max(24)).max(200) })).max(500),
  tracks: z.array(z.object({ net: z.string().max(40), layer: z.enum(["F.Cu", "B.Cu"]), width: z.number().positive().max(10), points: z.array(pt).min(2).max(200) })).max(3000),
  vias: z.array(z.object({ net: z.string().max(40), x: z.number().finite(), y: z.number().finite(), diameter: z.number().positive().max(5), drill: z.number().positive().max(4) })).max(2000),
  zones: z.array(z.object({ net: z.string().max(40), layer: z.enum(["F.Cu", "B.Cu"]), clearance: z.number().min(0.05).max(5).optional(), cell: z.number().min(0.05).max(1).optional() })).max(8).optional(),
  rules: z.object({ clearance: z.number().min(0.05).max(5), trackMin: z.number().min(0.05).max(5), drillMin: z.number().min(0.1).max(5), edgeClearance: z.number().min(0).max(10) }),
});
