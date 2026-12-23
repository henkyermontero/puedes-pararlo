// Every shot Montero can take, as plain numbers so the rules can be tested without graphics.
// Pitch metres: x out from the goal line, y along it (+ is the keeper's left), z up. Times are match seconds.
const STEP = 0.1, SHOT = 2.64, END = 4.6;
export const LINE = 1.2; // how far off his line the keeper stands

export function random(seed) { let s = (seed % 2147483646) + 1; return () => (s = (s * 16807) % 2147483647) / 2147483647; }

const lerp = (a, b, k) => a + (b - a) * k, clamp = (v, a, b) => Math.min(b, Math.max(a, v));
export function rowAt(rows, t) {
  const i = rows.findIndex((r) => r[0] > t);
  if (i === 0) return rows[0].slice(1);
  if (i < 0) return rows.at(-1).slice(1);
  const a = rows[i - 1], b = rows[i], k = (t - a[0]) / (b[0] - a[0]);
  return a.slice(1).map((v, j) => lerp(v, b[j + 1], k));
}

// height at the goal line, flight time per metre, sideways bend and rise in metres, first round it appears
const KINDS = {
  low: { z: [0.12, 0.4], pace: 0.052, bend: 0, arc: 0.04, from: 1 },
  placed: { z: [1.5, 2.1], pace: 0.06, bend: 0.35, arc: 0.45, from: 2 },
  power: { z: [0.5, 1.7], pace: 0.041, bend: 0, arc: 0.1, from: 4 },
  curl: { z: [0.9, 2.0], pace: 0.054, bend: 1.15, arc: 0.4, from: 5 },
  volley: { z: [0.25, 1.9], pace: 0.043, bend: 0.2, arc: 0.15, from: 7 },
};
export const isBoss = (n) => n % 3 === 0;
// How much of real speed the shot plays at. Every ball arrives half a second sooner than the pace of its round,
// but always leaves a moment to see it and swipe: 0.5 s on the first shots, 0.36 s later. DIVE is what a dive needs to get there.
const SOONER = 0.5, DIVE = 0.13;
export function speedOf(n, shot) {
  const base = Math.min(0.58, 0.27 + 0.025 * (n - 1)), way = shot.pass.t - shot.shot, sooner = way / base - SOONER;
  const most = (way - DIVE) / Math.max(0.36, 0.5 - 0.015 * (n - 1));
  return clamp(sooner > 0 ? Math.min(way / sooner, most) : most, base, 1);
}

function finish(shot) { // where and when it passes the keeper
  const at0 = shot.ball.find((r) => r[0] >= shot.shot);
  shot.keeperY = clamp((at0[2] * LINE) / at0[1], -1.3, 1.3); // on the line from the ball to the middle of the goal
  let t = shot.shot; while (rowAt(shot.ball, t)[0] > LINE) t += 0.002;
  const [, y, z] = rowAt(shot.ball, t); shot.pass = { t, y, z };
  return shot;
}

function flight(shot) { // the ball from the boot to the net, and his body shape
  const { kind, from: [x, y, z], target: [ty, tz], bend } = shot, k0 = KINDS[kind], dist = Math.hypot(x, ty - y);
  const T = clamp(dist * k0.pace * shot.haste, 0.4, 0.85), rows = shot.before.slice();
  for (let i = 0; i <= 24; i++) { const k = i / 24, h = 4 * k * (1 - k); rows.push([shot.shot + T * k, x * (1 - k), lerp(y, ty, k) + bend * h, Math.max(0.11, lerp(z, tz, k) + k0.arc * h)]); }
  const goal = shot.shot + T, net = goal + 0.1, ny = clamp(ty + (ty - y) / x * 1.7, -3.55, 3.55);
  rows.push([net, -1.75, ny, Math.max(0.15, tz * 0.96)], [net + 0.16, -1.6, ny * 0.97, Math.max(0.11, tz * 0.8)], [net + 0.5, -1.45, ny * 0.93, 0.11], [END, -1.4, ny * 0.92, 0.11]);
  const face = shot.fake ? -ty : ty, n = Math.hypot(x, face - y);
  return finish(Object.assign(shot, { ball: rows, goal, net, turn: [-x / n, (face - y) / n], bulge: [-2, ny, tz], end: END }));
}

// Everybody's run, and how the ball reaches him: at his feet, from a cross, or waiting on the penalty spot.
function stage({ x, y, z0, slant, v, feed, w = y > 0 ? -1 : 1, header = false }) {
  const back = [Math.cos(slant), Math.sin(slant)], penalty = feed === 'spot';
  const runUp = (left) => { const k = clamp(1.05 - left, 0, 1.05); return 3.1 * (1 - (k / 1.05) ** 1.7); }; // stands, breathes, then goes
  const spot = (t) => { const d = t < SHOT ? (penalty ? runUp(SHOT - t) : (SHOT - t) * v) : -1.6 * (1 - Math.exp(-(t - SHOT) * 1.8)); return [x + back[0] * (d + 0.15), y + back[1] * d]; };
  const path = (f) => Array.from({ length: Math.round(END / STEP) + 1 }, (_, i) => f(i * STEP).map((q) => Math.round(q * 1000) / 1000));
  const before = [];
  for (let t = 0; t < SHOT - 0.01; t += 0.06) {
    const left = SHOT - t, [fx, fy] = spot(t);
    if (penalty) before.push([t, x, y, 0.11]);
    else if (header) before.push([t, x + left * 1.2, y + w * left * 8, Math.max(0.3, z0 + left * 4.6 - left * left * 2.6)]); // hangs in the air until he gets there
    else if (feed === 'cross') { // a cross dropping from the wing, one bounce
      const b = 0.42, z1 = left > b ? 0.11 + (left - b) * 5.2 - (left - b) ** 2 * 2.1 : 0.11 + 4.9 * (left / b) * (1 - left / b) * 0.55 + (z0 - 0.11) * (1 - left / b);
      before.push([t, x + left * 1.6, y + w * left * 7, Math.max(0.11, z1)]);
    } else { // running with it: a touch every half second, always a step ahead of him
      const roll = 0.5 + 0.55 * Math.abs(Math.sin((left / 0.52) * Math.PI)), lead = Math.min(1, left / 0.4) * roll;
      before.push([t, left < 0.4 ? lerp(x, fx - back[0] * roll, left / 0.4) : fx - back[0] * lead, left < 0.4 ? lerp(y, fy - back[1] * roll, left / 0.4) : fy - back[1] * lead, 0.11]);
    }
  }
  const o = y > 0 ? -1 : 1, chase = (t) => { const [a, b] = spot(t - 0.25); return [a + 1.0, b + o * 1.7]; }, mark = (t) => [x + 3.5 - Math.min(t, SHOT) * 0.5, y - o * (5.5 - Math.min(t, SHOT) * 0.6)];
  const wait = (yy) => (t) => [17.2 - 3.5 * clamp((t - SHOT) / 1.6, 0, 1), yy]; // outside the box until he hits it
  return { before, players: { F: path(spot), D3: path(penalty ? wait(-5.5) : chase), D20: path(penalty ? wait(6.5) : mark), GK: path(() => [LINE, 0]) } };
}

// More of his goals, read off the TV pictures frame by frame. Side, height and how he scored are what the video shows; exact spots are close estimates,
// and finishes from two or three metres start at six, or nobody could react. from: x, y, z of the strike. to: y, z in the goal (+ is the keeper's left).
// dive: the side the real keeper chose, when it was the wrong one (only the replay page uses it).
export const GOALS = [
  { how: 'rebound', from: [6, 1.2, 0.3], to: [2.9, 1.95], feed: 'cross', w: -1 },
  { how: 'tapin', from: [6, -2.2, 0.11], to: [-2.1, 0.35], feed: 'cross', w: 1 },
  { how: 'far', minute: '70', from: [20, 3, 0.11], to: [-2.7, 0.15], feed: 'run' },
  { how: 'penalty', from: [11, 0, 0.11], to: [3.1, 0.2], feed: 'spot', dive: -1 },
  { how: 'penalty', minute: '69', from: [11, 0, 0.11], to: [-2.6, 0.3], feed: 'spot', dive: 1 },
  { how: 'header', from: [6, 3.2, 2.0], to: [-1.7, 1.3], feed: 'cross', w: 1 },
  { how: 'diving', from: [6.5, -6.5, 0.85], to: [2.9, 0.25], feed: 'cross', w: 1 },
  { how: 'penalty', minute: '12', from: [11, 0, 0.11], to: [-3.1, 1.5], feed: 'spot' },
  { how: 'tapin', minute: '38', from: [6, 3, 0.3], to: [2.7, 1.1], feed: 'cross', w: 1 },
  { how: 'diving', from: [6.5, -5, 0.85], to: [-2.4, 2.1], feed: 'cross', w: 1 },
];
export function rebuilt(goal, n) {
  const { how, from: [x, y, z0], to, feed, w } = goal, header = how === 'header' || how === 'diving';
  return flight({
    kind: { header: 'placed', diving: 'power', penalty: 'power', far: 'low', rebound: 'power', tapin: 'low' }[how], how, minute: goal.minute, head: header ? how : null, n, boss: true,
    shot: SHOT, start: SHOT - (feed === 'spot' ? 1.75 : 1.45), step: STEP, from: goal.from, target: to, bend: 0, haste: feed === 'spot' ? 1.05 : 1, fake: false, lifts: [],
    ...stage({ x, y, z0, slant: feed === 'spot' ? 0.45 : y > 0 ? 0.2 : -0.2, v: 5, feed, w, header }),
  });
}

export function makeShot(n, rand) {
  const open = Object.keys(KINDS).filter((k) => KINDS[k].from <= n), fresh = open.find((k) => KINDS[k].from === n);
  const kind = fresh ?? open[Math.floor(rand() * open.length)], k = KINDS[kind], side = rand() < 0.5 ? -1 : 1;
  const x = lerp(7.5, 12.5, rand()), y = lerp(-4.5, 4.5, rand()), wide = lerp(1.7, Math.min(3.2, 2.5 + n * 0.05), rand());
  const z0 = kind === 'volley' ? 0.55 : 0.11, from = [x, y, z0];
  const slant = lerp(-0.35, 0.35, rand()), v = lerp(4.6, 5.8, rand());
  const { players, before } = stage({ x, y, z0, slant, v, feed: kind === 'volley' ? 'cross' : 'run' });
  return flight({
    kind, n, boss: false, shot: SHOT, start: SHOT - 1.45, step: STEP, from, before, target: [side * wide, lerp(k.z[0], k.z[1], rand())],
    bend: k.bend * (rand() < 0.5 ? -1 : 1), haste: Math.max(0.8, 1.08 - 0.014 * n), fake: n >= 7 && rand() < 0.35,
    players, lifts: [],
  });
}

// He sees an early dive and goes the other way.
export function goOtherWay(shot, diveSide) {
  if (shot.boss) return false;
  shot.target = [-diveSide * Math.max(1.7, Math.abs(shot.target[0])), shot.target[1]]; shot.fake = false; flight(shot); return true;
}

// One of his real goals, with the players nearest to him.
export function realShot(data, n) {
  const at = (id) => data.players[id][Math.min(data.players[id].length - 1, Math.round(data.shot / data.step))], [fx, fy] = at('F');
  const near = Object.keys(data.players).filter((id) => id[0] === 'D').sort((a, b) => Math.hypot(at(a)[0] - fx, at(a)[1] - fy) - Math.hypot(at(b)[0] - fx, at(b)[1] - fy));
  return finish({
    kind: 'real', n, boss: true, minute: data.minute, shot: data.shot, goal: data.goal, net: data.net, end: data.end, start: Math.max(0.2, data.shot - 2), step: data.step, ball: data.ball,
    turn: data.turn ?? [-0.82, -0.57], lifts: data.lifts ?? [], bulge: data.bulge ?? [-2, -3.3, 1],
    players: { F: data.players.F, D3: data.players[near[0]], D20: data.players[near[1]], GK: data.players.GK },
  });
}
