/**
 * Traitement des photos dans le navigateur avant envoi : rotation, recadrage, réduction à 1600 px et compression
 * (WebP, sinon JPEG). Les photos de téléphone (4 à 12 Mo) deviennent des fichiers de quelques centaines de Ko.
 */
import { fitWithin } from "@/lib/shop-product";

export type Prepared = { blob: Blob; w: number; h: number; url: string };
export type Crop = { x: number; y: number; w: number; h: number } | null;

async function decode(src: Blob): Promise<ImageBitmap | HTMLImageElement> {
  if (typeof createImageBitmap === "function") {
    try { return await createImageBitmap(src, { imageOrientation: "from-image" } as ImageBitmapOptions); } catch { /* repli <img> */ }
  }
  const url = URL.createObjectURL(src);
  try {
    const img = new Image(); img.src = url; await img.decode(); return img;
  } finally { URL.revokeObjectURL(url); }
}

function toBlob(c: HTMLCanvasElement, type: string, q: number): Promise<Blob | null> {
  return new Promise((res) => c.toBlob(res, type, q));
}

/** Prépare une photo : rotation (0/90/180/270), recadrage (en pixels de l'image tournée), réduction et compression. */
export async function preparePhoto(src: Blob, opts: { rotate?: 0 | 90 | 180 | 270; crop?: Crop; max?: number; maxBytes?: number } = {}): Promise<Prepared> {
  const im = await decode(src);
  const W0 = "naturalWidth" in im ? im.naturalWidth : im.width, H0 = "naturalHeight" in im ? im.naturalHeight : im.height;
  const rot = opts.rotate ?? 0, sw = rot % 180 ? H0 : W0, sh = rot % 180 ? W0 : H0;
  // 1. image tournée
  const r = document.createElement("canvas"); r.width = sw; r.height = sh;
  const rc = r.getContext("2d")!;
  rc.translate(sw / 2, sh / 2); rc.rotate((rot * Math.PI) / 180); rc.drawImage(im as CanvasImageSource, -W0 / 2, -H0 / 2);
  // 2. recadrage puis réduction
  const c = opts.crop ?? { x: 0, y: 0, w: sw, h: sh };
  const { w, h } = fitWithin(c.w, c.h, opts.max ?? 1600);
  const out = document.createElement("canvas"); out.width = w; out.height = h;
  const oc = out.getContext("2d")!; oc.fillStyle = "#fff"; oc.fillRect(0, 0, w, h);
  oc.drawImage(r, c.x, c.y, c.w, c.h, 0, 0, w, h);
  const maxBytes = opts.maxBytes ?? 1_100_000;
  let blob: Blob | null = null;
  for (const q of [0.85, 0.75, 0.62, 0.5]) {
    blob = await toBlob(out, "image/webp", q);
    if (!blob || blob.type !== "image/webp") blob = await toBlob(out, "image/jpeg", q);   // Safari ancien : pas d'encodeur WebP
    if (blob && blob.size <= maxBytes) break;
  }
  if (!blob) throw new Error("Impossible de préparer la photo");
  return { blob, w, h, url: URL.createObjectURL(blob) };
}
