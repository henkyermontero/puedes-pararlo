// How a frame becomes a picture. Everything is drawn in real light values (HDR), then:
//   motion of every pixel -> ambient occlusion and contact shadows -> haze and wet-grass reflections
//   -> temporal anti-aliasing -> motion blur -> bloom -> film tone curve, sharpening and grain.
// The game never waits for any of this: when a device falls behind, slower() takes work away.
import * as THREE from 'three';

// pixels: the most it draws. slices, steps: ambient occlusion. ssr: reflection steps. blur: motion blur samples.
const LEVELS = {
  high: { pixels: 3.2e6, slices: 2, steps: 5, contact: 12, ssr: 16, blur: 10, cubic: 1 },
  mid: { pixels: 1.5e6, slices: 1, steps: 5, contact: 8, ssr: 8, blur: 6, cubic: 1 },
  low: { pixels: 0.75e6, slices: 1, steps: 3, contact: 5, ssr: 0, blur: 0, cubic: 0 },
};
const ORDER = ['high', 'mid', 'low'], MIPS = 5, TILE = 20;
const halton = (i, b) => { let f = 1, r = 0; while (i > 0) { f /= b; r += f * (i % b); i = Math.floor(i / b); } return r; };
const JITTER = Array.from({ length: 8 }, (_, i) => [halton(i + 1, 2) - 0.5, halton(i + 1, 3) - 0.5]);

const HEAD = /* glsl */`precision highp float; precision highp int; precision highp sampler2D;
in vec2 vUv; layout(location = 0) out vec4 o;
#define PI 3.14159265
float luma(vec3 c) { return dot(c, vec3(0.2126, 0.7152, 0.0722)); }
float ign(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }`;
const DEPTH = /* glsl */`uniform sampler2D tDepth; uniform mat4 uInvProj; uniform vec2 uRange;
float zAt(vec2 uv) { return textureLod(tDepth, uv, 0.0).r; }
float lin(float d) { return uRange.x * uRange.y / (uRange.y - d * (uRange.y - uRange.x)); } // metres in front of the camera
vec3 viewAt(vec2 uv, float d) { vec4 p = uInvProj * vec4(vec3(uv, d) * 2.0 - 1.0, 1.0); return p.xyz / p.w; }
vec3 viewAt(vec2 uv) { return viewAt(uv, zAt(uv)); }`;

const SHADERS = {
  // Where was this pixel a frame ago, if only the camera moved?
  camera: /* glsl */`${DEPTH} uniform mat4 uInvVP, uVP, uPrevVP;
  void main() { vec4 w = uInvVP * vec4(vec3(vUv, zAt(vUv)) * 2.0 - 1.0, 1.0); w /= w.w; vec4 a = uVP * w, b = uPrevVP * w; o = vec4(b.w > 0.0 ? (a.xy / a.w - b.xy / b.w) * 0.5 : vec2(0.0), 0.0, 1.0); }`,

  // Ground-truth ambient occlusion (horizon based) in r, and short shadow rays to the key floodlight in g. Half size.
  occlusion: /* glsl */`${DEPTH} uniform mat4 uProj; uniform vec3 uSun; uniform vec2 uTexel; uniform float uFrame; uniform int uSlices, uSteps, uContact;
  const float R = 0.75;
  vec3 normalAt(vec2 uv, vec3 p) {
    vec2 x = vec2(uTexel.x, 0.0), y = vec2(0.0, uTexel.y);
    vec3 l = p - viewAt(uv - x), r = viewAt(uv + x) - p, d = p - viewAt(uv - y), u = viewAt(uv + y) - p;
    return normalize(cross(abs(l.z) < abs(r.z) ? l : r, abs(d.z) < abs(u.z) ? d : u));
  }
  void main() {
    float d = zAt(vUv); if (d >= 1.0) { o = vec4(1.0, 1.0, 0.0, 1.0); return; }
    vec3 p = viewAt(vUv, d), v = normalize(-p), n = normalAt(vUv, p);
    float spin = ign(gl_FragCoord.xy + 5.588238 * uFrame), push = fract(spin * 7.31 + uFrame * 0.618034), seen = 0.0;
    vec2 radius = min(R * 0.5 * vec2(uProj[0][0], uProj[1][1]) / -p.z, vec2(0.22));
    for (int s = 0; s < uSlices; s++) {
      float phi = (float(s) + spin) * PI / float(uSlices); vec3 dir = vec3(cos(phi), sin(phi), 0.0);
      vec3 side = dir - dot(dir, v) * v, axis = normalize(cross(dir, v)), pn = n - axis * dot(n, axis);
      float len = max(length(pn), 1e-4), cn = clamp(dot(pn, v) / len, -1.0, 1.0), g = sign(dot(side, pn)) * acos(cn);
      vec2 low = vec2(cos(g - PI * 0.5), cos(g + PI * 0.5)), h = low; // the horizon on each side
      for (int j = 0; j < uSteps; j++) {
        float k = (float(j) + push) / float(uSteps); k = k * k + 0.01; vec2 off = dir.xy * radius * k;
        for (int e = 0; e < 2; e++) {
          vec3 q = viewAt(vUv + (e == 0 ? -off : off)) - p; float m = length(q), near = clamp(1.0 - m * m / (R * R), 0.0, 1.0);
          float c = mix(low[e], dot(q / max(m, 1e-4), v), near); h[e] = max(h[e], c);
        }
      }
      float a = g + max(-acos(clamp(h.x, -1.0, 1.0)) - g, -PI * 0.5), b = g + min(acos(clamp(h.y, -1.0, 1.0)) - g, PI * 0.5);
      seen += len * 0.25 * ((-cos(2.0 * a - g) + cn + 2.0 * a * sin(g)) + (-cos(2.0 * b - g) + cn + 2.0 * b * sin(g)));
    }
    float lit = 1.0, away = -p.z, reach = 0.4;
    if (away < 35.0 && dot(n, uSun) > 0.0) {
      vec3 start = p + n * (0.008 + away * 0.0012);
      for (int i = 0; i < uContact; i++) {
        float t = (float(i) + push) / float(uContact); vec3 q = start + uSun * reach * t * t; vec4 c = uProj * vec4(q, 1.0); vec2 uv = c.xy / c.w * 0.5 + 0.5;
        if (uv.x < 0.0 || uv.y < 0.0 || uv.x > 1.0 || uv.y > 1.0) break;
        float gap = -q.z - lin(zAt(uv));
        if (gap > 0.006 + away * 0.001 && gap < 0.22) { lit = smoothstep(0.55, 1.0, t); break; }
      }
      lit = mix(lit, 1.0, smoothstep(22.0, 35.0, away));
    }
    o = vec4(mix(clamp(seen / float(uSlices), 0.0, 1.0), 1.0, smoothstep(30.0, 60.0, away)), lit, 0.0, 1.0); // far away the depth is too coarse to trust
  }`,

  // Takes the noise out without crossing edges.
  soften: /* glsl */`${DEPTH} uniform sampler2D tMap; uniform vec2 uTexel;
  void main() {
    float z = lin(zAt(vUv)), sum = 0.0; vec2 got = vec2(0.0);
    for (int y = -2; y < 2; y++) for (int x = -2; x < 2; x++) {
      vec2 uv = vUv + (vec2(x, y) + 0.5) * uTexel; float w = exp(-abs(lin(zAt(uv)) - z) / (0.03 + z * 0.012)) + 1e-4;
      got += textureLod(tMap, uv, 0.0).rg * w; sum += w;
    }
    o = vec4(got / sum, 0.0, 1.0);
  }`,

  // Puts occlusion, damp-grass reflections and the floodlit night air into the picture.
  light: /* glsl */`${DEPTH} uniform sampler2D tScene, tOcc; uniform mat4 uProj, uView, uInvVP; uniform vec3 uEye, uLamps[6], uAir, uGlow; uniform float uFrame, uDamp; uniform int uSsr;
  vec3 worldAt(vec2 uv, float d) { vec4 w = uInvVP * vec4(vec3(uv, d) * 2.0 - 1.0, 1.0); return w.xyz / w.w; }
  void main() {
    float d = zAt(vUv); vec3 c = textureLod(tScene, vUv, 0.0).rgb, w = worldAt(vUv, d), ray = w - uEye; float far = length(ray); vec3 dir = ray / far;
    if (d < 1.0) {
      vec2 occ = textureLod(tOcc, vUv, 0.0).rg; float l = luma(c);
      vec3 k = clamp(c, 0.0, 1.0), ao = max(vec3(occ.r), ((occ.r * (2.0404 * k - 0.3324) + (-4.7951 * k + 0.6417)) * occ.r + (2.7552 * k + 0.6903)) * occ.r); // light bouncing between coloured surfaces
      float glows = smoothstep(1.5, 3.0, l); // lamps and light boards make their own light
      c *= mix(ao * mix(0.5, 1.0, occ.g), vec3(1.0), glows);
      if (uSsr > 0 && w.y < 0.035 && w.y > -0.03 && far < 70.0) { // blades hold a little dew: strongest at a low angle
        float spin = ign(gl_FragCoord.xy + 5.588238 * uFrame), roll = fract(spin * 13.7 + uFrame * 0.618034);
        vec3 n = normalize(vec3((spin - 0.5) * 0.3, 1.0, (roll - 0.5) * 0.3)), r = reflect(dir, n); r.y = abs(r.y) + 0.004;
        float f = uDamp * (0.03 + 0.97 * pow(1.0 - clamp(dot(-dir, n), 0.0, 1.0), 5.0)) * 0.42, t = 0.12; vec3 hit = vec3(0.0); float got = 0.0;
        for (int i = 0; i < uSsr; i++) {
          t *= 1.0 + (0.42 + 0.3 * roll) * 16.0 / float(uSsr); vec3 q = (uView * vec4(w + r * t, 1.0)).xyz; if (q.z > -0.1) break;
          vec4 s = uProj * vec4(q, 1.0); vec2 uv = s.xy / s.w * 0.5 + 0.5; if (uv.x < 0.0 || uv.y < 0.0 || uv.x > 1.0 || uv.y > 1.0) break;
          float e = zAt(uv), gap = -q.z - lin(e);
          if (e < 1.0 && gap > 0.0 && gap < 0.3 + t * 0.35) { vec2 edge = smoothstep(vec2(0.0), vec2(0.08), uv) * smoothstep(vec2(0.0), vec2(0.08), 1.0 - uv); hit = min(textureLod(tScene, uv, 0.0).rgb, 6.0); got = edge.x * edge.y; break; }
        }
        c = mix(c, hit, f * got);
      }
    }
    // Air: thicker near the ground, and lit by each bank of floodlights (light scattered along the way, in closed form).
    float reach = min(far, 260.0), thin = 0.055, h = abs(dir.y) < 1e-4 ? 1e-4 : dir.y;
    float fog = 1.0 - exp(-0.0017 * exp(-uEye.y * thin) * (1.0 - exp(-reach * h * thin)) / (h * thin)); vec3 glow = vec3(0.0);
    for (int i = 0; i < 6; i++) { vec3 q = uEye - uLamps[i]; float b = dot(dir, q), s = 1.0 / sqrt(max(dot(q, q) - b * b, 6.0)); glow += s * (atan((reach + b) * s) - atan(b * s)); }
    c = c * (1.0 - fog) + uAir * fog + uGlow * glow;
    o = vec4(min(c, 200.0), 1.0);
  }`,

  // Eight slightly shifted frames add up to one clean one. Colours that no longer fit are dropped, so nothing leaves a ghost.
  settle: /* glsl */`uniform sampler2D tNow, tPast, tMove, tDepth; uniform vec2 uTexel; uniform float uFresh; uniform int uCubic;
  vec3 enc(vec3 c) { c /= 1.0 + luma(c); return vec3(dot(c, vec3(0.25, 0.5, 0.25)), dot(c, vec3(0.5, 0.0, -0.5)), dot(c, vec3(-0.25, 0.5, -0.25))); }
  vec3 dec(vec3 y) { vec3 c = max(vec3(y.x + y.y - y.z, y.x + y.z, y.x - y.y - y.z), 0.0); return c / max(1.0 - luma(c), 0.004); }
  vec3 past(vec2 uv) { // sharp (Catmull-Rom) reading of the last frame, in five taps
    if (uCubic == 0) return textureLod(tPast, uv, 0.0).rgb;
    vec2 p = uv / uTexel, c = floor(p - 0.5) + 0.5, f = p - c, w0 = f * (-0.5 + f * (1.0 - 0.5 * f)), w1 = 1.0 + f * f * (-2.5 + 1.5 * f), w2 = f * (0.5 + f * (2.0 - 1.5 * f)), w3 = f * f * (-0.5 + 0.5 * f), m = w1 + w2;
    vec2 a = (c - 1.0) * uTexel, b = (c + w2 / m) * uTexel, e = (c + 2.0) * uTexel; vec4 s = vec4(0.0);
    s += vec4(textureLod(tPast, vec2(b.x, a.y), 0.0).rgb, 1.0) * m.x * w0.y; s += vec4(textureLod(tPast, vec2(a.x, b.y), 0.0).rgb, 1.0) * w0.x * m.y;
    s += vec4(textureLod(tPast, b, 0.0).rgb, 1.0) * m.x * m.y; s += vec4(textureLod(tPast, vec2(e.x, b.y), 0.0).rgb, 1.0) * w3.x * m.y; s += vec4(textureLod(tPast, vec2(b.x, e.y), 0.0).rgb, 1.0) * m.x * w3.y;
    return max(s.rgb / s.a, 0.0);
  }
  void main() {
    vec3 now = enc(textureLod(tNow, vUv, 0.0).rgb), a = now, b = now * now; float near = 2.0; vec2 at = vUv;
    for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
      vec2 uv = vUv + vec2(x, y) * uTexel; float z = textureLod(tDepth, uv, 0.0).r; if (z < near) { near = z; at = uv; } // move with whatever is in front
      if (x != 0 || y != 0) { vec3 c = enc(textureLod(tNow, uv, 0.0).rgb); a += c; b += c * c; }
    }
    a /= 9.0; vec3 dev = sqrt(max(b / 9.0 - a * a, 0.0)) * 1.15 + 0.0015; vec2 v = textureLod(tMove, at, 0.0).rg, from = vUv - v;
    if (uFresh > 0.5 || from.x < 0.0 || from.y < 0.0 || from.x > 1.0 || from.y > 1.0) { o = vec4(dec(now), 1.0); return; }
    vec3 old = enc(past(from)) - a, k = abs(old / dev); float m = max(k.x, max(k.y, k.z)); old = a + old / max(m, 1.0);
    o = vec4(dec(mix(old, now, mix(0.09, 0.22, clamp(length(v / uTexel) / 24.0, 0.0, 1.0)))), 1.0);
  }`,

  // Motion blur: fastest movement in each tile, then in its neighbours, then blur along it.
  tile: /* glsl */`uniform sampler2D tMove; uniform vec2 uTexel, uScale; uniform float uMost;
  void main() { vec2 best = vec2(0.0), base = floor(gl_FragCoord.xy) * ${TILE}.0; for (int y = 0; y < 10; y++) for (int x = 0; x < 10; x++) { vec2 v = textureLod(tMove, (base + vec2(x, y) * 2.0 + 1.0) * uTexel, 0.0).rg * uScale; if (dot(v, v) > dot(best, best)) best = v; }
    float l = length(best); o = vec4(best * (l > uMost ? uMost / l : 1.0), 0.0, 1.0); }`,
  around: /* glsl */`uniform sampler2D tMap; uniform vec2 uTexel;
  void main() { vec2 best = vec2(0.0); for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) { vec2 v = textureLod(tMap, vUv + vec2(x, y) * uTexel, 0.0).rg; if (dot(v, v) > dot(best, best)) best = v; } o = vec4(best, 0.0, 1.0); }`,
  blur: /* glsl */`${DEPTH} uniform sampler2D tMap, tMove, tTile; uniform vec2 uTexel, uScale; uniform float uFrame, uMost; uniform int uTaps;
  vec2 cut(vec2 v) { v *= uScale; float l = length(v); return v * (l > uMost ? uMost / l : 1.0); }
  void main() {
    vec3 c = textureLod(tMap, vUv, 0.0).rgb; vec2 most = textureLod(tTile, vUv, 0.0).rg; float len = length(most);
    if (len < 1.0) { o = vec4(c, 1.0); return; }
    float z = lin(zAt(vUv)), own = length(cut(textureLod(tMove, vUv, 0.0).rg)), spin = ign(gl_FragCoord.xy + 5.588238 * uFrame) - 0.5, sum = 1.0;
    for (int i = 0; i < uTaps; i++) {
      float t = ((float(i) + 0.5 + spin) / float(uTaps) - 0.5); vec2 uv = vUv + most * t * uTexel; float r = abs(t) * len, zs = lin(zAt(uv)), vs = length(cut(textureLod(tMove, uv, 0.0).rg));
      float front = clamp(1.0 + (z - zs) / (0.05 * min(z, zs) + 0.02), 0.0, 1.0), back = clamp(1.0 + (zs - z) / (0.05 * min(z, zs) + 0.02), 0.0, 1.0);
      float w = front * clamp(vs * 0.5 - r + 1.0, 0.0, 1.0) + back * clamp(own * 0.5 - r + 1.0, 0.0, 1.0);
      c += textureLod(tMap, uv, 0.0).rgb * w; sum += w;
    }
    o = vec4(c / sum, 1.0);
  }`,

  // Bloom, small to large and back.
  down: /* glsl */`uniform sampler2D tMap; uniform vec2 uTexel; uniform float uFirst;
  vec4 s(float x, float y) { vec3 c = textureLod(tMap, vUv + vec2(x, y) * uTexel, 0.0).rgb; return vec4(c, 1.0) * (uFirst > 0.5 ? 1.0 / (1.0 + luma(c)) : 1.0); }
  void main() { vec4 c = s(0.0, 0.0) * 0.125 + (s(-1.0, -1.0) + s(1.0, -1.0) + s(-1.0, 1.0) + s(1.0, 1.0)) * 0.125 + (s(-2.0, 0.0) + s(2.0, 0.0) + s(0.0, -2.0) + s(0.0, 2.0)) * 0.0625 + (s(-2.0, -2.0) + s(2.0, -2.0) + s(-2.0, 2.0) + s(2.0, 2.0)) * 0.03125; o = vec4(c.rgb / c.a, 1.0); }`,
  up: /* glsl */`uniform sampler2D tMap; uniform vec2 uTexel; uniform float uMix;
  vec3 s(float x, float y) { return textureLod(tMap, vUv + vec2(x, y) * uTexel, 0.0).rgb; }
  void main() { o = vec4((s(0.0, 0.0) * 4.0 + (s(-1.0, 0.0) + s(1.0, 0.0) + s(0.0, -1.0) + s(0.0, 1.0)) * 2.0 + s(-1.0, -1.0) + s(1.0, -1.0) + s(-1.0, 1.0) + s(1.0, 1.0)) / 16.0, uMix); }`,

  // The lens and the film: sharpen, bloom, exposure, ACES curve, a cool-shadow grade, soft corners, fine grain.
  film: /* glsl */`uniform sampler2D tMap, tBloom; uniform vec2 uTexel; uniform float uExposure, uFrame, uSharp;
  vec3 aces(vec3 c) { c = mat3(0.59719, 0.076, 0.0284, 0.35458, 0.90834, 0.13383, 0.04823, 0.01566, 0.83777) * c; c = (c * (c + 0.0245786) - 0.000090537) / (c * (0.983729 * c + 0.4329510) + 0.238081); return clamp(mat3(1.60475, -0.10208, -0.00327, -0.53108, 1.10813, -0.07276, -0.07367, -0.00605, 1.07602) * c, 0.0, 1.0); }
  vec3 small(vec3 c) { return c / (1.0 + luma(c)); }
  void main() {
    vec2 x = vec2(uTexel.x, 0.0), y = vec2(0.0, uTexel.y);
    vec3 c = small(textureLod(tMap, vUv, 0.0).rgb), n = small(textureLod(tMap, vUv + y, 0.0).rgb), s = small(textureLod(tMap, vUv - y, 0.0).rgb), e = small(textureLod(tMap, vUv + x, 0.0).rgb), w = small(textureLod(tMap, vUv - x, 0.0).rgb);
    vec3 lo = min(c, min(min(n, s), min(e, w))), hi = max(c, max(max(n, s), max(e, w))); c = clamp(c + (c * 4.0 - n - s - e - w) * uSharp, lo, hi); c /= max(1.0 - luma(c), 0.004);
    c = mix(c, textureLod(tBloom, vUv, 0.0).rgb, 0.055) * uExposure / 0.6;
    vec2 q = vUv - 0.5; c *= 1.0 - 0.3 * smoothstep(0.12, 0.62, dot(q, q));
    c = aces(c); float l = luma(c); c = mix(vec3(l), c, 1.0); c += vec3(-0.002, 0.0, 0.004) * (1.0 - l) * (1.0 - l);
    c = mix(c * 12.92, 1.055 * pow(max(c, 0.0), vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c));
    float grain = ign(gl_FragCoord.xy + mod(uFrame, 64.0) * 5.588238) - 0.5; o = vec4(c + grain * mix(0.016, 0.004, l), 1.0);
  }`,
};

// Things that move on their own are drawn again as pure movement: this frame's place minus the last one's, bones included.
const MOVER = {
  vertexShader: /* glsl */`#include <common>
  #include <skinning_pars_vertex>
  uniform mat4 uVP, uPrevVP, uPrevModel; uniform highp sampler2D uPrevBones; out vec4 vNow, vOld;
  #ifdef DEFORMS
    in vec3 aPrev;
  #endif
  #ifdef USE_SKINNING
    mat4 oldBone(float i) { int size = textureSize(uPrevBones, 0).x, j = int(i) * 4, x = j % size, y = j / size; return mat4(texelFetch(uPrevBones, ivec2(x, y), 0), texelFetch(uPrevBones, ivec2(x + 1, y), 0), texelFetch(uPrevBones, ivec2(x + 2, y), 0), texelFetch(uPrevBones, ivec2(x + 3, y), 0)); }
  #endif
  void main() {
    vec4 p = vec4(position, 1.0), old = p;
    #ifdef DEFORMS
      old.xyz = aPrev;
    #endif
    #ifdef USE_SKINNING
      vec4 b = bindMatrix * p;
      p = (getBoneMatrix(skinIndex.x) * b * skinWeight.x + getBoneMatrix(skinIndex.y) * b * skinWeight.y + getBoneMatrix(skinIndex.z) * b * skinWeight.z + getBoneMatrix(skinIndex.w) * b * skinWeight.w);
      old = (oldBone(skinIndex.x) * b * skinWeight.x + oldBone(skinIndex.y) * b * skinWeight.y + oldBone(skinIndex.z) * b * skinWeight.z + oldBone(skinIndex.w) * b * skinWeight.w);
    #endif
    #ifndef USE_SKINNING
      p = modelMatrix * p; old = uPrevModel * old;
    #endif
    gl_Position = projectionMatrix * viewMatrix * p; vNow = uVP * p; vOld = uPrevVP * old; // bones already place a player in the world
  }`,
  fragmentShader: /* glsl */`in vec4 vNow, vOld; uniform highp sampler2D tDepth; uniform vec2 uRange;
  float lin(float d) { return uRange.x * uRange.y / (uRange.y - d * (uRange.y - uRange.x)); }
  void main() { float z = lin(gl_FragCoord.z); if (z - lin(texelFetch(tDepth, ivec2(gl_FragCoord.xy), 0).r) > 0.012 + z * 0.002) discard; gl_FragColor = vec4((vNow.xy / vNow.w - vOld.xy / vOld.w) * 0.5, 0.0, 1.0); }`,
};

export const canRender = (renderer) => renderer.extensions.has('EXT_color_buffer_float') || renderer.extensions.has('EXT_color_buffer_half_float');
export const startLevel = () => (matchMedia('(pointer: coarse)').matches ? 'mid' : 'high');

// sun: the light the contact shadows come from. lamps: six places the floodlights hang. overlay: drawn on top, untouched.
export function buildPipeline(renderer, scene, camera, { sun, lamps, overlay = null, calm = false, level = startLevel() }) {
  const good = canRender(renderer); renderer.toneMapping = THREE.NoToneMapping; renderer.info.autoReset = false;
  if (!good) { // very old graphics: draw straight to the screen with the plain haze
    renderer.toneMapping = THREE.ACESFilmicToneMapping; scene.fog = new THREE.Fog('#16243a', 60, 260);
    const ratio = () => Math.min(devicePixelRatio, 1.5);
    return { level: 'plain', cut() {}, slower: () => false, track() {}, resize(w, h) { renderer.setPixelRatio(ratio()); renderer.setSize(w, h, false); }, render() { renderer.autoClear = true; renderer.render(scene, camera); if (overlay) { renderer.autoClear = false; renderer.render(overlay, camera); renderer.autoClear = true; } } };
  }
  const half = { type: THREE.HalfFloatType, depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: false };
  const target = (o = {}) => new THREE.WebGLRenderTarget(1, 1, { ...half, ...o }), nearest = { minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter };
  const depth = new THREE.DepthTexture(1, 1, THREE.UnsignedIntType), base = target({ depthBuffer: true, depthTexture: depth });
  const two = { format: THREE.RGFormat, ...nearest }, move = target(two), tile = target(two), around = target(two), small8 = { type: THREE.UnsignedByteType };
  const occ = target(small8), occ2 = target(small8), lit = target(), blurred = target(); let past = target(), next = target();
  const bloom = Array.from({ length: MIPS }, () => target());

  // Shared values: change one here and every shader sees it.
  const u = Object.fromEntries(['uProj', 'uInvProj', 'uView', 'uVP', 'uInvVP', 'uPrevVP'].map((k) => [k, { value: new THREE.Matrix4() }]));
  Object.assign(u, { uRange: { value: new THREE.Vector2() }, uEye: { value: new THREE.Vector3() }, uSun: { value: new THREE.Vector3() }, uFrame: { value: 0 }, uScale: { value: new THREE.Vector2() }, uMost: { value: 1 }, tDepth: { value: depth }, tMove: { value: move.texture } });
  const mat = (name, own = {}, extra = {}) => new THREE.RawShaderMaterial({ glslVersion: THREE.GLSL3, depthTest: false, depthWrite: false, uniforms: { ...u, ...Object.fromEntries(Object.entries(own).map(([k, v]) => [k, { value: v }])) }, vertexShader: 'in vec3 position; out vec2 vUv; void main() { vUv = position.xy * 0.5 + 0.5; gl_Position = vec4(position.xy, 0.0, 1.0); }', fragmentShader: `${HEAD}\n${SHADERS[name]}`, ...extra });
  const px = () => new THREE.Vector2(), m = {
    camera: mat('camera'), occlusion: mat('occlusion', { uTexel: px(), uSlices: 1, uSteps: 1, uContact: 1 }), soften: mat('soften', { tMap: occ.texture, uTexel: px() }),
    light: mat('light', { tScene: base.texture, tOcc: occ2.texture, uLamps: lamps, uAir: new THREE.Color('#1d2b40'), uGlow: new THREE.Color('#d3e0f5').multiplyScalar(0.016), uDamp: 0.5, uSsr: 0 }),
    settle: mat('settle', { tNow: lit.texture, tPast: null, uTexel: px(), uFresh: 1, uCubic: 1 }), tile: mat('tile', { uTexel: px() }), around: mat('around', { tMap: tile.texture, uTexel: px() }),
    blur: mat('blur', { tMap: null, tTile: around.texture, uTexel: px(), uTaps: 1 }), down: mat('down', { tMap: null, uTexel: px(), uFirst: 0 }),
    up: mat('up', { tMap: null, uTexel: px(), uMix: 0.6 }, { transparent: true, blending: THREE.NormalBlending, premultipliedAlpha: false }), film: mat('film', { tMap: null, tBloom: bloom[0].texture, uTexel: px(), uExposure: 1.18, uSharp: 0.16 }),
  };
  const tri = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3)), quad = new THREE.Mesh(tri, m.film), flat = new THREE.Scene(), flatCam = new THREE.Camera(); quad.frustumCulled = false; flat.add(quad);
  const pass = (material, to) => { quad.material = material; renderer.setRenderTarget(to); renderer.render(flat, flatCam); };

  // ---- Movers ----
  const moving = new THREE.Scene(), movers = []; moving.matrixWorldAutoUpdate = false;
  function track(root, { deforms = false } = {}) {
    root.traverse((src) => {
      if (!src.isMesh) return;
      const material = new THREE.ShaderMaterial({ ...MOVER, side: THREE.DoubleSide, depthTest: false, depthWrite: false, defines: deforms ? { DEFORMS: '' } : {}, uniforms: { uVP: u.uVP, uPrevVP: u.uPrevVP, tDepth: u.tDepth, uRange: u.uRange, uPrevModel: { value: new THREE.Matrix4() }, uPrevBones: { value: null } } });
      const o = src.isSkinnedMesh ? new THREE.SkinnedMesh(src.geometry, material) : new THREE.Mesh(src.geometry, material);
      o.matrixAutoUpdate = false; o.frustumCulled = false; moving.add(o); const it = { src, o, material, seen: false, deforms };
      if (src.isSkinnedMesh) {
        o.bind(src.skeleton, src.bindMatrix); if (!src.skeleton.boneTexture) src.skeleton.computeBoneTexture();
        const { width } = src.skeleton.boneTexture.image; it.bones = new Float32Array(width * width * 4); const t = new THREE.DataTexture(it.bones, width, width, THREE.RGBAFormat, THREE.FloatType); material.uniforms.uPrevBones.value = t; it.tex = t;
      }
      if (deforms) src.geometry.setAttribute('aPrev', new THREE.BufferAttribute(new Float32Array(src.geometry.attributes.position.array.length), 3).setUsage(THREE.DynamicDrawUsage));
      movers.push(it);
    });
  }
  const shown = (o) => { for (; o; o = o.parent) if (!o.visible) return false; return true; };
  const remember = (it) => { // what "last frame" will mean next time
    it.material.uniforms.uPrevModel.value.copy(it.src.matrixWorld);
    if (it.tex) { it.bones.set(it.src.skeleton.boneMatrices.subarray(0, it.bones.length)); it.tex.needsUpdate = true; }
    if (it.deforms) { const { aPrev, position } = it.src.geometry.attributes; aPrev.array.set(position.array); aPrev.needsUpdate = true; }
  };
  const was = new THREE.Vector3(), is = new THREE.Vector3();
  function placeMovers() {
    for (const it of movers) {
      const on = shown(it.src); it.o.visible = on; if (!on) { it.seen = false; continue; }
      it.o.matrixWorld.copy(it.src.matrixWorld);
      if (it.seen && was.setFromMatrixPosition(it.material.uniforms.uPrevModel.value).distanceTo(is.setFromMatrixPosition(it.src.matrixWorld)) > 1.6) it.seen = false; // put somewhere else, not moved there
      if (!it.seen || fresh) remember(it); it.seen = true;
    }
  }

  // ---- Each frame ----
  let now = LEVELS[level], size = [1, 1], W = 1, H = 1, frame = 0, fresh = true, scaleDown = 1, view = [1, 1];
  const proj = new THREE.Matrix4(), vp = new THREE.Matrix4(), inv = new THREE.Matrix4();
  function resize(w = view[0], h = view[1]) {
    view = [w, h]; const ratio = Math.max(0.6, Math.min(devicePixelRatio, 2, Math.sqrt(now.pixels / (w * h))) * scaleDown);
    renderer.setPixelRatio(ratio); renderer.setSize(w, h, false); size = [renderer.domElement.width, renderer.domElement.height]; [W, H] = size;
    const h2 = [Math.max(1, W >> 1), Math.max(1, H >> 1)], th = [Math.ceil(W / TILE), Math.ceil(H / TILE)];
    for (const t of [base, move, lit, past, next, blurred]) t.setSize(W, H); for (const t of [occ, occ2]) t.setSize(...h2); for (const t of [tile, around]) t.setSize(...th);
    bloom.forEach((t, i) => t.setSize(Math.max(1, W >> (i + 1)), Math.max(1, H >> (i + 1))));
    for (const k of ['settle', 'tile', 'blur', 'film']) m[k].uniforms.uTexel.value.set(1 / W, 1 / H); for (const k of ['occlusion', 'soften']) m[k].uniforms.uTexel.value.set(1 / h2[0], 1 / h2[1]); m.around.uniforms.uTexel.value.set(1 / th[0], 1 / th[1]);
    fresh = true;
  }
  function use(name) {
    level = api.level = name; now = LEVELS[name]; const o = m.occlusion.uniforms; o.uSlices.value = now.slices; o.uSteps.value = now.steps; o.uContact.value = now.contact;
    m.light.uniforms.uSsr.value = now.ssr; m.blur.uniforms.uTaps.value = now.blur; m.settle.uniforms.uCubic.value = now.cubic; resize();
  }
  function render(dt = 1 / 60) {
    renderer.info.reset(); renderer.autoClear = true; frame++; u.uFrame.value = frame % 1024; scene.updateMatrixWorld(); camera.updateMatrixWorld();
    proj.copy(camera.projectionMatrix); inv.copy(camera.projectionMatrixInverse); vp.multiplyMatrices(proj, camera.matrixWorldInverse); if (fresh) u.uPrevVP.value.copy(vp); u.uVP.value.copy(vp);
    const [jx, jy] = JITTER[frame % JITTER.length]; camera.projectionMatrix.elements[8] += (2 * jx) / W; camera.projectionMatrix.elements[9] += (2 * jy) / H; camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
    u.uProj.value.copy(camera.projectionMatrix); u.uInvProj.value.copy(camera.projectionMatrixInverse); u.uView.value.copy(camera.matrixWorldInverse); u.uInvVP.value.multiplyMatrices(camera.matrixWorld, camera.projectionMatrixInverse);
    u.uRange.value.set(camera.near, camera.far); u.uEye.value.setFromMatrixPosition(camera.matrixWorld); u.uSun.value.copy(sun).transformDirection(camera.matrixWorldInverse);

    renderer.setRenderTarget(base); renderer.render(scene, camera);
    pass(m.camera, move); placeMovers(); renderer.autoClear = false; renderer.setRenderTarget(move); renderer.render(moving, camera); renderer.autoClear = true; movers.forEach((it) => it.seen && remember(it));
    pass(m.occlusion, occ); pass(m.soften, occ2); pass(m.light, lit);
    m.settle.uniforms.tPast.value = past.texture; m.settle.uniforms.uFresh.value = fresh ? 1 : 0; pass(m.settle, next); [past, next] = [next, past];
    let out = past;
    if (now.blur && !calm && !fresh) { // the shutter is open for half of a 1/60 s frame, whatever the real frame rate
      const k = 0.55 * Math.min(1.5, 1 / 60 / Math.max(dt, 1 / 240)); u.uScale.value.set(W * k, H * k); u.uMost.value = Math.min(TILE * 1.9, Math.max(W, H) * 0.022);
      pass(m.tile, tile); pass(m.around, around); m.blur.uniforms.tMap.value = past.texture; pass(m.blur, blurred); out = blurred;
    }
    const d = m.down.uniforms, up = m.up.uniforms; let from = out, fw = W, fh = H;
    bloom.forEach((t, i) => { d.tMap.value = from.texture; d.uTexel.value.set(1 / fw, 1 / fh); d.uFirst.value = i ? 0 : 1; pass(m.down, t); from = t; fw = t.width; fh = t.height; });
    renderer.autoClear = false; for (let i = MIPS - 1; i > 0; i--) { up.tMap.value = bloom[i].texture; up.uTexel.value.set(1 / bloom[i].width, 1 / bloom[i].height); pass(m.up, bloom[i - 1]); } renderer.autoClear = true;
    m.film.uniforms.tMap.value = out.texture; pass(m.film, null);
    camera.projectionMatrix.copy(proj); camera.projectionMatrixInverse.copy(inv);
    if (overlay) { renderer.autoClear = false; renderer.render(overlay, camera); renderer.autoClear = true; }
    u.uPrevVP.value.copy(vp); fresh = false;
  }
  const api = {
    level, track, resize, render, use, exposure: m.film.uniforms.uExposure, parts: m,
    cut() { fresh = true; }, // a new camera, not a camera move
    slower() { // one step lighter, false when there is nothing left to take away
      const i = ORDER.indexOf(level); if (i < ORDER.length - 1) {
        use(ORDER[i + 1]); scene.traverse((l) => { if (l.shadow?.mapSize.x > 1024) { l.shadow.mapSize.divideScalar(2); l.shadow.map?.dispose(); l.shadow.map = null; } }); return true;
      }
      if (scaleDown < 0.75) return false; scaleDown -= 0.15; resize(); return true;
    },
  };
  use(level); return api;
}
