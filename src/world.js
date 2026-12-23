// Everything you can see: pitch, goal, stands, players and ball.
// Pitch coordinates are metres: X out from the goal line, Y along it, Z up.
import * as THREE from 'three';
import { concrete, noise, normalMap, roughnessMap, tiled } from './materials.js';
import { buildGrass, buildStadium, grassDetail } from './stadium.js';

export const at = (x, y, z = 0) => new THREE.Vector3(x, z, -y);

const YELLOW = '#f4dc1f', GREEN = '#0f4a2b', WHITE = '#f4f5ee';

function pitchTexture(halfWidth, renderer) {
  const L = 60, W = halfWidth * 2 + 8, s = 34; // pixels per metre
  const c = document.createElement('canvas');
  c.width = L * s; c.height = W * s;
  const g = c.getContext('2d');
  const px = (x) => (x + 8) * s, py = (y) => (W / 2 - y) * s;
  for (let i = 0; i < L / 5.5; i++) {
    g.fillStyle = i % 2 ? '#3a6a22' : '#2d571c';
    g.fillRect(px(-8 + (i * 5.5) + 2.5), 0, 5.5 * s, c.height);
  }
  g.fillStyle = '#2d571c'; g.fillRect(0, 0, 2.5 * s, c.height);
  for (let i = 0; i < 60000; i++) {
    g.fillStyle = Math.random() > 0.5 ? 'rgba(255,255,170,.05)' : 'rgba(0,30,0,.07)';
    g.fillRect(Math.random() * c.width, Math.random() * c.height, 3, 3);
  }
  g.strokeStyle = '#eef4e6'; g.fillStyle = '#eef4e6'; g.lineWidth = 0.12 * s;
  const box = (d, w) => g.strokeRect(px(0), py(w), d * s, 2 * w * s);
  box(5.5, 9.16); box(16.5, 20.16); box(70, halfWidth);
  g.beginPath(); g.arc(px(11), py(0), 0.15 * s, 0, 7); g.fill();
  const a = Math.acos(5.5 / 9.15);
  g.beginPath(); g.arc(px(11), py(0), 9.15 * s, -a, a); g.stroke();
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = renderer.capabilities.getMaxAnisotropy();
  return { t, L, W };
}

function buildGoal() {
  const g = new THREE.Group(), hw = 3.72, h = 2.5, d = 2;
  const white = new THREE.MeshPhysicalMaterial({ color: '#f4f6f6', roughness: 0.42, clearcoat: 0.7, clearcoatRoughness: 0.16, normalMap: tiled(normalMap(noise(128, 10, 3, 4), 128, 128, 1.2), 1, 6), normalScale: new THREE.Vector2(0.16, 0.16) }); // painted aluminium
  const bar = (a, b, r) => {
    const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, a.distanceTo(b), 16), white);
    m.position.copy(a).lerp(b, 0.5);
    m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize());
    m.castShadow = true; g.add(m);
  };
  bar(at(0, -hw), at(0, -hw, h), 0.06); bar(at(0, hw), at(0, hw, h), 0.06);
  bar(at(0, -hw - 0.06, h), at(0, hw + 0.06, h), 0.06);

  // Net as round cords, one per side of each square, so it takes light and shadow and the back can bulge when the ball hits it.
  const pts = [], cell = 0.16;
  const panel = (nu, nv, f) => {
    for (let i = 0; i <= nu; i++) for (let j = 0; j <= nv; j++) {
      if (i < nu) pts.push(f(i / nu, j / nv), f((i + 1) / nu, j / nv));
      if (j < nv) pts.push(f(i / nu, j / nv), f(i / nu, (j + 1) / nv));
    }
  };
  const nw = Math.round((2 * hw) / cell), nh = Math.round(h / cell), nd = Math.round(d / cell);
  panel(nw, nh, (u, v) => [-d, -hw + 2 * hw * u, h * v]);
  panel(nd, nh, (u, v) => [-d * u, -hw, h * v]);
  panel(nd, nh, (u, v) => [-d * u, hw, h * v]);
  panel(nd, nw, (u, v) => [-d * u, -hw + 2 * hw * v, h]);
  const pos = new Float32Array(pts.length * 3);
  const cord = new THREE.CylinderGeometry(1, 1, 1, 5, 1, true).translate(0, 0.5, 0), geo = new THREE.InstancedBufferGeometry(), ends = new THREE.InstancedInterleavedBuffer(pos, 6);
  geo.index = cord.index; geo.setAttribute('position', cord.attributes.position); geo.setAttribute('normal', cord.attributes.normal); geo.instanceCount = pts.length / 2;
  geo.setAttribute('aFrom', new THREE.InterleavedBufferAttribute(ends, 3, 0)); geo.setAttribute('aTo', new THREE.InterleavedBufferAttribute(ends, 3, 3));
  const nylon = new THREE.MeshStandardMaterial({ color: '#aeb5ae', roughness: 0.6 });
  nylon.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 aFrom, aTo;')
      .replace('#include <beginnormal_vertex>', `vec3 along = normalize(aTo - aFrom), side = normalize(abs(along.y) > 0.9 ? cross(along, vec3(1.0, 0.0, 0.0)) : cross(along, vec3(0.0, 1.0, 0.0))), other = cross(side, along); vec3 objectNormal = side * normal.x + other * normal.z;`)
      .replace('#include <begin_vertex>', `float wide = max(0.0014, 0.00034 * -(modelViewMatrix * vec4(aFrom, 1.0)).z); // never thinner than a pixel, or it would sparkle
        vec3 transformed = mix(aFrom, aTo, position.y) + (side * position.x + other * position.z) * wide;`);
  };
  const net = new THREE.Mesh(geo, nylon); net.name = 'net'; net.receiveShadow = true;
  net.frustumCulled = false; g.add(net);
  let last = -1;
  const bulge = (amount, [bx, by, bz]) => { // back net, or the side net when the ball goes in at a post
    const side = Math.abs(by) > hw - 0.05 ? Math.sign(by) : 0;
    if (amount === last) return; last = amount;
    pts.forEach(([x, y, z], i) => {
      const near = side
        ? (y * side > hw - 0.01 ? Math.exp(-((x - bx) ** 2 + (z - bz) ** 2) / 0.5) * Math.min(1, -x * 3) : 0)
        : Math.exp(-((y - by) ** 2 + (z - bz) ** 2) / 0.5) * Math.min(1, -x / d);
      pos[i * 3] = side ? x : x - near * amount; pos[i * 3 + 1] = z; pos[i * 3 + 2] = -(y + side * near * amount);
    });
    ends.needsUpdate = true;
  };
  bulge(0, [0, 0, 0]);
  return { group: g, bulge };
}

export const KITS = {
  home: { shirt: YELLOW, ink: '#0b2a1a', shorts: GREEN, socks: WHITE, boots: '#e2452f' },
  away: { shirt: WHITE, ink: '#14181a', shorts: WHITE, socks: '#1a1d1f', boots: '#30363a' },
  keeper: { shirt: '#1a8a9a', ink: '#f3f7ea', shorts: '#1a7f8e', socks: '#1a7f8e', boots: '#e2452f' },
};

// The classic ball: 12 dark pentagons, 20 white hexagons, stitched seams.
function ballTexture() {
  const W = 512, H = 256, high = new Float32Array(W * H), dark = new Uint8Array(W * H), grit = noise(128, 32, 2, 8), c = document.createElement('canvas'); c.width = W; c.height = H;
  const g = c.getContext('2d'), img = g.createImageData(W, H), f = (1 + Math.sqrt(5)) / 2, v = new THREE.Vector3();
  const corners = [], faces = [];
  for (const a of [-1, 1]) for (const b of [-f, f]) corners.push([0, a, b], [a, b, 0], [b, 0, a]);
  const P = corners.map((p) => new THREE.Vector3(...p).normalize());
  for (let i = 0; i < 12; i++) for (let j = i + 1; j < 12; j++) for (let k = j + 1; k < 12; k++) if (P[i].dot(P[j]) > 0.4 && P[j].dot(P[k]) > 0.4 && P[i].dot(P[k]) > 0.4) faces.push(P[i].clone().add(P[j]).add(P[k]).normalize());
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    v.setFromSphericalCoords(1, ((y + 0.5) / H) * Math.PI, ((x + 0.5) / W) * Math.PI * 2);
    // Planes that cut the corners off an icosahedron: the nearest plane tells which panel this is.
    let pent = -1, hex = -1, hex2 = -1; for (const p of P) pent = Math.max(pent, v.dot(p) / 0.9393);
    for (const p of faces) { const d = v.dot(p) / 0.9149; if (d > hex) { hex2 = hex; hex = d; } else if (d > hex2) hex2 = d; } // the two nearest
    const edge = Math.abs(pent - hex) < 0.012 || (pent < hex && hex - hex2 < 0.012), i = (y * W + x) * 4;
    const k = pent > hex ? 26 : edge ? 150 : 244, gap = Math.min(Math.abs(pent - hex), pent < hex ? hex - hex2 : 9); img.data[i] = img.data[i + 1] = k; img.data[i + 2] = k + 3; img.data[i + 3] = 255; high[y * W + x] = Math.min(1, gap / 0.03) ** 0.5 + grit[(y % 128) * 128 + (x % 128)] * 0.12; dark[y * W + x] = k < 30 ? 1 : 0;
  }
  g.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  return { map: t, normalMap: normalMap(high, W, H, 2.4), roughnessMap: roughnessMap(W, H, (i) => 0.4 + 0.25 * (1 - Math.min(1, high[i])) - 0.08 * dark[i]) };
}

function pitchMaterial(map, L, W) {
  const m = new THREE.MeshPhysicalMaterial({ map, roughness: 1, envMapIntensity: 0.55, specularIntensity: 0.4 }), detail = grassDetail();
  m.onBeforeCompile = (s) => {
    s.uniforms.uDetail = { value: detail }; s.uniforms.uBlades = { value: detail.userData.normal }; s.uniforms.uSize = { value: new THREE.Vector2(L, W) };
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform sampler2D uDetail, uBlades; uniform vec2 uSize;')
      .replace('#include <map_fragment>', `#include <map_fragment>
        vec2 g = vMapUv * uSize; float blades = texture2D(uDetail, g / 0.7).g * 0.6 + texture2D(uDetail, g.yx / 2.9).g * 0.4;
        float patch_ = texture2D(uDetail, g / 23.0).g; diffuseColor.rgb *= (0.42 + blades * 1.25) * (0.84 + patch_ * 0.4) * vec3(1.06, 0.95, 0.92);`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = clamp(1.0 - blades * 0.3, 0.72, 1.0);') // the tips are smoother than the soil
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        { vec2 a = texture2D(uBlades, g / 0.7).xy * 2.0 - 1.0, b = texture2D(uBlades, g.yx / 2.9).yx * 2.0 - 1.0; float mown = mod(floor((g.x - 2.5) / 5.5), 2.0) * 2.0 - 1.0; vec2 k = a * 0.4 + b * 0.2; // the mower leaves each stripe leaning the other way
          normal = normalize(normal + (viewMatrix * vec4(k.x + mown * 0.035, 0.0, -k.y, 0.0)).xyz); }`);
  };
  return m;
}

// The light all around: this stadium itself, photographed in real light values from the middle of the box. Everything is lit by it and reflects it.
function photographLight(scene, renderer) {
  const pm = new THREE.PMREMGenerator(renderer), rt = pm.fromScene(scene, 0, 0.5, 400, { size: 256, position: at(9, 0, 1.3) });
  scene.environment = rt.texture; scene.environmentIntensity = 0.85; pm.dispose();
}

export function buildWorld(scene, renderer, data, crowdSheet, { fine = true } = {}) {
  scene.background = new THREE.Color('#050a13');
  const sky = new THREE.HemisphereLight('#e4ebf5', '#4d6a34', 0.75), key = new THREE.DirectionalLight('#fff9ee', 3.5), rim = new THREE.DirectionalLight('#dfe9fb', 1.9);
  key.position.copy(at(34, -26, 38)); key.target.position.copy(at(9, 0)); rim.position.copy(at(-25, 40, 30)); rim.target.position.copy(at(9, 0));
  for (const [l, size, soft] of [[key, fine ? 4096 : 2048, 2.2], [rim, fine ? 2048 : 1024, 2.6]]) { // two banks of lights, two shadows, as on a real night pitch
    l.castShadow = true; l.shadow.mapSize.set(size, size); l.shadow.radius = soft; l.shadow.normalBias = 0.025;
    Object.assign(l.shadow.camera, { left: -26, right: 26, top: 26, bottom: -26, near: 5, far: 110 });
  }
  scene.add(sky, key, key.target, rim, rim.target);

  const { t, L, W } = pitchTexture(data.halfWidth, renderer);
  const pitch = new THREE.Mesh(new THREE.PlaneGeometry(L, W), pitchMaterial(t, L, W));
  pitch.rotation.x = -Math.PI / 2; pitch.position.copy(at(L / 2 - 8, 0)); pitch.receiveShadow = true;
  const ground = concrete('#22401a'), around = new THREE.Mesh(new THREE.PlaneGeometry(400, 400), ground); for (const k of ['normalMap', 'roughnessMap']) { ground[k] = ground[k].clone(); ground[k].repeat.set(90, 90); }
  around.rotation.x = -Math.PI / 2; around.position.y = -0.04;
  const stadium = buildStadium(data, crowdSheet); scene.add(pitch, around, stadium);
  photographLight(scene, renderer);
  if (data.farEnd) scene.add(buildGrass(-1.2, 8, -5.5, 5.5, 60000));

  const goal = buildGoal(); scene.add(goal.group);
  const ball = new THREE.Mesh(new THREE.SphereGeometry(0.11, 48, 32), new THREE.MeshPhysicalMaterial({ ...ballTexture(), roughness: 1, normalScale: new THREE.Vector2(0.7, 0.7), clearcoat: 0.35, clearcoatRoughness: 0.28 }));
  ball.castShadow = true; ball.position.y = -1; scene.add(ball); // under the grass until someone brings it on
  const all = stadium.userData.lamps, lamps = Array.from({ length: 6 }, (_, i) => { const some = all.filter((_, j) => Math.floor((j * 6) / all.length) === i); return some.reduce((a, p) => a.add(p), new THREE.Vector3()).divideScalar(some.length || 1); });
  return { goal, ball, sun: key.position.clone().sub(key.target.position).normalize(), lamps };
}
