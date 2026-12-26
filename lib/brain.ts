/** Procedural brain: two folded hemispheres, a cerebellum and a stem. No downloaded model. */
const smooth = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
export const fold = (x: number, y: number, z: number, side: number) => {
  const a = Math.sin(4.9 * z + 2.4 * Math.sin(3.2 * y + 1.4 * x) + side * 0.7), b = Math.sin(5.2 * y + 2.2 * Math.sin(2.9 * z + 1.2) + 1.5 * x);
  return smooth(0.05, 0.42, Math.abs(a * 0.62 + b * 0.62));
};
export function brainPoints(count: number): { position: Float32Array; ridge: Float32Array } {
  let s = 7; const rnd = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
  const position = new Float32Array(count * 3), ridge = new Float32Array(count); let i = 0;
  while (i < count) {
    const u = rnd() * 2 - 1, th = rnd() * Math.PI * 2, q = Math.sqrt(1 - u * u); let x = q * Math.cos(th), y = u, z = q * Math.sin(th), f: number;
    const pick = i / count;
    if (pick < 0.87) {
      const side = x < 0 ? -1 : 1; f = fold(Math.abs(x), y, z, side); if (rnd() > 0.03 + 0.97 * f) continue;
      const r = 0.86 + 0.14 * f, bottom = y < -0.25 ? 0.72 : 1, temple = 1 + 0.16 * Math.exp(-((y + 0.35) ** 2) * 9 - ((z - 0.25) ** 2) * 5);
      x = side * (0.045 + Math.abs(x) * 0.7 * r * temple); y = y * 0.74 * r * bottom + 0.1; z = z * 1.0 * r;
    } else if (pick < 0.97) { f = smooth(0, 0.6, Math.abs(Math.sin(y * 17))); if (rnd() > 0.2 + 0.8 * f) continue; x *= 0.46; y = y * 0.24 - 0.52; z = z * 0.32 - 0.6; }
    else { f = 0.5; x *= 0.1; y = -0.72 + u * 0.26; z = z * 0.1 - 0.24; }
    position.set([x, y, z], i * 3); ridge[i] = f; i++;
  }
  return { position, ridge };
}
/** Outline of one axial slice, used for the still SVG. */
export function slicePath(side: 1 | -1, scale: number): string {
  const pts: string[] = [];
  for (let k = 0; k <= 120; k++) { const t = -Math.PI / 2 + (k / 120) * Math.PI, x = Math.cos(t), z = Math.sin(t), r = (0.93 + 0.07 * fold(x, 0.12, z, side)) * scale; pts.push(`${(side * (4 + x * 74 * r)).toFixed(1)},${(z * 98 * r).toFixed(1)}`); }
  return `M${pts.join("L")}Z`;
}
