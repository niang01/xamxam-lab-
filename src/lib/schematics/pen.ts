/** Tracé SVG élémentaire des planches (traits, textes, rectangles, cercles). */
export const S = (n: number) => Math.round(n * 10) / 10;
export const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
export class Pen {
  p: string[] = [];
  line(x1: number, y1: number, x2: number, y2: number, extra = "") { this.p.push(`<line x1="${S(x1)}" y1="${S(y1)}" x2="${S(x2)}" y2="${S(y2)}"${extra}/>`); }
  dash(x1: number, y1: number, x2: number, y2: number) { this.line(x1, y1, x2, y2, ` stroke-dasharray="4 3"`); }
  text(x: number, y: number, s: string, size = 10, anchor = "start", extra = "") { this.p.push(`<text x="${S(x)}" y="${S(y)}" font-size="${size}" text-anchor="${anchor}"${extra}>${esc(s)}</text>`); }
  vtext(x: number, y: number, s: string, size = 8) { this.p.push(`<text x="${S(x)}" y="${S(y)}" font-size="${size}" text-anchor="middle" transform="rotate(-90 ${S(x)} ${S(y)})">${esc(s)}</text>`); }
  raw(s: string) { this.p.push(s); }
  rect(x: number, y: number, w: number, h: number, fill = "white", extra = "") { this.p.push(`<rect x="${S(x)}" y="${S(y)}" width="${S(w)}" height="${S(h)}" fill="${fill}"${extra}/>`); }
  circle(x: number, y: number, r: number, extra = "") { this.p.push(`<circle cx="${S(x)}" cy="${S(y)}" r="${S(r)}" fill="white"${extra}/>`); }
}
