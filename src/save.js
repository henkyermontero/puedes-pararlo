// "¿Puedes pararlo?": three lives against Fredy Montero, seen from the goalkeeper's eyes.
import * as THREE from 'three';
import data1 from './goal.json';
import data from './goal2.json';
import { buildGloves, loadPeople } from './people.js';
import { arrived, whileLoading } from './loading.js';
import { knit, weave } from './materials.js';
import { buildPlay } from './play.js';
import { LIVES, aimDive, glovesAt, isSave, judge, newGame, score } from './save-rules.js';
import { TEXT } from './save-text.js';
import { GOALS, LINE, goOtherWay, isBoss, makeShot, random, realShot, rebuilt, speedOf } from './shots.js';
import { buildPipeline, startLevel } from './render.js';
import { buildSound } from './sound.js';
import { crowd } from './stadium.js';
import { at, buildWorld } from './world.js';

const $ = (id) => document.getElementById(id), flags = document.body.dataset;
const { clamp, lerp, smoothstep } = THREE.MathUtils;
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const SWIPE = 40;            // px of travel before a swipe counts
const SLOW_LEAD = 0.34;      // match seconds before the strike when time starts to slow
const READS_YOU_FROM = 4;    // from this shot on he punishes an early dive
const byKeys = matchMedia('(hover: hover) and (pointer: fine)').matches;
const params = new URLSearchParams(location.search), rand = random(+params.get('seed') || Math.floor(Math.random() * 2e9));
const store = { get(k) { try { return localStorage.getItem(k); } catch { return null; } }, set(k, v) { try { localStorage.setItem(k, v); } catch { /* private window */ } } };

const canvas = $('scene');
whileLoading((part) => { $('start').textContent = `${TEXT[document.documentElement.lang].loading} ${Math.round(part * 100)}%`; $('start').style.setProperty('--done', part); });
let renderer;
try {
  renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' }); // render.js smooths the edges
} catch (e) {
  $('error').hidden = false; document.querySelector('main').hidden = true;
  throw e;
}
renderer.shadowMap.enabled = true;

// Everything loads at once. The stadium needs only the crowd, so it is built and drawn while the players are still on their way.
const font = document.fonts.load('800 150px "Sofia Sans Condensed"').catch(() => {}), coming = Promise.all([loadPeople(), font]); // shirt numbers use the font
coming.catch(() => {}); // reported below
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(60, 1, 0.1, 400);
const failed = (e) => {
  $('error').innerHTML = 'El juego no terminó de cargar. Revisa tu conexión y recarga la página. <span lang="en">The game did not finish loading. Check your connection and reload.</span>';
  $('error').hidden = false; document.querySelector('main').hidden = true; throw e;
};
const sheet = await new THREE.TextureLoader().loadAsync(`${import.meta.env.BASE_URL}players/crowd.webp`).catch(failed); arrived('crowd.webp');
sheet.colorSpace = THREE.SRGBColorSpace;
const level = ['high', 'mid', 'low'].find((l) => l === params.get('level')) ?? startLevel(), { goal, ball, sun, lamps } = buildWorld(scene, renderer, { ...data, farEnd: true }, sheet, { fine: level === 'high' });
const overlay = new THREE.Scene(), pipe = buildPipeline(renderer, scene, camera, { sun, lamps, overlay, calm, level });
camera.aspect = innerWidth / innerHeight; camera.position.copy(at(-1.45, 0, 1.72)); camera.lookAt(at(6.55, 0, camera.aspect < 1 ? -1.15 : 0.95)); camera.fov = camera.aspect < 1 ? 66 : 50; // close to where the game starts
 camera.updateProjectionMatrix();
pipe.resize(innerWidth, innerHeight); pipe.render();
const [people] = await coming.catch(failed);
const play = buildPlay(scene, data, { goal, ball, people, hero: true }); // Fredy in the Cartagena kit
const { byId, pathAt, placeAll, trail } = play;
const net = goal.group.getObjectByName('net'), keeper = byId.GK.mesh;
for (const p of Object.values(byId)) pipe.track(p.mesh);
pipe.track(ball);
const REAL = [{ ...data, minute: '17' }, { ...data1, minute: '45+2' }, ...GOALS];
let deck = []; // his real goals, shuffled: none comes back until all have been shot
function realGoal(n) {
  if (!deck.length) { deck = REAL.slice(); for (let i = deck.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [deck[i], deck[j]] = [deck[j], deck[i]]; } }
  const g = params.has('test') && params.has('goal') ? REAL[+params.get('goal')] : deck.pop();
  return g.players ? realShot(g, n) : rebuilt(g, n);
}
const sound = buildSound();

// ---- Your gloves and arms ----
const UP = new THREE.Vector3(0, 1, 0), RINGS = 44, SIDES = 12, NEAR = 0.5; // NEAR: the gloves sit halfway between your eyes and the ball
const sleeveCloth = knit(new THREE.MeshStandardMaterial({ color: data.kits.keeper.shirt, roughness: 0.85, side: THREE.DoubleSide, normalMap: weave(), normalScale: new THREE.Vector2(0.18, 0.18) }), 3, 0.05);
const hands = buildGloves(people, data.kits.keeper.shirt).map((glove, i) => { // left, then right
  const g = new THREE.BufferGeometry(), n = (RINGS + 1) * SIDES, index = [];
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3)); g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
  for (let r = 0; r < RINGS; r++) for (let k = 0; k < SIDES; k++) { const p = r * SIDES + k, q = r * SIDES + (k + 1) % SIDES; index.push(p, q, p + SIDES, q, q + SIDES, p + SIDES); }
  g.setIndex(index); g.setAttribute('uv', new THREE.BufferAttribute(Float32Array.from({ length: n * 2 }, (_, j) => (j % 2 ? Math.floor((j >> 1) / SIDES) / RINGS * 9 : ((j >> 1) % SIDES) / SIDES * 12)), 2));
  const arm = new THREE.Mesh(g, sleeveCloth); arm.frustumCulled = false;
  glove.traverse((o) => { o.castShadow = false; }); scene.add(glove, arm); pipe.track(glove); pipe.track(arm, { deforms: true });
  return { s: i ? -1 : 1, glove, arm };
});
const spot = new THREE.Vector3(), turnTo = new THREE.Quaternion(), tilt = new THREE.Euler(), curve = new THREE.CubicBezierCurve3(), mid = new THREE.Vector3(), along = new THREE.Vector3(), across = new THREE.Vector3(), upward = new THREE.Vector3(), out = new THREE.Vector3();
function sleeve({ s, glove, arm }, lean) { // from the wrist to a shoulder just below the picture
  glove.updateMatrixWorld();
  curve.v0.set(0, -0.07, 0).applyMatrix4(glove.matrixWorld); curve.v1.set(0, -0.3, 0).applyMatrix4(glove.matrixWorld);
  curve.v3.set(-s * 0.24 + lean * (s * lean > 0 ? 0.42 : 0.16), -0.5, -0.05).applyMatrix4(camera.matrixWorld); curve.v2.set(-s * (0.3 - 0.12 * Math.abs(lean)) + lean * (s * lean > 0 ? 0.4 : 0.2), -0.52 + 0.06 * Math.abs(lean), -0.45).applyMatrix4(camera.matrixWorld);
  const { position, normal } = arm.geometry.attributes; across.set(1, 0, 0).applyQuaternion(glove.quaternion);
  for (let r = 0; r <= RINGS; r++) {
    const k = r / RINGS, width = (lerp(0.041, 0.072, smoothstep(k, 0.02, 0.7)) + 0.0022 * Math.sin(k * 46) * smoothstep(k, 0.02, 0.15)) * glove.scale.x; // loose cloth, gathered in folds
    const fold = 0.28 * Math.cos(k * 46) * smoothstep(k, 0.02, 0.15);
    curve.getPoint(k, mid); curve.getTangent(k, along); upward.crossVectors(along, across).normalize(); across.crossVectors(upward, along).normalize();
    for (let i = 0; i < SIDES; i++) { const a = (i / SIDES) * Math.PI * 2; out.copy(across).multiplyScalar(Math.cos(a)).addScaledVector(upward, Math.sin(a)); normal.setXYZ(r * SIDES + i, out.x - along.x * fold, out.y - along.y * fold, out.z - along.z * fold); out.multiplyScalar(width).add(mid); position.setXYZ(r * SIDES + i, out.x, out.y, out.z); }
  }
  position.needsUpdate = normal.needsUpdate = true;
}
const caught = () => phase === 'call' && result === 'saved' && !replay;
function placeHands(g, visible) {
  for (const { glove, arm } of hands) glove.visible = arm.visible = visible;
  if (!visible) return;
  const hold = caught() ? (calm ? 1 : smoothstep(called, 0.04, 0.5)) : 0;
  camera.updateMatrixWorld();
  if (hold) ball.position.copy(at(LINE, shot.pass.y, shot.pass.z)).lerp(spot.set(0, -0.3, -1).applyMatrix4(camera.matrixWorld), hold); // into the chest
  for (const h of hands) {
    const { s, glove } = h, first = s === Math.sign(g.off); // the hand on that side goes first, the other follows it
    const e = first || calm ? g : glovesAt(dive, time - diveAt - 0.014), lean = Math.sign(g.off) * smoothstep(e.p, 0, 1), apart = lerp(0.23, 0.16, e.p);
    const y = shot.keeperY + e.off + Math.tan(heading ?? 0) * 2.65 * (1 - e.p) + s * apart * (1 - Math.abs(lean) * 0.55), z = e.z - s * lean * 0.15 - 0.22 * (1 - e.p); // held low and in front of his eyes until he dives, clear of the shooter's feet
    glove.position.copy(camera.position).lerp(at(LINE, y, z), NEAR); glove.scale.setScalar(lerp(0.8, 1, hold));
    glove.rotation.set(0, -Math.PI / 2, lean * lerp(1.15, 0.7, smoothstep(dive?.z ?? 1, 0.6, 1.8)), 'YXZ'); // palms to the ball, thumbs together, fingers leading the way
    glove.translateY(-0.085 * e.p); // the palm meets the ball, not the wrist
    if (hold) { // one glove on each side of the ball
      glove.position.lerp(spot.set(-s * 0.13, -0.36, -0.97).applyMatrix4(camera.matrixWorld), hold);
      glove.quaternion.slerp(turnTo.setFromEuler(tilt.set(-0.35, -s * 1.05, s * 0.12, 'YXZ')).premultiply(camera.quaternion), hold);
    }
    sleeve(h, lean * (1 - hold));
  }
}
function placeKeeper(g) { // the same dive on the full figure, for the replay
  const side = Math.sign(g.off) || 1, tilt = Math.acos(clamp((g.z - 0.1) / 2.2, 0.08, 1)) * g.p * (Math.abs(g.off) > 0.5 ? 1 : 0);
  const lift = Math.max(0, g.z - 0.1 - 2.05 * Math.cos(tilt)) * g.p;
  keeper.position.copy(at(LINE, shot.keeperY + g.off - side * Math.sin(tilt) * 2.05, 0.16 * g.p + lift));
  keeper.quaternion.setFromAxisAngle(new THREE.Vector3(1, 0, 0), -side * tilt).multiply(new THREE.Quaternion().setFromAxisAngle(UP, Math.PI / 2));
  keeper.userData.pose({ dive: g.p });
}

// ---- His name, over his head until time slows ----
const tag = (() => {
  const c = document.createElement('canvas'); c.width = 512; c.height = 128;
  const g = c.getContext('2d'); g.font = '800 104px "Sofia Sans Condensed", sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
  const w = g.measureText('Montero').width + 44;
  g.fillStyle = '#f4dc1f'; g.fillRect(256 - w / 2, 4, w, 104); g.fillStyle = '#0b2a1a'; g.fillText('Montero', 256, 60);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, sizeAttenuation: false, depthTest: false, fog: false, toneMapped: false }));
  s.center.set(0.5, 0); s.scale.set(0.26, 0.065, 1); overlay.add(s); return s;
})();

// ---- The game ----
let phase = 'ready', game = newGame(), shot = realShot(REAL[0], 0), time = shot.start, dive = null, diveAt = 0, result = null, why = null, cue = null, kicked = false;
let called = 0, callFor = 0, replay = false; // seconds since the call, how long it stays, and whether we are watching from behind the net
const setPhase = (p) => { phase = p; flags.phase = p; };
play.load(shot);

function begin() {
  sound.open(); sound.whistle(); game = newGame(); if (params.has('test')) game.n = +params.get('from') || 0; next();
}
function next() {
  game.n++; deal();
}
function deal() {
  shot = isBoss(game.n) ? realGoal(game.n) : makeShot(game.n, rand);
  if (shot.kind === 'placed' && !shot.boss && !seen.has('placed')) shot.start -= 0.7; // time to read how to dive high
  setUp(); canvas.focus({ preventScroll: true });
  if (game.n === 1) hint('swipe'); else if (shot.boss) hint('boss', words.boss(shot.minute, words.how[shot.how])); else if (words[shot.kind] && !seen.has(shot.kind)) hint(shot.kind);
}
const seen = new Set();
function setUp() {
  play.load(shot); time = shot.start; dive = result = why = null; kicked = replay = false; heading = null; body = null;
  delete flags.result; flags.shot = 'no'; clearHint(); setPhase('run'); showScore();
  if (params.has('test')) Object.assign(flags, { side: Math.sign(shot.pass.y - shot.keeperY), high: shot.pass.z > 1 ? 1 : 0, kind: shot.boss ? 'real' : shot.kind, n: game.n });
}
function tryDive(dx, dy) {
  if (phase !== 'run' || dive || result) return;
  if (time < shot.shot - 0.06) {
    if (game.n < READS_YOU_FROM || shot.boss || time < shot.shot - 0.7 || Math.abs(dx) < Math.abs(dy) * 0.32) { hint('wait'); return; }
    goOtherWay(shot, -Math.sign(dx)); play.load(shot); why = 'early';
  }
  dive = aimDive(dx, dy, shot.pass, shot.keeperY); diveAt = time; clearHint();
}
function call() {
  const saved = isSave(result), lives = game.lives, won = score(game, result, shot.boss, shot.boss && game.n % 6 === 0);
  if (!shot.boss) seen.add(shot.kind); // a real goal shows its own line, so the hint is still owed
  flags.result = saved ? 'saved' : 'goal'; clearHint(); setPhase('call'); showScore();
  $('word').textContent = words[saved ? result : 'goal'];
  $('why').textContent = saved ? (shot.boss ? words.wonBoss(won, game.lives > lives) : words.won(won, game.streak)) : words[why ?? (result === 'wrong' && shot.fake ? 'fake' : result)];
  const big = shot.boss || result === 'tips'; // his real goals and fingertips stay up longer
  called = 0; replay = !saved; callFor = !saved ? 2 : big ? 2.8 : 1.5; // a save is seen from where you made it, a goal from behind the net
  if (saved) { sound.save(big); navigator.vibrate?.(big ? [50, 40, 90] : 50); } else { sound.goal(); navigator.vibrate?.(200); time = Math.min(time, shot.goal); }
}
function over() {
  const best = +store.get('best') || 0, isNew = keepBest(), dared = +params.get('reto') || 0;
  setPhase('over'); flags.result = 'over'; sound.whistle();
  $('word').textContent = words.over(game.saves);
  $('why').textContent = words.sum(game.points, Math.max(best, game.points), isNew) + (dared ? (game.points > dared ? words.beat : words.short(dared - game.points + 1)) : '');
  $('dare').textContent = words.dareFriend; time = shot.shot - 0.8; called = 0; replay = true;
  $('again').focus({ preventScroll: true, focusVisible: false });
}
function keepBest() { const isNew = game.points > (+store.get('best') || 0); if (isNew) store.set('best', game.points); return isNew; }

// ---- Pause ----
let paused = false;
function pause() {
  if (paused || (phase !== 'run' && phase !== 'call')) return;
  paused = true; flags.paused = ''; from = null; held.clear(); sound.sleep(true); $('resume').focus({ preventScroll: true, focusVisible: byKeys });
}
function unpause() { paused = false; delete flags.paused; sound.sleep(false); }
function resume() { unpause(); if (phase === 'run') deal(); else canvas.focus({ preventScroll: true }); } // mid-shot he takes a new one: nobody loses a life to a phone call, or gets a second look at the same ball
$('pause').addEventListener('click', pause); $('resume').addEventListener('click', resume);
$('restart').addEventListener('click', () => { keepBest(); unpause(); begin(); }); $('quit').addEventListener('click', () => { keepBest(); unpause(); quit(); });
function quit() { clearHint(); setPhase('ready'); shot = realShot(REAL[0], 0); play.load(shot); dive = result = null; replay = false; heading = null; body = null; showTarget(); $('start').focus(); }
function moveOn() { if (game.lives > 0) next(); else over(); }
$('start').addEventListener('click', begin); $('again').addEventListener('click', begin);

$('dare').addEventListener('click', async () => {
  const url = `${location.origin}${import.meta.env.VITE_GAME}?reto=${game.points}${lang === 'en' ? '&lang=en' : ''}`, text = words.message(game.saves, game.points);
  if (navigator.share) { await navigator.share({ text, url }).catch(() => {}); return; }
  const all = `${text} ${url}`;
  try { await navigator.clipboard.writeText(all); } catch { // plain http pages have no clipboard
    const t = document.createElement('textarea'); t.value = all; t.style.cssText = 'position:fixed;opacity:0'; document.body.append(t); t.select(); document.execCommand('copy'); t.remove(); $('dare').focus();
  }
  $('dare').textContent = words.copied;
});

// ---- Words, score and sound button ----
let lang = document.documentElement.lang, words; // first-words.js has already chosen
function speak(to) {
  lang = TEXT[to] ? to : 'es'; words = TEXT[lang];
  document.documentElement.lang = lang; document.title = words.title;
  document.querySelector('meta[name="description"]').content = words.about;
  for (const el of document.querySelectorAll('[data-text]')) el.textContent = words[el.dataset.text];
  canvas.setAttribute('aria-label', words.scene); if (!$('start').disabled) $('start').textContent = words.start; $('pause').setAttribute('aria-label', words.pause);
  $('watch').href = `${import.meta.env.VITE_REPLAY}?goal=any&lang=${lang}`; // a different goal every time it opens
  $('lang').textContent = words.switch; $('lang').lang = lang === 'es' ? 'en' : 'es';
  showTarget(); showScore(); showSound();
}
$('lang').onclick = () => {
  speak(lang === 'es' ? 'en' : 'es'); store.set('lang', lang);
  const url = new URL(location.href); url.searchParams.set('lang', lang); history.replaceState(null, '', url); // the link they copy is the one they see
};
function showTarget() {
  const dared = +params.get('reto') || 0, best = +store.get('best') || 0;
  $('target').hidden = !dared && !best; $('target').textContent = dared ? words.dare(dared) : words.record(best);
}
function showScore() {
  $('points').firstChild.textContent = words.num(game.points); $('points').setAttribute('aria-label', words.points(game.points));
  $('streak').textContent = game.streak > 1 ? `x${Math.min(5, game.streak)}` : ''; $('streak').setAttribute('aria-label', words.streak(game.streak));
  [...$('lives').children].forEach((g, i) => g.classList.toggle('gone', i >= game.lives)); $('lives').setAttribute('aria-label', words.lives(game.lives)); flags.lives = game.lives;
}
function showSound() { $('sound').classList.toggle('off', !sound.on); $('sound').setAttribute('aria-label', sound.on ? words.mute : words.unmute); }
$('sound').addEventListener('click', () => { sound.set(!sound.on); sound.open(); store.set('sound', sound.on ? 'on' : 'off'); showSound(); if (phase === 'run') canvas.focus({ preventScroll: true }); });
function hint(key, text = Array.isArray(words[key]) ? words[key][byKeys ? 1 : 0] : words[key]) {
  if (cue === key) return; cue = key;
  flags.hint = key; $('hintText').textContent = $('cue').textContent = text;
}
function clearHint() { cue = null; delete flags.hint; $('cue').textContent = ''; }

function ballAt(t) {
  if (!isSave(result) || t <= shot.pass.t) return null;
  const u = t - shot.pass.t, { y, z } = shot.pass, side = Math.sign(y - shot.keeperY), high = z > 1.2; // pushed round the post or over the bar
  return at(LINE + 0.15 + 1.6 * u, y + side * (high ? 3.5 : 5.5) * u, Math.max(0.11, z + (high ? 4.2 : 2.4) * u - 4.9 * u * u));
}

// ---- Swipe, drag or arrow keys ----
let from = null;
addEventListener('pointerdown', (e) => {
  if (paused || !e.isPrimary || e.target.closest?.('button, a')) return;
  if (phase === 'run') from = [e.clientX, e.clientY]; else if (phase === 'call' && called > 0.7) moveOn(); // tap to skip ahead
});
addEventListener('pointermove', (e) => {
  if (!from || !e.isPrimary) return;
  const dx = e.clientX - from[0], dy = e.clientY - from[1];
  if (Math.hypot(dx, dy) >= SWIPE) { from = null; tryDive(dx, dy); }
});
for (const end of ['pointerup', 'pointercancel']) addEventListener(end, () => { from = null; });
const held = new Set();
addEventListener('keydown', (e) => {
  if (e.key === 'Escape') { if (paused) resume(); else pause(); return; }
  if (paused) return;
  if ((e.key === 'Enter' || e.key === ' ') && phase === 'call' && called > 0.7 && !e.repeat && !e.target.closest?.('button')) { e.preventDefault(); moveOn(); return; }
  if (!e.key.startsWith('Arrow') || e.metaKey || e.ctrlKey || e.altKey) return;
  e.preventDefault(); held.add(e.key);
  if (e.repeat || phase !== 'run') return;
  const dx = held.has('ArrowLeft') ? -1 : held.has('ArrowRight') ? 1 : 0;
  if (dx) tryDive(dx, held.has('ArrowUp') ? -0.8 : 0.3); // hold Up for a high dive
});
addEventListener('keyup', (e) => held.delete(e.key));
addEventListener('blur', () => held.clear());
document.addEventListener('visibilitychange', () => { from = null; if (document.hidden) pause(); sound.sleep(document.hidden || paused); });

// ---- Cameras ----
let heading = null, lift = 1, body = null;
const eye = new THREE.Vector3(), look = new THREE.Vector3();
function playerView(g, dt) {
  const tall = camera.aspect < 1, { keeperY, pass } = shot;
  const right = Math.sign(g.off) === Math.sign(pass.y - keeperY); // diving towards the ball
  const y = keeperY + g.off * (tall && right ? 0.8 : 0.42), x = -1.45, z = 1.72 - (g.z < 1.2 ? 0.45 : 0.05) * g.p * (calm ? 0 : 1);
  eye.copy(at(x, y, z));
  // Hold still while he runs; turn only as much as it takes to keep the ball in the picture.
  const b = ball.position, [fx, fy] = pathAt(byId.F.path, time);
  const up = caught() ? (calm ? 1 : smoothstep(called, 0.1, 0.7)) : 0, k = smoothstep(time, shot.shot - 1.4, shot.shot - 0.4) * (1 - up); // with the ball in his arms he looks up at Montero
  const angle = Math.atan2(lerp(fy, -b.z, k) - y, lerp(fx, b.x, k) - x), slack = tall ? 0.18 : 0.35;
  heading = heading === null ? angle * 0.8 : clamp(heading, angle - slack, angle + slack);
  let turn = heading;
  if (tall && right) turn = lerp(heading, (angle + Math.atan2(keeperY + g.off - y, LINE - x)) / 2, g.p * (1 - up)); // frame the ball and the gloves together
  lift += ((phase === 'ready' && tall ? 1 : 0) - lift) * (calm ? 1 : Math.min(1, dt * 7)); // before the start, raise the scene above the panel
  look.copy(at(x + Math.cos(turn) * 8, y + Math.sin(turn) * 8, 0.95 - 2.1 * lift));
  camera.fov = tall ? lerp(66, 72, g.p) : 50;
  camera.position.copy(eye); camera.up.set(0, 1, 0); camera.lookAt(look);
  if (!calm) camera.rotateZ(clamp(g.off / 2.55, -1, 1) * g.p * 0.16 * (1 - up));
}
function replayView() {
  const tall = camera.aspect < 1, s = Math.sign(shot.pass.y - shot.keeperY) || 1; // from behind the post the ball went to
  camera.position.copy(at(-3.4, 5.3 * s, 1.7)); camera.up.set(0, 1, 0);
  const away = tall && dive && Math.sign(dive.off) !== s; // he dived out of the usual frame
  camera.lookAt(away ? at(3.2, -2.2 * s, 0.75) : at(2, 0.2 * s, tall ? 0.75 : 0.9)); camera.fov = away ? 76 : tall ? 66 : 44;
}

function step(dt) {
  const { pass } = shot;
  if (phase === 'run') {
    const v = speedOf(game.n, shot); time += dt * lerp(1, v, smoothstep(time, shot.shot - SLOW_LEAD, shot.shot - 0.05));
    if (!kicked && time >= shot.shot) { kicked = true; sound.kick(shot.kind === 'power' ? 1 : 0.5); }
    if (cue && time > shot.shot - 0.06) { if (game.n <= 2 && !dive) hint('now'); else clearHint(); }
    if (!result && time >= pass.t) { result = judge(dive, diveAt, pass, shot.keeperY); if (isSave(result)) call(); }
    if (phase === 'run' && time > pass.t + 0.1) call();
  } else if (phase === 'call') {
    called += dt;
    if (calm) time = isSave(result) ? pass.t + 0.02 : shot.goal;
    else time = Math.min(time + dt * (replay ? 0.42 : 0.5), isSave(result) ? pass.t + 0.5 : shot.net + 0.3);
    if (called > callFor) moveOn();
  } else if (phase === 'over') {
    if (calm) time = shot.goal; else if ((time += dt * 0.45) > shot.net + 0.5) time = shot.shot - 0.8;
  } else time = shot.shot - 1.29; // already on his way
}
function draw(dt) {
  const g = glovesAt(dive, time - diveAt);
  if (!replay && phase === 'run') { const [a, b] = shot.turn, k = calm ? 1 : Math.min(1, dt * 9); body = body ? [lerp(body[0], a, k), lerp(body[1], b, k)] : [a, b]; }
  placeAll(time, replay ? null : body);
  const b = ballAt(time);
  if (b && !caught()) { ball.position.copy(b); goal.bulge(0, shot.bulge); }
  trail.visible = replay && time > shot.shot;
  if (isSave(result)) trail.geometry.setDrawRange(0, Math.floor(80 * clamp((Math.min(time, shot.pass.t) - shot.shot) / (shot.net - shot.shot), 0, 1)) * 48);
  tag.visible = !replay && time < shot.shot - SLOW_LEAD; const [fx, fy] = pathAt(byId.F.path, time); tag.position.copy(at(fx, fy, 2.02));
  net.visible = keeper.visible = replay;
  if (replay) { placeKeeper(g); replayView(); } else playerView(g, dt);
  placeHands(g, !replay);
  camera.updateProjectionMatrix();
  if (replay !== behind) { behind = replay; pipe.cut(); }
  pipe.render(dt);
}
let behind = false; // which of the two cameras drew the last picture
function resize() { pipe.resize(innerWidth, innerHeight); camera.aspect = innerWidth / innerHeight; }
addEventListener('resize', resize); resize();

let before = performance.now(), slowFor = 0;
renderer.setAnimationLoop((ms) => {
  const real = (ms - before) / 1000, dt = Math.min(0.05, Math.max(0, real)); before = ms;
  if (real > 0.024 && real < 0.2) slowFor += real; else slowFor = Math.max(0, slowFor - real); // a phone that can't keep up gets a simpler picture, not a stutter
  if (slowFor > 1.2) { pipe.slower(); slowFor = 0; }
  if (paused) { draw(0); return; }
  step(dt); draw(dt);
  const joy = phase === 'call' ? 0.8 : phase === 'over' ? 0.6 : phase === 'run' ? 0.12 + 0.09 * Math.min(5, game.streak) + (shot.boss ? 0.2 : 0) : 0.12;
  crowd.time.value += calm ? 0 : dt; crowd.joy.value += (joy - crowd.joy.value) * Math.min(1, dt * 3); sound.mood(joy);
  if (phase === 'run') flags.shot = time >= shot.shot ? 'yes' : 'no';
});
if (params.has('test')) window.pipe = pipe;
if (store.get('sound') === 'off') sound.set(false);
console.assert($('lives').children.length === LIVES);
$('start').disabled = false; speak(document.documentElement.lang); flags.ready = '';
