// node --test tools/save-rules.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { LIVES, aimDive, isSave, judge, newGame, score } from '../src/save-rules.js';
import { GOALS, goOtherWay, isBoss, rebuilt, makeShot, random, realShot, rowAt, speedOf } from '../src/shots.js';

const load = (f) => JSON.parse(readFileSync(new URL(`../src/${f}`, import.meta.url)));
const swipeFor = (s, flip = 1, up = null) => [-Math.sign(s.pass.y - s.keeperY) * flip, (up ?? s.pass.z > 1) ? -0.8 : 0.1];
const play = (s, [dx, dy], when = s.shot + 0.05) => judge(aimDive(dx, dy, s.pass, s.keeperY), when, s.pass, s.keeperY);
const every = (f) => { for (let seed = 1; seed <= 40; seed++) { const r = random(seed * 977); for (let n = 1; n <= 30; n++) f(makeShot(n, r), n); } };
const real = [load('goal2.json'), load('goal.json')].map((d) => realShot(d, 5)).concat(GOALS.map((g) => rebuilt(g, 6)));
const show = (s) => JSON.stringify([s.kind, s.pass, s.keeperY]);

test('every shot can be saved by reading it right', () => every((s) => assert.ok(isSave(play(s, swipeFor(s))), show(s))));
test('all twelve of his real goals can be saved, and beat a keeper who stands still, guesses wrong or is late', () => {
  assert.equal(real.length, 12);
  for (const s of real) { assert.ok(isSave(play(s, swipeFor(s))), show(s)); assert.equal(judge(null, 0, s.pass, s.keeperY), 'still', show(s)); assert.equal(play(s, swipeFor(s, -1)), 'wrong', show(s)); assert.equal(play(s, swipeFor(s), s.pass.t - 0.02), 'late', show(s)); assert.ok((s.pass.t - 0.13 - s.shot) / speedOf(18, s) > 0.27, show(s)); }
});
test('rebuilt goals go in where the video shows', () => GOALS.forEach((g) => { const s = rebuilt(g, 6), [, y, z] = rowAt(s.ball, s.goal); assert.ok(Math.abs(y - g.to[0]) < 0.05 && Math.abs(z - g.to[1]) < 0.05); s.ball.forEach((r, i) => { if (i) { const q = s.ball[i - 1]; assert.ok(r[0] > q[0] && Math.hypot(r[1] - q[1], r[2] - q[2], r[3] - q[3]) / (r[0] - q[0]) < 45, `${g.how} ${r[0]}`); } }); }));
test('the wrong side always concedes', () => every((s) => assert.equal(play(s, swipeFor(s, -1)), 'wrong')));
test('standing still always concedes', () => every((s) => assert.equal(judge(null, 0, s.pass, s.keeperY), 'still', show(s))));
test('height matters for clearly high and clearly low balls', () => every((s) => {
  if (s.pass.z > 1.75) assert.equal(play(s, swipeFor(s, 1, false)), 'low', show(s)); if (s.pass.z < 0.4) assert.equal(play(s, swipeFor(s, 1, true)), 'high', show(s));
}));
test('late', () => every((s) => assert.equal(play(s, swipeFor(s), s.pass.t - 0.02), 'late', show(s))));
test('there is time to react, and it shrinks', () => {
  const room = (n, s) => (s.pass.t - 0.13 - s.shot) / speedOf(n, s); let worst = 9;
  every((s, n) => { worst = Math.min(worst, room(n, s)); assert.ok(room(n, s) > (n <= 3 ? 0.46 : 0.27), `round ${n} ${s.kind} ${room(n, s)}`); });
  console.log('tightest reaction', worst.toFixed(2), 's');
});
test('every shot is on target, leaves from his boot and never teleports', () => every((s) => {
  const [, y, z] = rowAt(s.ball, s.goal); assert.ok(Math.abs(y) < 3.6 && z > 0.1 && z < 2.4, show(s)); assert.ok(s.pass.t > s.shot && s.pass.t < s.goal && s.net < s.end);
  s.ball.forEach((r, i) => { if (!i) return; const q = s.ball[i - 1], d = Math.hypot(r[1] - q[1], r[2] - q[2], r[3] - q[3]); assert.ok(r[0] > q[0], 'time runs forward'); assert.ok(d / (r[0] - q[0]) < 45, `${s.kind} jumps ${d} at ${r[0]}`); });
}));
test('an early dive sends the ball the other way', () => every((s) => { for (const side of [-1, 1]) { goOtherWay(s, side); assert.equal(Math.sign(s.pass.y - s.keeperY), -side, show(s)); } }));
test('sides are even enough that guessing fails', () => { let l = 0, all = 0; every((s) => { all++; if (s.pass.y > s.keeperY) l++; }); assert.ok(l / all > 0.44 && l / all < 0.56, String(l / all)); });
test('new kinds arrive in order and a real goal every third shot', () => { const r = random(5); assert.equal(makeShot(1, r).kind, 'low'); assert.equal(makeShot(2, r).kind, 'placed'); assert.equal(makeShot(5, r).kind, 'curl'); assert.ok(isBoss(3) && isBoss(6) && !isBoss(4)); });
test('points, streak and lives', () => {
  const g = newGame(); assert.equal(score(g, 'saved', false), 100); assert.equal(score(g, 'tips', false), 250); assert.equal(score(g, 'wrong', false), 0); assert.equal(g.lives, LIVES - 1);
  assert.equal(score(g, 'saved', true), 400); assert.equal(g.lives, LIVES); assert.equal(g.points, 750); for (let i = 0; i < 9; i++) score(g, 'saved', false); assert.equal(score(g, 'saved', false), 500);
});
