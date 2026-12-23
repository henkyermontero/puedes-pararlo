// The rules of "¿Puedes pararlo?", with no graphics in them so they can be tested alone.
const REACH = 2.9;       // how far the gloves travel sideways in a full dive
const DIVE_TIME = 0.2;   // match seconds to get there
const GLOVE = 0.45;      // how close the ball must pass to a glove, arm or body
const HANDS = 1.05;      // glove height before diving
export const LIVES = 3;

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

// A swipe picks a side and a height. Read both right and the gloves go to the ball; then only timing matters.
// ball: { t, y, z } as it passes the keeper, who stands at keeperY.
export function aimDive(dx, dy, ball, keeperY) {
  const n = Math.hypot(dx, dy) || 1;
  if (Math.abs(dx) / n < 0.3) return { side: 0, off: 0, z: dy < 0 ? 2.2 : 0.3, high: dy < 0 };
  const side = -Math.sign(dx), high = dy / n < -0.3, off = ball.y - keeperY;
  const height = high ? ball.z > 0.8 : ball.z < 1.25; // chest-high balls can be reached either way
  if (Math.sign(off) === side && height) return { side, high, off: clamp(off, -REACH, REACH), z: clamp(ball.z, 0.2, 2.35) };
  return { side, high, off: side * 2.35, z: high ? 1.95 : 0.35 };
}

// Gloves, seconds of match time after the dive began. off is metres from where he stood.
export function glovesAt(dive, since) {
  if (!dive) return { off: 0, z: HANDS, p: 0 };
  const k = clamp(since / DIVE_TIME, 0, 1), p = 1 - (1 - k) ** 2;
  return { off: dive.off * p, z: HANDS + (dive.z - HANDS) * p, p };
}

export function gap(g, ball, keeperY) { // distance from the ball to the line from hips to gloves
  const ax = g.off * 0.3, az = 0.75 - 0.35 * g.p, vx = g.off - ax, vz = g.z - az, px = ball.y - keeperY, pz = ball.z;
  const k = clamp(((px - ax) * vx + (pz - az) * vz) / (vx * vx + vz * vz || 1), 0, 1);
  return Math.hypot(px - ax - vx * k, pz - az - vz * k);
}

// What happened, and why.
export function judge(dive, startedAt, ball, keeperY) {
  const d = gap(glovesAt(dive, ball.t - startedAt), ball, keeperY);
  if (d <= GLOVE) return d > 0.2 ? 'tips' : 'saved';
  if (!dive) return 'still';
  if (gap(glovesAt(dive, 9), ball, keeperY) <= GLOVE) return 'late';
  if (dive.side !== Math.sign(ball.y - keeperY)) return 'wrong';
  return dive.high ? 'high' : 'low';
}

export const newGame = () => ({ lives: LIVES, points: 0, saves: 0, streak: 0, best: 0, n: 0 });
export const isSave = (r) => r === 'saved' || r === 'tips';
// Points: 100 a save, times the streak up to 5, plus 50 for fingertips and 300 for one of his real goals. Every other real goal saved gives a life back.
export function score(game, result, boss, life = boss) {
  if (!isSave(result)) { game.lives--; game.streak = 0; return 0; }
  game.saves++; game.streak++; game.best = Math.max(game.best, game.streak);
  const won = 100 * Math.min(5, game.streak) + (result === 'tips' ? 50 : 0) + (boss ? 300 : 0);
  if (life) game.lives = Math.min(LIVES, game.lives + 1);
  game.points += won; return won;
}
