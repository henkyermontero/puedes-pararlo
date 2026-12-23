// Everything you can see: pitch, goal, stands, players and ball.
// Pitch coordinates are metres: X out from the goal line, Y along it, Z up.
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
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
  const white = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.4 });
  const bar = (a, b, r) => {
    const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, a.distanceTo(b), 16), white);
    m.position.copy(a).lerp(b, 0.5);
    m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize());
    m.castShadow = true; g.add(m);
  };
  bar(at(0, -hw), at(0, -hw, h), 0.06); bar(at(0, hw), at(0, hw, h), 0.06);
  bar(at(0, -hw - 0.06, h), at(0, hw + 0.06, h), 0.06);

  // Net as one set of line segments, so the back can bulge when the ball hits it.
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
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const net = new THREE.LineSegments(geo, new THREE.LineBasicMaterial({ color: '#f2f6ee', transparent: true, opacity: 0.42 }));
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
    geo.attributes.position.needsUpdate = true;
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
  const W = 512, H = 256, c = document.createElement('canvas'); c.width = W; c.height = H;
  const g = c.getContext('2d'), img = g.createImageData(W, H), f = (1 + Math.sqrt(5)) / 2, v = new THREE.Vector3();
  const corners = [], faces = [];
  for (const a of [-1, 1]) for (const b of [-f, f]) corners.push([0, a, b], [a, b, 0], [b, 0, a]);
  const P = corners.map((p) => new THREE.Vector3(...p).normalize());
  for (let i = 0; i < 12; i++) for (let j = i + 1; j < 12; j++) for (let k = j + 1; k < 12; k++) if (P[i].dot(P[j]) > 0.4 && P[j].dot(P[k]) > 0.4 && P[i].dot(P[k]) > 0.4) faces.push(P[i].clone().add(P[j]).add(P[k]).normalize());
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    v.setFromSphericalCoords(1, ((y + 0.5) / H) * Math.PI, ((x + 0.5) / W) * Math.PI * 2);
    // Planes that cut the corners off an icosahedron: the nearest plane tells which panel this is.
    const pent = Math.max(...P.map((p) => v.dot(p))) / 0.9393, hexes = faces.map((p) => v.dot(p) / 0.9149).sort((a, b) => b - a);
    const edge = Math.abs(pent - hexes[0]) < 0.012 || (pent < hexes[0] && hexes[0] - hexes[1] < 0.012), i = (y * W + x) * 4;
    const k = pent > hexes[0] ? 26 : edge ? 150 : 244; img.data.set([k, k, k + 3, 255], i);
  }
  g.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}

function pitchMaterial(map, L, W) {
  const m = new THREE.MeshStandardMaterial({ map, roughness: 1, envMapIntensity: 0.2 }), detail = grassDetail();
  m.onBeforeCompile = (s) => {
    s.uniforms.uDetail = { value: detail }; s.uniforms.uSize = { value: new THREE.Vector2(L, W) };
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform sampler2D uDetail; uniform vec2 uSize;')
      .replace('#include <map_fragment>', `#include <map_fragment>
        vec2 g = vMapUv * uSize; float blades = texture2D(uDetail, g / 0.7).g * 0.6 + texture2D(uDetail, g.yx / 2.9).g * 0.4;
        float patch_ = texture2D(uDetail, g / 23.0).g; diffuseColor.rgb *= (0.3 + blades * 1.15) * (0.8 + patch_ * 0.4);`);
  };
  return m;
}

export function buildWorld(scene, renderer, data, crowdSheet) {
  scene.background = new THREE.Color('#060b14');
  scene.fog = new THREE.Fog('#16243a', 60, 260); // floodlit haze
  const pm = new THREE.PMREMGenerator(renderer); scene.environment = pm.fromScene(new RoomEnvironment(), 0.04).texture; scene.environmentIntensity = 0.35;
  scene.add(new THREE.HemisphereLight('#dcebff', '#3d5a2a', 0.8));
  const key = new THREE.DirectionalLight('#f4f7ff', 3.2);
  key.position.copy(at(34, -26, 38)); key.target.position.copy(at(9, 0));
  key.castShadow = true; key.shadow.mapSize.set(2048, 2048);
  Object.assign(key.shadow.camera, { left: -30, right: 30, top: 30, bottom: -30, near: 5, far: 110 });
  key.shadow.normalBias = 0.03;
  const rim = new THREE.DirectionalLight('#cfe2ff', 1.7); rim.position.copy(at(-25, 40, 30));
  scene.add(key, key.target, rim);

  const { t, L, W } = pitchTexture(data.halfWidth, renderer);
  const pitch = new THREE.Mesh(new THREE.PlaneGeometry(L, W), pitchMaterial(t, L, W));
  pitch.rotation.x = -Math.PI / 2; pitch.position.copy(at(L / 2 - 8, 0)); pitch.receiveShadow = true;
  const around = new THREE.Mesh(new THREE.PlaneGeometry(400, 400), new THREE.MeshLambertMaterial({ color: '#22401a' }));
  around.rotation.x = -Math.PI / 2; around.position.y = -0.04;
  scene.add(pitch, around, buildStadium(data, crowdSheet));
  if (data.farEnd) scene.add(buildGrass(-1.2, 8, -5.5, 5.5, 60000));

  const goal = buildGoal(); scene.add(goal.group);
  const ball = new THREE.Mesh(new THREE.SphereGeometry(0.11, 32, 20), new THREE.MeshStandardMaterial({ map: ballTexture(), roughness: 0.4 }));
  ball.castShadow = true; scene.add(ball);
  return { goal, ball };
}
