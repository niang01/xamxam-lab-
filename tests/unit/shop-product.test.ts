import { describe, expect, it } from "vitest";
import { gtinValid, barcodeIssue, effectivePrice, discountPercent, fitWithin, normRect, moveItem, sniffMedia, productInput, listingStatusFor } from "@/lib/shop-product";

describe("Fiche produit (règles pures)", () => {
  it("code-barres GS1 : chiffre de contrôle", () => {
    expect(gtinValid("4006381333931")).toBe(true);   // EAN-13
    expect(gtinValid("036000291452")).toBe(true);    // UPC-A
    expect(gtinValid("96385074")).toBe(true);        // EAN-8
    expect(gtinValid("4006381333932")).toBe(false);
    expect(barcodeIssue("CODE128-ABC")).toBeNull();
    expect(barcodeIssue("4006381333932")).toMatch(/contrôle/);
  });
  it("prix effectif : variante > promotion > prix ; remise affichée", () => {
    const p = { price_xof: 1000, promo_price_xof: 800, variants: [{ label: "XL", sku: null, price_xof: 1200, quantity: null }, { label: "S", sku: null, price_xof: null, quantity: 3 }] };
    expect(effectivePrice(p)).toBe(800); expect(effectivePrice(p, "XL")).toBe(1200); expect(effectivePrice(p, "S")).toBe(800);
    expect(effectivePrice({ price_xof: null, promo_price_xof: null })).toBeNull();
    expect(discountPercent(1000, 800)).toBe(20); expect(discountPercent(1000, null)).toBeNull();
  });
  it("validation : promotion inférieure au prix, état du matériel, variantes uniques", () => {
    const ok = { title: "Pompe", category: "equipment", condition: "new", shop_section: "pompes", price_xof: 100 };
    expect(productInput.safeParse(ok).success).toBe(true);
    expect(productInput.safeParse({ ...ok, promo_price_xof: 100 }).success).toBe(false);
    expect(productInput.safeParse({ ...ok, condition: "na" }).success).toBe(false);
    expect(productInput.safeParse({ ...ok, variants: [{ label: "A" }, { label: "a" }] }).success).toBe(false);
    expect(listingStatusFor("unavailable")).toBe("published"); expect(listingStatusFor("archived")).toBe("draft");
  });
  it("photos : réduction, recadrage, ordre", () => {
    expect(fitWithin(4000, 3000, 1600)).toEqual({ w: 1600, h: 1200 }); expect(fitWithin(800, 600, 1600)).toEqual({ w: 800, h: 600 });
    expect(normRect(100, 80, 20, 10, 90, 200)).toEqual({ x: 20, y: 10, w: 70, h: 70 }); expect(normRect(0, 0, 3, 3, 100, 100)).toBeNull();
    expect(moveItem(["a", "b", "c"], 2, 0)).toEqual(["c", "a", "b"]);
  });
  it("type reconnu par signature", () => {
    expect(sniffMedia(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0, 0, 0, 0, 0, 0, 0, 0]))).toBe("image/png");
    expect(sniffMedia(new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0, 0, 0, 0, 0, 0]))).toBe("application/pdf");
    expect(sniffMedia(new Uint8Array([0x47, 0x49, 0x46, 0x38, 0x39, 0x61, 0, 0, 0, 0, 0, 0]))).toBeNull();
  });
});
