/** NASA GIBS : requête WMS 1.3.0 (axes latitude, longitude en EPSG:4326), couches connues, image vide signalée. */
import { describe, expect, it } from "vitest";
import sharp from "sharp";
import { GIBS_LAYERS, bboxAround, gibsUrl } from "@/lib/earth/gibs";
import { gibsImage } from "@/server/integrations/gibs";
import { encodePngRgba } from "@/server/png";

describe("NASA GIBS", () => {
  it("emprise : 111,32 km par degré de latitude, longitude corrigée par cos(latitude)", () => {
    const [a, b, c, d] = bboxAround(0, 0, 222.64);
    expect(a).toBeCloseTo(-1, 6); expect(c).toBeCloseTo(1, 6); expect(b).toBeCloseTo(-1, 6); expect(d).toBeCloseTo(1, 6);
    const [, b6, , d6] = bboxAround(60, 10, 111.32); expect(d6 - b6).toBeCloseTo(2, 6);   // cos 60° = 0,5
  });
  it("requête GetMap : couche, ordre lat/lon, date, format ; image plus haute que large près des pôles", () => {
    const L = GIBS_LAYERS[0], u = new URL(gibsUrl(L, 14.79, -16.93, 200, "2026-11-20"));
    expect(u.host).toBe("gibs.earthdata.nasa.gov");
    expect(u.searchParams.get("LAYERS")).toBe("VIIRS_NOAA20_CorrectedReflectance_TrueColor");
    const [a, b, c, d] = u.searchParams.get("BBOX")!.split(",").map(Number);
    expect(a).toBeLessThan(14.79); expect(c).toBeGreaterThan(14.79); expect(b).toBeLessThan(-16.93); expect(d).toBeGreaterThan(-16.93);
    expect(u.searchParams.get("TIME")).toBe("2026-11-20"); expect(u.searchParams.get("CRS")).toBe("EPSG:4326");
    expect(new Set(GIBS_LAYERS.map((l) => l.id)).size).toBe(GIBS_LAYERS.length);
  });
  it("image vide (JPEG noir, PNG transparent) signalée ; image renseignée non signalée ; couche inconnue refusée", async () => {
    const black = new Uint8Array(await sharp({ create: { width: 16, height: 16, channels: 3, background: "#000" } }).jpeg().toBuffer());
    const land = new Uint8Array(await sharp({ create: { width: 16, height: 16, channels: 3, background: "#a08050" } }).jpeg().toBuffer());
    const clear = new Uint8Array(encodePngRgba(4, 4, new Uint8Array(64)));
    const serve = (b: Uint8Array, type: string): typeof fetch => (async () => new Response(b as BodyInit, { status: 200, headers: { "content-type": type } })) as typeof fetch;
    expect((await gibsImage(GIBS_LAYERS[0].id, 14.79, -16.93, 100, "2026-11-20", serve(black, "image/jpeg"))).empty).toBe(true);
    expect((await gibsImage(GIBS_LAYERS[0].id, 14.79, -16.93, 100, "2026-11-20", serve(land, "image/jpeg"))).empty).toBe(false);
    expect((await gibsImage("MODIS_Terra_NDVI_8Day", 14.79, -16.93, 100, "2026-11-20", serve(clear, "image/png"))).empty).toBe(true);
    await expect(gibsImage("Inconnue", 0, 0, 100, "2026-11-20", serve(land, "image/jpeg"))).rejects.toThrow(/inconnue/);
    await expect(gibsImage(GIBS_LAYERS[0].id, 0, 0, 100, "2026-11-20", serve(new TextEncoder().encode("<ServiceException>LayerNotDefined</ServiceException>"), "text/xml"))).rejects.toThrow(/inattendue \(HTTP 200, text\/xml\) LayerNotDefined/);
    // réponse non image passagère : une nouvelle tentative, puis l'image
    let n = 0; const flaky = (async () => (n++ === 0 ? new Response("<html>attente</html>", { status: 200, headers: { "content-type": "text/html" } }) : new Response(land as BodyInit, { status: 200, headers: { "content-type": "image/jpeg" } }))) as typeof fetch;
    expect((await gibsImage(GIBS_LAYERS[0].id, 0, 0, 100, "2026-11-20", flaky)).empty).toBe(false); expect(n).toBe(2);
  });
});
