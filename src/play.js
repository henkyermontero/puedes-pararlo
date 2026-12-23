// Where everything is at time t: used by the replay (main.js) and the game (save.js).
import * as THREE from 'three';
import { buildPerson } from './people.js';
import { at, KITS } from './world.js';

const lerp = THREE.MathUtils.lerp, clamp = THREE.MathUtils.clamp;

// Distance covered so far drives the stride, so scrubbing backwards works too.
function strides(path) {
  const run = [0];
  for (let i = 1; i < path.length; i++) run.push(run[i - 1] + Math.hypot(path[i][0] - path[i - 1][0], path[i][1] - path[i - 1][1]));
  return run;
}

export function buildPlay(scene, first, { goal, ball, people, hero = false }) {
  let data = first;
  const players = Object.entries(data.players).map(([id, path]) => {
    const number = data.numbers?.[id] ?? (id === 'F' ? '10' : id === 'GK' ? '1' : id.slice(1));
    const mesh = buildPerson(people, number, id === 'GK' ? 'keeper' : id === 'F' || id[0] === 'T' ? 'home' : 'away', data.kits ?? KITS, id !== 'F' && id !== 'GK' && +id.slice(1) % 2 === 0 ? 'b' : 'a', hero && id === 'F');
    scene.add(mesh);
    return { id, path, run: strides(path), mesh };
  });
  const byId = Object.fromEntries(players.map((p) => [p.id, p]));

  function pathAt(path, t) {
    const f = clamp(t / data.step, 0, path.length - 1.001), i = Math.floor(f), k = f - i;
    return [lerp(path[i][0], path[i + 1][0], k), lerp(path[i][1], path[i + 1][1], k)];
  }
  function rowAt(rows, t) {
    let i = rows.findIndex((r) => r[0] > t);
    if (i === 0) return rows[0].slice(1);
    if (i < 0) return rows.at(-1).slice(1);
    const a = rows[i - 1], b = rows[i], k = (t - a[0]) / (b[0] - a[0]);
    return a.slice(1).map((v, j) => lerp(v, b[j + 1], k));
  }

  let strike;
  const trail = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshBasicMaterial({ color: '#f4dc1f' }));
  // Same players, another shot: new runs, new ball, new trail.
  function load(next) {
    data = next; strike = rowAt(data.ball, data.shot);
    for (const p of players) if (data.players[p.id]) { p.path = data.players[p.id]; p.run = strides(p.path); }
    const curve = new THREE.CatmullRomCurve3(Array.from({ length: 13 }, (_, i) => at(...rowAt(data.ball, data.shot + ((data.net - data.shot) * i) / 12))));
    trail.geometry.dispose(); trail.geometry = new THREE.TubeGeometry(curve, 80, 0.035, 8);
  }
  load(data);
  scene.add(trail);

  function placeAll(t, turnNow = null) {
    const [bx, by, bz] = rowAt(data.ball, t);
    ball.position.copy(at(bx, by, bz));
    ball.rotation.set(-by * 5, 0, -bx * 5);
    for (const p of players) {
      const [x, y] = pathAt(p.path, t);
      const [x0, y0] = pathAt(p.path, t - 0.15), [x1, y1] = pathAt(p.path, t + 0.15);
      const vx = (x1 - x0) / 0.3, vy = (y1 - y0) / 0.3, speed = Math.hypot(vx, vy);
      p.mesh.position.copy(at(x, y));
      // Runners face where they run; anyone nearly still watches the ball.
      const w = clamp((speed - 0.6) / 1.6, 0, 1), d = Math.hypot(bx - x, by - y) || 1;
      let dx = lerp((bx - x) / d, speed ? vx / speed : 0, w), dy = lerp((by - y) / d, speed ? vy / speed : 0, w);
      let u = null, lift = 0, dive = 0;
      if (p.id === 'F') {
        u = t - data.shot;
        const turn = clamp((u + 0.4) / 0.35, 0, 1); // open the body towards the far corner
        const [tx, ty] = turnNow ?? data.turn ?? [-0.82, -0.57];
        dx = lerp(dx, tx, turn); dy = lerp(dy, ty, turn);
        if (data.head) u = null;
        for (const [when, width, amount] of data.lifts ?? []) lift = Math.max(lift, amount * Math.exp(-(((t - when) / width) ** 2)));
      }
      const yaw = Math.atan2(dx, -dy);
      p.mesh.rotation.set(0, yaw, 0);
      if (p.id === 'F' && data.head) { // his head meets the ball exactly at the strike
        const e = t - data.shot, [sx, sy, sz] = strike, len = Math.hypot(dx, dy) || 1, fx = dx / len, fy = dy / len, w = Math.exp(-((e / 0.45) ** 2)), [px, py] = pathAt(p.path, data.shot);
        if (data.head === 'header') { // up off both feet
          p.mesh.position.x += (sx - fx * 0.2 - px) * w; p.mesh.position.z -= (sy - fy * 0.2 - py) * w;
          p.mesh.position.y = Math.max(0, (sz - 1.68) * (1 - (e / 0.34) ** 2)); lift = 0.35 * Math.exp(-((e / 0.25) ** 2));
        } else { // full stretch, then down on the grass
          const k = clamp((e + 0.38) / 0.38, 0, 1), lean = k * k * (3 - 2 * k), down = clamp(e / 0.4, 0, 1), slide = Math.min(1, Math.max(0, e) * 2) * 0.7;
          const X = lerp(x, sx - fx * 1.62 + fx * slide, lean), Y = lerp(y, sy - fy * 1.62 + fy * slide, lean);
          p.mesh.position.copy(at(X, Y, lerp((sz - 0.25) * lean, 0.14, down * down)));
          p.mesh.quaternion.premultiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(-fy, 0, -fx), lerp(1.4, 1.52, down) * lean));
          dive = 0.75 * lean;
        }
      }
      if (p.id === 'F' && u !== null && Math.abs(u) < 0.9) { // step so the boot meets the ball exactly at the strike
        const [sx, sy] = strike, [px, py] = pathAt(p.path, data.shot), c = Math.cos(yaw), s = Math.sin(yaw), tx = px - 0.5 * c + 0.14 * s, ty = py - 0.5 * s - 0.14 * c;
        const w = Math.exp(-((u / 0.38) ** 2)); p.mesh.position.x += (sx - tx) * w; p.mesh.position.z -= (sy - ty) * w;
      }
      if (p.id === 'GK' && data.fall) { // the keeper throws himself down
        const { from_, to, dir, angle } = data.fall, k = clamp((t - from_) / (to - from_), 0, 1);
        dive = Math.sin(Math.min(1, k * 1.6) * Math.PI / 2);
        p.mesh.quaternion.premultiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(-dir[1], 0, -dir[0]).normalize(), angle * k * k * (3 - 2 * k)));
        p.mesh.position.y = 0.16 * k;
      }
      const f = clamp(t / data.step, 0, p.run.length - 1.001), i = Math.floor(f);
      p.mesh.userData.pose({ run: lerp(p.run[i], p.run[i + 1], f - i), speed, u, lift, dive, t });
    }
    const u = t - data.net;
    goal.bulge(u > 0 && u < 1 ? 0.42 * Math.exp(-u * 4) * Math.cos(u * 9) : 0, data.bulge ?? [-2, -3.3, 1.0]);
    const n = clamp((t - data.shot) / (data.net - data.shot), 0, 1);
    trail.visible = n > 0;
    trail.geometry.setDrawRange(0, Math.floor(80 * n) * 8 * 6);
  }
  return { byId, pathAt, rowAt, placeAll, load, trail };
}
