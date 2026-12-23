// Real footballers: Microsoft Rocketbox models (MIT), a recorded sprint and a recorded right-foot strike (CMU mocap).
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { clone } from 'three/examples/jsm/utils/SkeletonUtils.js';

import { arrived } from './loading.js';
import { heightOf, knit, normalMap, roughnessMap } from './materials.js';

const { clamp, smoothstep } = THREE.MathUtils;
const DIR = `${import.meta.env.BASE_URL}players/`;
const STRIDE = 3.45;       // metres covered by one full running cycle
const HIT = 23 / 30;       // seconds into the kick clip when the foot meets the ball
const image = (src) => new Promise((ok, no) => { const i = new Image(); i.onload = () => { arrived(src); ok(i); }; i.onerror = () => no(new Error(src)); i.src = DIR + src; });
const texture = (img, srgb) => { const t = new THREE.Texture(img); t.flipY = false; t.anisotropy = 8; if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.needsUpdate = true; return t; };

// Fredy's own model, once tools/add_fredy.py has made it. Until then he is the footballer in the Cartagena kit.
const OWN = Object.values(import.meta.glob('../characters/fredy-cartagena/fredy-game.glb', { query: '?url', import: 'default', eager: true }))[0];
let ready;
export function loadPeople() {
  return ready ??= (async () => {
    const loader = new GLTFLoader(), names = ['a', 'b'], model = async (url, name, size) => { const g = await loader.loadAsync(url, (e) => arrived(name, e.loaded / size)); arrived(name); return g; };
    const [own, ga, gb, hair, ...pics] = await Promise.all([OWN && model(OWN, 'fredy', 1.2e6), model(DIR + 'a.glb', 'a.glb', 7.7e5), model(DIR + 'b.glb', 'b.glb', 8.1e5), image('b-hair.webp'),
      ...names.flatMap((n) => ['body.webp', 'kit.webp', 'head.webp', 'body-n.webp', 'head-n.webp'].map((f) => image(`${n}-${f}`)))]);
    const all = Object.fromEntries([ga, gb].map((g, i) => {
      const [body, kit, head, bodyN, headN] = pics.slice(i * 5, i * 5 + 5);
      return [names[i], { scene: g.scene, clips: g.animations, body, kit, bodyN: texture(bodyN), head: texture(head, true), headN: texture(headN), hair: texture(hair, true) }];
    }));
    if (own) { photoLight(own.scene); all.fredy = { scene: own.scene, clips: own.animations }; }
    return all;
  })();
}

// His skin and kit come from photos, with their shadows already in them. Let the photo carry most of the light, and smooth the face so the floodlights don't add a second set.
function photoLight(scene) {
  const v = new THREE.Vector3(), out = new THREE.Vector3();
  scene.traverse((o) => {
    if (!o.isMesh) return;
    const m = o.material, face = /Head|Hair/.test(m.name);
    if (!m.normalMap && !/Hair/.test(m.name)) surface(m, face);
    if (!m.emissiveMap) { m.color.setScalar(0.62); m.emissive.set('#fff'); m.emissiveMap = m.map; m.emissiveIntensity = 0.24; m.map.anisotropy = 8; }
    if (!face) return;
    const n = o.geometry.attributes.normal, p = o.geometry.attributes.position;
    for (let i = 0; i < n.count; i++) {
      const k = 0.85 * smoothstep(p.getY(i), 1.47, 1.55); // the neck keeps its own shape, so it meets the shirt without a line
      v.fromBufferAttribute(n, i); out.set(p.getX(i), p.getY(i) - 1.6, p.getZ(i)).normalize(); v.lerp(out, k).normalize(); n.setXYZ(i, v.x, v.y, v.z);
    }
  });
}

// Folds, seams and features read from his own pictures, and what is cloth, skin or hair from their colours.
function surface(m, face) {
  const S = 512, img = m.map.image, h = heightOf(img, S), d = read(img, S)[1].getImageData(0, 0, S, S).data;
  m.normalMap = normalMap(h, S, S, face ? 0.8 : 1.3, { wrap: false, flipY: false }); m.normalScale.setScalar(face ? 0.35 : 0.6);
  m.roughnessMap = roughnessMap(S, S, (i) => { const r = d[i * 4], g = d[i * 4 + 1], b = d[i * 4 + 2], skin = r > 60 && r > g * 1.18 && g > b * 1.05 && b > r * 0.3; return face ? (r < 70 ? 0.78 : 0.5) : skin ? 0.5 : 0.84; }, false);
  m.roughness = 1; m.metalness = 0; if (!face) knit(m);
}

const read = (img, size) => { const c = document.createElement('canvas'); c.width = c.height = size; const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(img, 0, 0, size, size); return [c, g]; };
const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
function paintKit(who, kit, number, keeper, named = false) {
  const S = 1024, [c, g] = read(who.body, S), px = g.getImageData(0, 0, S, S), d = px.data, m = read(who.kit, S)[1].getImageData(0, 0, S, S).data;
  const cols = [rgb(kit.shirt), rgb(kit.shorts), rgb(kit.socks)];
  for (let i = 0; i < d.length; i += 4) {
    const a = m[i] / 255, b = m[i + 1] / 255, s = m[i + 2] / 255, on = Math.min(1, a + b + s);
    if (on < 0.02) continue;
    const weave = 0.97 + 0.05 * (((i >> 2) ^ (i >> 13)) & 1);
    for (let k = 0; k < 3; k++) d[i + k] = d[i + k] * (1 - on) + (cols[0][k] * a + cols[1][k] * b + cols[2][k] * s) * weave;
  }
  if (keeper) for (let i = 0; i < d.length; i += 4) { // long sleeves and gloves
    const x = ((i >> 2) % S) * 859 / S, y = Math.floor((i >> 2) / S) * 859 / S, edge = Math.min(x, 859 - x);
    if (y < 505 || edge > 252 - Math.max(0, y - 540) * 0.32) continue;
    const c2 = y > 700 ? [244, 220, 31] : y > 682 ? [20, 24, 26] : cols[0]; for (let k = 0; k < 3; k++) d[i + k] = c2[k];
  }
  g.putImageData(px, 0, 0);
  const u = S / 859; g.fillStyle = kit.ink; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.save(); g.translate(430 * u, (named ? 226 : 245) * u); g.rotate(Math.PI); g.font = `800 ${(named ? 150 : 168) * u}px "Sofia Sans Condensed", sans-serif`; g.fillText(number, 0, 0); g.restore();
  if (!keeper) { g.font = `800 ${58 * u}px "Sofia Sans Condensed", sans-serif`; g.fillText(number, 430 * u, 548 * u); }
  const t = new THREE.CanvasTexture(c); t.flipY = false; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  return t;
}

// Fredy in yellow and green, from characters/fredy-cartagena. Coordinates are the body texture's, 859 units wide.
const CARTAGENA = { shirt: '#f2b90f', shorts: '#0d4a2c', socks: '#f2f3ee', ink: '#0d4a2c' };
function dressFredy(tex) {
  const c = tex.image, g = c.getContext('2d'), S = c.width, u = S / 859, px = g.getImageData(0, 0, S, S), d = px.data, green = rgb(CARTAGENA.ink);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const i = (y * S + x) * 4, X = x / u, Y = y / u, side = Math.min(X, 859 - X), sleeve = Y > 262 && Y < 545;
    const shoulder = sleeve && side > 303 && side < 405 && Y > 262 + (side - 303) * 1.2 - 12 && Y < 520 - (side - 303) * 0.93 + 12;
    const collar = ((X - 430) / 47) ** 2 + ((Y - 408) / 37) ** 2 < 1, cuff = sleeve && side > 221 && side < 258, isShirt = d[i] > 200 && d[i + 2] < 60;
    if (cuff || (isShirt && (shoulder || collar))) { d[i] = green[0]; d[i + 1] = green[1]; d[i + 2] = green[2]; }
    else if ((Y > 500 && side < 252 - Math.max(0, Y - 540) * 0.32) || (Y > 176 && Y < 268 && side < 244)) { d[i] *= 0.84; d[i + 1] *= 0.74; d[i + 2] *= 0.63; } // his skin tone
  }
  g.putImageData(px, 0, 0);
  g.fillStyle = CARTAGENA.ink; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.save(); g.translate(430 * u, 322 * u); g.rotate(Math.PI); g.font = `800 ${36 * u}px "Sofia Sans Condensed", sans-serif`; g.fillText('MONTERO', 0, 0); g.restore();
  g.fillStyle = CARTAGENA.shirt; g.font = `800 ${56 * u}px "Sofia Sans Condensed", sans-serif`; g.fillText('10', SHORTS_X * u, 128 * u);
  g.fillStyle = '#f4f4f0'; g.fillRect(TAPE_X[0] * u, 668 * u, TAPE_X[1] * u, 30 * u); // wrist tape
  g.strokeStyle = 'rgba(38,30,28,.72)'; g.lineWidth = 3.2 * u; // tattoo below the left sleeve
  for (let r = 0; r < 4; r++) { g.beginPath(); for (let k = 0; k <= 22; k++) g.lineTo((INK_X + k * 10) * u, (532 + r * 15 + (k % 2 ? 9 : 0)) * u); g.stroke(); }
  tex.needsUpdate = true; return tex;
}
const SHORTS_X = 667, TAPE_X = [0, 215], INK_X = 632;

export function buildPerson(people, number, kitName, kits, model = 'a', hero = false) {
  const own = hero && people.fredy, who = own || people[model], root = new THREE.Group(), kit = hero ? CARTAGENA : kits[kitName], keeper = kitName === 'keeper';
  const body = clone(who.scene), skinOrCloth = own ? null : who.rough ??= (() => { const S = 512, k = read(who.kit, S)[1].getImageData(0, 0, S, S).data; return roughnessMap(S, S, (i) => 0.5 + 0.34 * Math.min(1, (k[i * 4] + k[i * 4 + 1] + k[i * 4 + 2]) / 255), false); })(); body.children.filter((o) => o.name.startsWith('glove')).forEach((o) => body.remove(o));
  const mats = own ? null : {
    body: new THREE.MeshStandardMaterial({ map: hero ? dressFredy(paintKit(who, kit, number, keeper, true)) : paintKit(who, kit, number, keeper), normalMap: who.bodyN, roughnessMap: skinOrCloth, roughness: 1 }),
    head: new THREE.MeshStandardMaterial({ map: hero ? darkHair(who.head) : who.head, normalMap: who.headN, roughness: 0.5 }),
    hair: new THREE.MeshStandardMaterial({ map: who.hair, alphaTest: 0.45, side: THREE.DoubleSide, roughness: 0.7 }),
  };
  if (mats) knit(mats.body);
  body.traverse((o) => { if (o.isMesh) { if (mats) o.material = mats[o.material.name] ?? mats.body; o.castShadow = true; o.receiveShadow = true; o.frustumCulled = false; } });
  root.add(body);
  const mixer = new THREE.AnimationMixer(body);
  const act = Object.fromEntries(who.clips.map((c) => { const a = mixer.clipAction(c); a.play(); a.paused = true; a.setEffectiveWeight(0); return [c.name, a]; }));
  const rest = keeper ? 'ready' : 'idle';
  // run: metres covered so far. u: seconds from his strike. Everything is a function of time, so replays can scrub.
  root.userData.pose = ({ run = 0, speed = 0, u = null, lift = 0, dive = 0, cheer = 0, t = 0 }) => {
    const move = smoothstep(speed, 0.5, 2), fast = smoothstep(speed, 3, 5.5), phase = (((run / STRIDE) % 1) + 1) % 1;
    const kick = u === null ? 0 : smoothstep(u, -0.42, -0.24) * (1 - smoothstep(u, 0.5, 0.78));
    const w = { run: move * fast, jog: move * (1 - fast), [rest]: 1 - move };
    for (const [k, v] of [['lift', clamp(lift, 0, 1)], ['kick', kick], ['cheer', cheer], ['dive', dive]]) { for (const n in w) w[n] *= 1 - v; w[k] = v; }
    for (const n in act) {
      const a = act[n], len = a.getClip().duration; a.enabled = true; a.setEffectiveWeight(w[n] ?? 0);
      a.time = n === 'run' || n === 'jog' ? phase * len : n === 'kick' ? clamp(HIT + (u ?? 0), 0, len - 1e-3) : n === 'idle' || n === 'cheer' ? (t + number * 0.37) % len || 0 : 0;
    }
    mixer.update(0);
  };
  root.userData.pose({});
  return root;
}

function darkHair(tex) {
  const [c, g] = read(tex.image, 1024), px = g.getImageData(0, 0, 1024, 1024), d = px.data;
  for (let i = 0; i < d.length; i += 4) {
    const skin = clamp((d[i] - 95) / 60, 0, 1), eye = (i >> 2) % 1024 > 180 && (i >> 2) / 1048576 > 0.86 ? 1 : 0; // skin warms up, hair and brows go black
    if (!eye) { d[i] *= 0.3 + 0.54 * skin; d[i + 1] *= 0.3 + 0.44 * skin; d[i + 2] *= 0.34 + 0.29 * skin; }
  }
  g.putImageData(px, 0, 0); const t = new THREE.CanvasTexture(c); t.flipY = false; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}

// The keeper's own hands: the model's real hands, from the elbow down, in gloves.
export function buildGloves(people, sleeveColor) {
  return ['L', 'R'].map((side) => {
    const src = people.a.scene.getObjectByName('glove' + side), parts = new THREE.Group(), mesh = [];
    src.traverse((o) => { if (o.isMesh) mesh.push(o); });
    for (const m of mesh) {
      const g = m.geometry.clone().rotateX(Math.PI / 2), p = g.attributes.position, n = g.attributes.normal;
      for (let i = 0; i < p.count; i++) if (p.getY(i) > -0.07) p.setXYZ(i, p.getX(i) * 1.06 + n.getX(i) * 0.007, p.getY(i) + n.getY(i) * 0.005, p.getZ(i) + n.getZ(i) * 0.008); // padding
      const mat = new THREE.MeshPhysicalMaterial({ normalMap: people.a.bodyN, roughness: 0.52, clearcoat: 0.18, clearcoatRoughness: 0.45, side: THREE.DoubleSide }); // latex
      mat.onBeforeCompile = (s) => { // crisp glove, wrist strap and sleeve, whatever the mesh density
        s.uniforms.uSleeve = { value: new THREE.Color(sleeveColor) };
        s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vAt;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvAt = position;');
        s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vAt; uniform vec3 uSleeve;').replace('#include <map_fragment>', `
          if (vAt.y < -0.1) discard; // the sleeve takes over here
          vec3 latex = vec3(0.90, 0.68, 0.015), ink = vec3(0.012, 0.03, 0.02);
          float ribs = step(0.8, fract(vAt.y * 62.0)) * step(0.015, vAt.y) * step(vAt.y, 0.085);
          vec3 c = mix(latex, ink, ribs * 0.85);
          c = mix(c, ink, step(vAt.y, -0.022)); c = mix(c, latex, step(vAt.y, -0.04) * step(-0.052, vAt.y)); c = mix(c, uSleeve, step(vAt.y, -0.075));
          diffuseColor.rgb = c;`);
      };
      const o = new THREE.Mesh(g, mat); o.castShadow = true; parts.add(o);
    }
    return parts;
  });
}
