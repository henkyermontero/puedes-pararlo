// Night stadium: full stands with moving fans, roofs, floodlights, light boards and real blades of grass.
import * as THREE from 'three';
import { concrete as concreteOf, heightOf, normalMap, tiled } from './materials.js';

const at = (x, y, z = 0) => new THREE.Vector3(x, z, -y);
const FANS = 10; // people on the sheet, calm on the top row and arms up on the bottom row
export const crowd = { time: { value: 0 }, joy: { value: 0.12 } }; // joy 0..1: share of fans with their arms up

function rng(seed) { let s = seed; return () => (s = (s * 16807) % 2147483647) / 2147483647; }
const canvas = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return [c, c.getContext('2d')]; };
const srgb = (c) => { const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t; };

function fanMaterial(sheet) {
  const m = new THREE.MeshLambertMaterial({ map: sheet, alphaTest: 0.4, side: THREE.DoubleSide, emissive: '#ffffff', emissiveMap: sheet, emissiveIntensity: 0.2 }); // lit like everyone else, with a little of the glow from the pitch
  m.onBeforeCompile = (s) => {
    s.uniforms.uTime = crowd.time; s.uniforms.uJoy = crowd.joy;
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 aFan; uniform float uTime, uJoy;')
      .replace('#include <uv_vertex>', `#include <uv_vertex>
        float up = step(1.0 - uJoy, 0.5 + 0.5 * sin(aFan.y * 40.0 + uTime * (0.7 + aFan.z)));
        vMapUv = vec2((aFan.x + uv.x) / ${FANS}.0, (uv.y + 1.0 - up) * 0.5); vEmissiveMapUv = vMapUv;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        transformed.y += abs(sin(uTime * (4.0 + aFan.z * 2.0) + aFan.y * 9.0)) * 0.16 * up;`);
  };
  return m;
}

export function buildStadium(data, sheet) {
  const g = new THREE.Group(), r = rng(11), hw = data.halfWidth, spots = [];
  const concrete = concreteOf('#1c232c'), dark = concreteOf('#10161e');
  const lamps = [], tints = (data.seats ?? ['#b59a12', '#1d5a37', '#8f9a88']).map((c) => new THREE.Color(c).lerp(new THREE.Color('#ffffff'), 0.55));
  // from, to: the front row's ends. out: unit vector away from the pitch. rot: which way the fans look.
  const stand = (from, to, out, rot, rows) => {
    const len = Math.hypot(to[0] - from[0], to[1] - from[1]), ux = (to[0] - from[0]) / len, uy = (to[1] - from[1]) / len;
    const p = (s, d, z) => at(from[0] + ux * s + out[0] * d, from[1] + uy * s + out[1] * d, z);
    const quad = (a, b, c, d, m) => { const q = new THREE.BufferGeometry().setFromPoints([a, b, c, a, c, d]); q.computeVertexNormals(); const u = a.distanceTo(b) / 5, v = a.distanceTo(d) / 5; q.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, u, 0, u, v, 0, 0, u, v, 0, v], 2)); g.add(new THREE.Mesh(q, m)); };
    let depth = 0, high = 1.5;
    for (let tier = 0; tier < 2; tier++) {
      const n = tier ? Math.round(rows * 0.8) : rows, d0 = depth, z0 = high;
      for (let i = 0; i < n; i++) for (let s = 0.4; s < len; s += 0.62) {
        if (s % 13 < 1.1 || r() < 0.07) continue; // stairs and a few empty seats
        spots.push([p(s + (r() - 0.5) * 0.14, d0 + i * 0.85 + 0.4, z0 + i * (tier ? 0.62 : 0.46)), rot]);
      }
      depth = d0 + n * 0.85; high = z0 + n * (tier ? 0.62 : 0.46);
      quad(p(0, d0, z0 - 0.1), p(len, d0, z0 - 0.1), p(len, depth, high - 0.1), p(0, depth, high - 0.1), concrete);
      quad(p(0, d0, tier ? z0 - 2.6 : 0), p(len, d0, tier ? z0 - 2.6 : 0), p(len, d0, z0 + 0.35), p(0, d0, z0 + 0.35), tier ? dark : concrete);
      if (!tier) { depth -= 1.5; high += 3; }
    }
    quad(p(0, depth, 0), p(len, depth, 0), p(len, depth, high + 7), p(0, depth, high + 7), dark);
    quad(p(-2, depth, high + 7), p(len + 2, depth, high + 7), p(len + 2, 5, high + 8.5), p(-2, 5, high + 8.5), dark);
    for (let s = 5; s < len; s += 9) lamps.push(p(s, 5, high + 8.2));
  };
  stand([-14, hw + 9], [62, hw + 9], [0, 1], 0, 13);
  stand([-11, -hw - 7], [-11, hw + 7], [-1, 0], Math.PI / 2, 13);
  if (data.farEnd) { stand([62, -hw - 7], [62, hw + 7], [1, 0], -Math.PI / 2, 15); stand([-14, -hw - 9], [62, -hw - 9], [0, -1], Math.PI, 13); }

  const geo = new THREE.PlaneGeometry(1.2, 2.4); geo.translate(0, 1.0, 0);
  geo.setAttribute('normal', new THREE.Float32BufferAttribute([-0.6, 0.5, 0.62, 0.6, 0.5, 0.62, -0.6, 0.15, 0.78, 0.6, 0.15, 0.78], 3)); // rounded, so light falls across each fan as across a body
  const fans = new THREE.InstancedMesh(geo, fanMaterial(sheet), spots.length), info = new Float32Array(spots.length * 3), o = new THREE.Object3D(), c = new THREE.Color();
  spots.forEach(([p, rot], i) => {
    o.position.copy(p); o.rotation.y = rot + (r() - 0.5) * 0.5; o.scale.setScalar(0.92 + r() * 0.16); o.updateMatrix(); fans.setMatrixAt(i, o.matrix);
    info.set([Math.floor(r() * FANS), r(), r()], i * 3);
    fans.setColorAt(i, c.copy(tints[Math.floor(r() * tints.length)]).multiplyScalar(0.5 + r() * 0.3));
  });
  geo.setAttribute('aFan', new THREE.InstancedBufferAttribute(info, 3)); fans.frustumCulled = false; g.add(fans);

  // Floodlights: lamps along the roof edge with a soft glow around each.
  const [gc, gg] = canvas(128, 128), grad = gg.createRadialGradient(64, 64, 0, 64, 64, 64);
  grad.addColorStop(0, 'rgba(255,255,255,1)'); grad.addColorStop(0.12, 'rgba(235,244,255,.75)'); grad.addColorStop(0.4, 'rgba(170,200,255,.14)'); grad.addColorStop(1, 'rgba(140,180,255,0)');
  gg.fillStyle = grad; gg.fillRect(0, 0, 128, 128);
  const glow = new THREE.SpriteMaterial({ map: srgb(gc), blending: THREE.AdditiveBlending, depthWrite: false, fog: false, toneMapped: false, color: new THREE.Color('#dbe8ff').multiplyScalar(0.5) });
  // Each lamp is a real bank of bulbs, many times brighter than anything it lights. The lens makes the rest of the glow.
  const [lc, lg] = canvas(128, 64); for (let i = 0; i < 6; i++) for (let j = 0; j < 3; j++) { const x = 11 + i * 21, y = 11 + j * 21, b = lg.createRadialGradient(x, y, 0, x, y, 9); b.addColorStop(0, '#ffffff'); b.addColorStop(0.7, '#f1f6ff'); b.addColorStop(1, 'rgba(200,220,255,0)'); lg.fillStyle = b; lg.fillRect(x - 10, y - 10, 20, 20); }
  const bulbs = new THREE.SpriteMaterial({ map: srgb(lc), depthWrite: false, fog: false, color: new THREE.Color('#eaf2ff').multiplyScalar(26) });
  for (const p of lamps) { const s = new THREE.Sprite(glow), b = new THREE.Sprite(bulbs); s.position.copy(p); s.scale.set(9, 6, 1); b.position.copy(p); b.scale.set(3.4, 1.7, 1); g.add(s, b); }
  g.userData.lamps = lamps;

  // Light boards round the pitch. No sponsors: his name and number.
  const [bc, bg] = canvas(1024, 64); bg.fillStyle = '#071a3c'; bg.fillRect(0, 0, 1024, 64); bg.font = '800 54px "Sofia Sans Condensed", sans-serif'; bg.textBaseline = 'middle';
  ['MONTERO 10', 'GOL', 'MONTERO 10', 'GOOOOL'].forEach((w, i) => { bg.fillStyle = i % 2 ? '#0f5a38' : '#071a3c'; bg.fillRect(i * 256, 0, 256, 64); bg.fillStyle = i % 2 ? '#f4dc1f' : '#f3f7ea'; bg.textAlign = 'center'; bg.fillText(w, i * 256 + 128, 35, 236); });
  const board = (len, p, rot) => {
    const t = srgb(bc); t.wrapS = THREE.RepeatWrapping; t.repeat.x = len / 16; t.anisotropy = 8;
    const b = new THREE.Mesh(new THREE.PlaneGeometry(len, 0.95), new THREE.MeshBasicMaterial({ map: t, color: new THREE.Color('#dfe6ef').multiplyScalar(1.9), side: THREE.DoubleSide })); b.position.copy(p); b.rotation.y = rot; g.add(b);
  };
  board(64, at(26, hw + 4.5, 0.5), 0); board(72, at(-6.8, 0, 0.5), Math.PI / 2);
  if (data.farEnd) { board(72, at(58.5, 0, 0.5), -Math.PI / 2); board(64, at(26, -hw - 4.5, 0.5), Math.PI); }
  return g;
}

// A tile of tiny blades, laid over the painted pitch so it holds up close to the camera.
export function grassDetail() {
  const S = 512, [c, g] = canvas(S, S), r = rng(5); g.fillStyle = '#808080'; g.fillRect(0, 0, S, S); g.lineWidth = 1.6;
  for (let i = 0; i < 15000; i++) {
    const x = r() * S, y = r() * S, a = r() * 7, l = 5 + r() * 9, v = Math.floor(70 + r() * 120), dx = Math.cos(a) * l, dy = Math.sin(a) * l; g.strokeStyle = `rgba(${v},${v},${Math.floor(v * 0.8)},.55)`;
    for (const ox of [-S, 0, S]) for (const oy of [-S, 0, S]) if (x + ox > -20 && x + ox < S + 20 && y + oy > -20 && y + oy < S + 20) { g.beginPath(); g.moveTo(x + ox, y + oy); g.lineTo(x + ox + dx, y + oy + dy); g.stroke(); }
  }
  const t = tiled(new THREE.CanvasTexture(c)); t.anisotropy = 16; t.userData.normal = tiled(normalMap(heightOf(c, S), S, S, 3.2)); t.userData.normal.anisotropy = 16; return t;
}

export function buildGrass(x0, x1, y0, y1, count) {
  const blade = [], V = (x, y, z) => blade.push(x, y, z);
  for (const [a, h, ox] of [[0, 0.032, 0], [2.1, 0.026, 0.012], [4.2, 0.029, -0.01]]) { const cx = Math.cos(a), sx = Math.sin(a), w = 0.0026; V(ox - cx * w, 0, -sx * w); V(ox + cx * w, 0, sx * w); V(ox + sx * 0.012, h, cx * 0.012); }
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(blade, 3)); geo.setAttribute('normal', new THREE.Float32BufferAttribute(blade.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
  const m = new THREE.InstancedMesh(geo, new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, roughness: 1, envMapIntensity: 0.8 }), count), r = rng(3), o = new THREE.Object3D(), c = new THREE.Color();
  for (let i = 0; i < count; i++) {
    const x = x0 + (x1 - x0) * r() ** 1.5, y = y0 + (y1 - y0) * r(), line = Math.abs(x) < 0.07 || (Math.abs(x - 5.5) < 0.07 && Math.abs(y) < 9.2);
    o.position.copy(at(x, y, 0)); o.rotation.y = r() * 7; o.scale.setScalar((0.55 + r() * 0.5) * Math.min(1, (x1 - x) / 3.5)); o.updateMatrix(); m.setMatrixAt(i, o.matrix);
    const stripe = Math.floor((x + 5.5) / 5.5) % 2 ? 0.95 : 1.12;
    m.setColorAt(i, line ? c.set('#dfe8d6') : c.setHSL(0.27 + r() * 0.03, 0.46, 0.23 + r() * 0.08).multiplyScalar(stripe));
  }
  m.receiveShadow = true; m.frustumCulled = false; return m;
}
