// Surface detail made on the spot, so nothing extra has to download: heights become normal maps, and what a thing is made of becomes a roughness map.
import * as THREE from 'three';

function rng(seed) { let s = seed; return () => (s = (s * 16807) % 2147483647) / 2147483647; }
const pixels = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d', { willReadFrequently: true }); return [c, g, g.createImageData(w, h)]; };
export const tiled = (t, x = 1, y = x) => { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(x, y); t.anisotropy = 8; return t; };
export const asTexture = (c, flipY = true) => { const t = new THREE.CanvasTexture(c); t.flipY = flipY; t.anisotropy = 8; return t; };

// h: heights 0..1, row by row. The slope at each point is the normal.
export function normalMap(h, w, tall, strength, { wrap = true, flipY = true } = {}) {
  const [c, g, img] = pixels(w, tall), at = (x, y) => (wrap ? h[((y + tall) % tall) * w + ((x + w) % w)] : h[Math.min(tall - 1, Math.max(0, y)) * w + Math.min(w - 1, Math.max(0, x))]), up = flipY ? 1 : -1;
  for (let y = 0; y < tall; y++) for (let x = 0; x < w; x++) {
    const dx = (at(x - 1, y) - at(x + 1, y)) * strength, dy = (at(x, y + 1) - at(x, y - 1)) * strength * up, l = 127.5 / Math.hypot(dx, dy, 1), i = (y * w + x) * 4;
    img.data[i] = dx * l + 127.5; img.data[i + 1] = dy * l + 127.5; img.data[i + 2] = l + 127.5; img.data[i + 3] = 255;
  }
  g.putImageData(img, 0, 0); return asTexture(c, flipY);
}
// Roughness lives in the green channel. f(i) gives 0..1 for pixel i.
export function roughnessMap(w, tall, f, flipY = true) {
  const [c, g, img] = pixels(w, tall); for (let i = 0; i < w * tall; i++) { const v = f(i) * 255; img.data[i * 4] = 255; img.data[i * 4 + 1] = v; img.data[i * 4 + 2] = 0; img.data[i * 4 + 3] = 255; }
  g.putImageData(img, 0, 0); return asTexture(c, flipY);
}
// Smooth noise that repeats without a seam.
export function noise(size, cells, octaves, seed) {
  const h = new Float32Array(size * size); let amp = 0.5;
  for (let o = 0; o < octaves; o++, amp /= 2) {
    const n = cells << o, r = rng(seed + o * 7), grid = Float32Array.from({ length: n * n }, r), s = (t) => t * t * (3 - 2 * t);
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) { const u = (x / size) * n, v = (y / size) * n, a = Math.floor(u), b = Math.floor(v), fu = s(u - a), fv = s(v - b), q = (i, j) => grid[((b + j) % n) * n + ((a + i) % n)]; h[y * size + x] += amp * ((q(0, 0) * (1 - fu) + q(1, 0) * fu) * (1 - fv) + (q(0, 1) * (1 - fu) + q(1, 1) * fu) * fv); }
  }
  return h;
}
export const heightOf = (img, size) => { const [c, g] = pixels(size, size); g.drawImage(img, 0, 0, size, size); const d = g.getImageData(0, 0, c.width, c.height).data, h = new Float32Array(size * size); for (let i = 0; i < h.length; i++) h[i] = (d[i * 4] * 0.3 + d[i * 4 + 1] * 0.6 + d[i * 4 + 2] * 0.1) / 255; return h; };

let concrete_; // rough, stained, with small pits
export function concrete(color, side = THREE.DoubleSide) {
  concrete_ ??= (() => { const h = noise(256, 4, 5, 3), r = noise(256, 3, 3, 9); return { normalMap: tiled(normalMap(h, 256, 256, 5)), roughnessMap: tiled(roughnessMap(256, 256, (i) => 0.62 + r[i] * 0.38)) }; })();
  return new THREE.MeshStandardMaterial({ color, side, ...concrete_, normalScale: new THREE.Vector2(0.7, 0.7) });
}
let weave_; // one small square of knitted football shirt
export function weave() {
  return weave_ ??= (() => { const S = 64, h = new Float32Array(S * S); for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) { const u = (x / S) * 8, v = (y / S) * 8, k = Math.floor(v) % 2; h[y * S + x] = 0.5 + 0.25 * Math.cos((u + k * 0.5) * Math.PI * 2) + 0.25 * Math.cos(v * Math.PI * 2); } return tiled(normalMap(h, S, S, 1.4)); })();
}
// Adds the knit on top of a player's own normal map. Rough (cloth) parts get it, skin does not.
export function knit(m, times = 26, amount = 0.32) {
  const before = m.onBeforeCompile; m.customProgramCacheKey = () => `knit${times}${amount}${before}`;
  m.onBeforeCompile = (s, r) => {
    before?.call(m, s, r); s.uniforms.uWeave = { value: weave() };
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform sampler2D uWeave;')
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        { vec2 k = texture2D(uWeave, vNormalMapUv * ${times.toFixed(1)}).xy * 2.0 - 1.0; normal = normalize(normal + (tbn * vec3(k, 0.0)) * ${amount.toFixed(2)} * smoothstep(0.62, 0.8, roughnessFactor)); }`);
  };
  return m;
}
