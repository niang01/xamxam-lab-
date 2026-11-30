import { describe, expect, it } from "vitest";
import { existsSync } from "node:fs";
import path from "node:path";
import { workspaces } from "@/lib/workspaces";
import { FILIERES } from "@/lib/library";

describe("Espaces par filière", () => {
  it("chaque filière a un outil spécialisé ou un manque déclaré, et chaque lien mène à une page existante", () => {
    const ws = workspaces();
    expect(ws).toHaveLength(FILIERES.length);
    for (const w of ws) {
      // Soit au moins un outil spécialisé, soit un manque explicitement déclaré (affiché « non disponible »)
      expect(w.tools.some((t) => t.kind !== "library") || !!w.missing, w.key).toBe(true);
      for (const t of w.tools) {
        const route = t.href.split("?")[0];
        const page = route.startsWith("/dimensionnement/") ? "src/app/dimensionnement/[logiciel]/page.tsx" : path.join("src/app", route, "page.tsx");
        expect(existsSync(page), `${w.key} → ${t.href}`).toBe(true);
      }
    }
    expect(ws.find((w) => w.key === "genie_civil")!.tools.map((t) => t.href)).toContain("/lab/batiment");
    expect(ws.find((w) => w.key === "electronique")!.tools.map((t) => t.href)).toContain("/lab/electronics/pcb");
  });
});
