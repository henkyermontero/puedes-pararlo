import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { arrived, whileLoading } from './loading.js';
import { buildPlay } from './play.js';
import { loadPeople } from './people.js';
import { buildPipeline, startLevel } from './render.js';
import { pick } from './replays.js';
import { crowd } from './stadium.js';
import { at, buildWorld } from './world.js';

const params = new URLSearchParams(location.search);
const { n: which, lang, words, data, text, film = false } = pick(params);
const side = data.side ?? 1; // which way the shot goes across the pitch
const $ = (id) => document.getElementById(id);
document.documentElement.lang = lang; document.title = words.of(text[0]); document.body.dataset.goal = which;
document.querySelector('h1').textContent = text[0]; $('about').textContent = words.loading; $('error').textContent = words.no3d;
$('another').textContent = words.another; $('another').href = `${import.meta.env.VITE_REPLAY}?goal=any&lang=${lang}`; $('game').textContent = words.game; $('game').href = `${import.meta.env.VITE_GAME}?lang=${lang}`;
$('scene').setAttribute('aria-label', words.scene); $('controls').setAttribute('aria-label', words.controls); document.querySelector('.cams').setAttribute('aria-label', words.camera); $('seek').setAttribute('aria-label', words.time);
document.querySelectorAll('[data-cam]').forEach((b, i) => { b.textContent = words.cams[i]; }); $('speed').setAttribute('aria-label', `${words.speed}: ${words.speeds[0]}`);
const canvas = $('scene');
whileLoading((part) => document.body.style.setProperty('--done', part));
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const lerp = THREE.MathUtils.lerp, clamp = THREE.MathUtils.clamp;

let renderer;
try {
  renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', preserveDrawingBuffer: film });
} catch (e) {
  $('error').hidden = false; $('controls').hidden = true;
  throw e;
}
renderer.shadowMap.enabled = true;

// Everything loads at once. The stadium needs only the crowd, so it is built and drawn while the players are still on their way.
const font = document.fonts.load('800 150px "Sofia Sans Condensed"').catch(() => {}), coming = Promise.all([loadPeople(), font]); // shirt numbers use the font
coming.catch(() => {}); // reported below
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(40, 1, 0.3, 400);
const failed = (e) => {
  $('error').textContent = words.broken; $('error').hidden = false; $('about').textContent = text[1]; $('controls').hidden = true; throw e;
};
const sheet = await new THREE.TextureLoader().loadAsync(`${import.meta.env.BASE_URL}players/crowd.webp`).catch(failed); arrived('crowd.webp');
sheet.colorSpace = THREE.SRGBColorSpace;
const level = ['high', 'mid', 'low'].find((l) => l === params.get('level')) ?? startLevel(), { goal, ball, sun, lamps } = buildWorld(scene, renderer, data, sheet, { fine: level === 'high' });
const pipe = buildPipeline(renderer, scene, camera, { sun, lamps, calm, level });

camera.position.copy(at(...data.tvPos)); camera.lookAt(at(9, 0, 1)); camera.fov = 16; camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix();
pipe.resize(innerWidth, innerHeight); pipe.render();
const [people] = await coming.catch(failed);
const { byId, pathAt, rowAt, placeAll } = buildPlay(scene, data, { goal, ball, people, hero: !film }); // Fredy's own model, except in the films already made

for (const p of Object.values(byId)) pipe.track(p.mesh);
pipe.track(ball);

// ---- Cameras ----
// Each view returns where to stand, what to look at, and a vertical field of view.
const eyeOf = (id, t) => pathAt(byId[id].path, t);
const wide = (v) => { // keep the same horizontal coverage on tall phone screens
  const a = camera.aspect; return a >= 1.2 ? v : clamp(2 * Math.atan((Math.tan((v * Math.PI) / 360) * 1.2) / a) * (180 / Math.PI), v, 82);
};
const views = {
  tv(t) { // the broadcast camera, recovered from the pitch markings
    if (!data.tv) { // no camera to recover for this goal: stand where the TV does and follow him, then the ball
      const [x, y] = eyeOf('F', Math.min(t, data.shot)), by = rowAt(data.ball, Math.min(t, data.net))[1], u = clamp((t - data.shot) / (data.net - data.shot), 0, 1), k = u * u * (3 - 2 * u);
      return { pos: at(...data.tvPos), look: at(lerp(x - Math.min(x * 0.28, 2.6), 2, k), lerp(y * 0.7, by * 0.6, k), 1), fov: camera.aspect < 1 ? 15.5 : 10.5 };
    }
    const [pan, tilt, f] = rowAt(data.tv, t), c = data.tvPos;
    const dir = [-Math.sin(pan) * Math.cos(tilt), Math.cos(pan) * Math.cos(tilt), -Math.sin(tilt)];
    return { pos: at(...c), look: at(c[0] + dir[0] * 80, c[1] + dir[1] * 80, c[2] + dir[2] * 80), fov: 2 * Math.atan(960 / (f * 1000)) * (180 / Math.PI) };
  },
  fred(t) {
    const [x, y] = eyeOf('F', t);
    return { pos: at(x + 4.2, y + 3.2 * side, 2.7), look: at(x - 5, y - 4.2 * side, -0.35), fov: wide(54) };
  },
  keeper(t) {
    const [x, y] = eyeOf('GK', Math.min(t, data.net)), b = rowAt(data.ball, Math.min(t, data.goal));
    const x0 = x - 0.1;
    return { pos: at(x0, y, 1.72), look: at(b[0] < x0 + 2 ? x0 + 2 : b[0], b[1], Math.max(b[2], 0.6)), fov: wide(58) };
  },
  net() { return { pos: at(-6.2, -5.2, 2.3), look: at(7, 2.4, 0.7), fov: wide(42) }; },
  top() { return { pos: at(9.2, 0, 30), look: at(9.1, 0, 0), fov: wide(46) }; },
};
const orbit = new OrbitControls(camera, canvas);
orbit.enableDamping = !calm; orbit.maxPolarAngle = 1.54; orbit.minDistance = 2; orbit.maxDistance = 90; orbit.enabled = true;

let view = views[params.get('cam')] ? params.get('cam') : 'tv';
let blend = 1; // 0..1 while moving between views
const from = { pos: new THREE.Vector3(), look: new THREE.Vector3(), fov: 40 };
const now = { pos: new THREE.Vector3(), look: new THREE.Vector3(), fov: 40 };

function setView(name) {
  from.pos.copy(camera.position); from.look.copy(view ? now.look : orbit.target); from.fov = camera.fov;
  view = name; blend = calm ? 1 : 0;
  camButtons.forEach((b) => b.setAttribute('aria-pressed', b.dataset.cam === name));
  dirty = true;
}
function goFree() { // dragging or zooming takes over from the chosen view
  if (!view) return;
  orbit.target.copy(ball.position);
  if (view === 'tv') { // the TV camera is 85 m away with a long lens; step in so orbiting feels natural
    const dir = camera.position.clone().sub(ball.position).setLength(24);
    camera.position.copy(ball.position).add(dir); camera.position.y = Math.max(camera.position.y, 4);
  }
  camera.fov = wide(42); camera.updateProjectionMatrix();
  view = null; camButtons.forEach((b) => b.setAttribute('aria-pressed', false));
}
function placeCamera(dt) {
  if (!view) { byId.GK.mesh.visible = true; orbit.update(); return; }
  const v = views[view](time);
  blend = Math.min(1, blend + dt / 0.9);
  const k = 1 - Math.pow(1 - blend, 4);
  now.pos.lerpVectors(from.pos, v.pos, k); now.look.lerpVectors(from.look, v.look, k); now.fov = lerp(from.fov, v.fov, k);
  camera.position.copy(now.pos); camera.lookAt(now.look);
  camera.fov = now.fov; camera.updateProjectionMatrix();
  byId.GK.mesh.visible = view !== 'keeper' || blend < 0.6;
}
canvas.addEventListener('pointerdown', () => { armed = true; });
canvas.addEventListener('pointermove', (e) => { if (armed && e.buttons && Math.abs(e.movementX) + Math.abs(e.movementY) > 1) { goFree(); dirty = true; } });
addEventListener('pointerup', () => { armed = false; });
canvas.addEventListener('wheel', () => { goFree(); dirty = true; }, { passive: true, capture: true });
let armed = false;

// ---- Controls ----
let time = clamp(parseFloat(params.get('t')) || 0, 0, data.end), playing = !calm && !params.has('t'), dirty = true;
const speeds = [[1, '1x'], [0.5, '0.5x'], [0.25, '0.25x']];
let speedAt = 0;
const camButtons = [...document.querySelectorAll('[data-cam]')];
camButtons.forEach((b) => b.addEventListener('click', () => setView(b.dataset.cam)));

const seek = $('seek'); seek.max = data.end;
const moments = (data.times ?? [0, 1.4, data.shot, data.net]).map((t, i, all) => {
  const b = document.createElement('button');
  b.type = 'button'; b.textContent = text[2][i];
  // Shot and Goal are half a second apart, so nudge the labels to keep them separate.
  b.style.left = `calc(${(t / data.end) * 100}% + ${[1.1, -0.4][all.length - 1 - i] ?? 0}rem)`;
  b.addEventListener('click', () => { time = t; playing = false; sync(); });
  $('moments').append(b);
  return { t, b };
});
function sync() {
  seek.value = time;
  seek.style.setProperty('--at', `${(time / data.end) * 100}%`);
  seek.setAttribute('aria-valuetext', words.at(time.toFixed(1), data.end.toFixed(1)));
  const current = moments.findLast((m) => time >= m.t - 0.01);
  moments.forEach((m) => m.b.classList.toggle('now', m === current));
  const label = playing ? words.pause : time >= data.end ? words.again : words.play;
  if ($('play').getAttribute('aria-label') !== label) {
    $('play').setAttribute('aria-label', label);
    $('playIcon').setAttribute('d', playing ? 'M6 4.5h4.5v15H6zM13.5 4.5H18v15h-4.5z' : 'M7 4.5v15l12.5-7.5z');
  }
  dirty = true;
}
function toggle() {
  if (!playing && time >= data.end) time = 0;
  playing = !playing; sync();
}
$('play').addEventListener('click', toggle);
seek.addEventListener('input', () => { time = +seek.value; playing = false; sync(); });
$('speed').addEventListener('click', () => {
  speedAt = (speedAt + 1) % speeds.length;
  $('speed').textContent = speeds[speedAt][1];
  $('speed').setAttribute('aria-label', `${words.speed}: ${words.speeds[speedAt]}`);
});
addEventListener('keydown', (e) => {
  if (e.metaKey || e.ctrlKey || e.altKey) return;
  if (e.code === 'Space' && !(e.target instanceof HTMLButtonElement)) { e.preventDefault(); toggle(); }
  const b = camButtons[+e.key - 1]; if (b) setView(b.dataset.cam);
});

function resize() {
  pipe.resize(innerWidth, innerHeight);
  camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); dirty = true;
}
addEventListener('resize', resize);
orbit.addEventListener('change', () => { if (!view) dirty = true; });

resize(); setView(view); blend = 1; sync();
$('about').textContent = text[1]; document.body.dataset.ready = ''; // the controls appear once they work
let before = performance.now(), still = 0, slowFor = 0; // still: pictures drawn since something last moved
renderer.setAnimationLoop((ms) => {
  const real = (ms - before) / 1000, dt = Math.min(0.1, Math.max(0, real)); before = ms;
  if (playing && real > 0.024 && real < 0.2) slowFor += real; else slowFor = Math.max(0, slowFor - dt);
  if (slowFor > 1.2) { pipe.slower(); slowFor = 0; }
  if (playing) {
    time = Math.min(data.end, time + dt * speeds[speedAt][0]);
    if (time >= data.end) playing = false;
    sync();
  }
  if (!view) orbit.update();
  still = dirty || blend < 1 ? 0 : still + 1;
  if (still > 24) return; // nothing moved and the picture has settled: let the computer rest
  dirty = false;
  placeAll(time); placeCamera(dt);
  pipe.render(dt);
});

// Film mode (?film): tools/film.mjs draws exact frames through this instead of the live loop.
if (params.has('film')) {
  renderer.setAnimationLoop(null);
  // Tighter framing for a tall phone screen.
  views.net = () => ({ pos: at(-4.3, -4.7, 1.45), look: at(6, 0.9, 1.0), fov: 52 });
  views.top = () => ({ pos: at(5.0, 3.3, 27), look: at(4.9, 3.3, 0), fov: 50 });
  views.fred = (t) => { const [x, y] = eyeOf('F', t); return { pos: at(x + 3.5, y + 2.7, 2.1), look: at(x - 5, y - 4.4, 0.55), fov: 50 }; };
  views.keeper = (t) => {
    const [x, y] = eyeOf('GK', t), b = rowAt(data.ball, Math.min(t, 2.8));
    return { pos: at(x, y, 1.65), look: at(b[0], b[1], 0.95), fov: 46 };
  };
  if (which === 2) {
    views.net = () => ({ pos: at(-3.9, 5.2, 1.15), look: at(4.58, -0.1, 0.85), fov: 40 }); // behind the corner of the net
    views.fred = (t) => { const [x, y] = eyeOf('F', t); return { pos: at(x + 3.9, y - 1.9, 2.0), look: at(x - 5, y + 2.6, 0.7), fov: 50 }; };
    views.keeper = (t) => {
      const [x, y] = eyeOf('GK', t), b = rowAt(data.ball, Math.min(t, 2.84)), k = clamp((t - 2.62) / 0.5, 0, 1) ** 2;
      return { pos: at(x - 0.6 * k, y - 0.4 * k, 1.65 - 0.75 * k), look: at(b[0], b[1], Math.max(0.8, Math.min(b[2], 3) * 0.6)), fov: 48 };
    };
    views.orbit = (t, turn = 0) => { // walk around him while the ball hangs
      const [x, y] = eyeOf('F', t), a = 2.3 + turn * 3.4, cx = x - 0.3, cy = y;
      return { pos: at(cx + Math.cos(a) * 4.3, cy + Math.sin(a) * 4.3, 1.0 + turn * 0.7), look: at(cx, cy, 1.12), fov: 48 };
    };
  }
  window.film = ({ t, cam, to, k = 0, push = 0, jolt = [0, 0], turn = 0 }) => {
    placeAll(t);
    const a = views[cam](t, turn), pos = a.pos.clone(), look = a.look.clone();
    let size = pos.distanceTo(look) * Math.tan((a.fov * Math.PI) / 360); // half the height of the picture, in metres
    if (to) { // fly between two views, keeping the subject a steady size
      const b = views[to](t), sb = b.pos.distanceTo(b.look) * Math.tan((b.fov * Math.PI) / 360);
      const aim = ball.position.clone(), sa = pos.distanceTo(aim) * Math.tan((a.fov * Math.PI) / 360);
      size = lerp(sa, sb, k); look.lerp(b.look, k);
      if (k > 0) { // aim distance shrinks with the move, so measure the lens from the point we look at
        const near = a.pos.clone().add(a.look.clone().sub(a.pos).setLength(a.pos.distanceTo(aim)));
        look.copy(near).lerp(b.look, k);
      }
      if (which === 2) look.lerp(byId.F.mesh.position.clone().setY(1), Math.sin(k * Math.PI)); // keep him in the picture on the way
      pos.lerp(b.pos, k);
    }
    const dist = pos.distanceTo(look);
    pos.lerp(look, push);
    camera.fov = (2 * Math.atan(size / dist) * 180) / Math.PI;
    camera.position.copy(pos); camera.lookAt(look); camera.updateProjectionMatrix();
    camera.rotateX(jolt[0]); camera.rotateY(jolt[1]);
    placeAll(t);
    byId.GK.mesh.visible = cam !== 'keeper';
    pipe.cut(); for (let i = 0; i < 12; i++) pipe.render();
  };
}
