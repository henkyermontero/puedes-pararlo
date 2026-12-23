// Which goal the replay page shows, and its words. ?goal=1 to 12 opens that one; ?goal=any opens a different one every time.
import goal1 from './goal.json';
import goal2 from './goal2.json';
import { KITS } from './world.js';
import { GOALS, rebuilt } from './shots.js';

const COUNT = 2 + GOALS.length;
const store = { get(k) { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } }, set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* private window */ } } };

export const TEXT = {
  en: {
    another: 'Another goal', game: 'Play the game', loading: 'Loading the goal…',
    of: (t) => `${t}: the goal in 3D`, cams: ['TV', 'Montero', 'Keeper', 'Behind net', 'Above'], camera: 'Camera', controls: 'Replay controls', time: 'Time in the replay',
    scene: '3D replay of the goal. Drag to look around, scroll or pinch to zoom.', at: (a, b) => `${a} of ${b} seconds`, play: 'Play', pause: 'Pause', again: 'Play again',
    speed: 'Playback speed', speeds: ['normal', 'half', 'quarter'], broken: 'The replay did not finish loading. Check your connection and reload the page.',
    no3d: 'This browser could not start 3D graphics. Turn on hardware acceleration, or open the page in Chrome or Safari.',
    first: ['Fredy Montero, 45+2', 'Shot from about 13 m at roughly 100 km/h. Player positions are measured from the TV footage. Speed and ball height are estimates.', ['Control', 'Cut', 'Shot', 'Goal']],
    second: [goal2.title, goal2.about, ['Pass', 'Thigh', 'Finish', 'Goal']],
    minute: (m) => `minute ${m}`, how: { penalty: 'penalty', header: 'header', diving: 'diving header', rebound: 'rebound', far: 'from distance', tapin: 'close range' },
    about: 'Rebuilt by eye from the TV footage, so positions are approximate.', start: { spot: 'Run-up', cross: 'Cross', run: 'Run' }, shot: 'Shot', head: 'Header', goal: 'Goal',
  },
  es: {
    another: 'Otro gol', game: 'Ir al juego', loading: 'Cargando el gol…',
    of: (t) => `${t}: el gol en 3D`, cams: ['TV', 'Montero', 'Arquero', 'Tras la red', 'Arriba'], camera: 'Cámara', controls: 'Controles de la repetición', time: 'Momento de la repetición',
    scene: 'Repetición del gol en 3D. Arrastra para mirar alrededor y pellizca para acercar.', at: (a, b) => `${a} de ${b} segundos`, play: 'Ver', pause: 'Pausa', again: 'Ver otra vez',
    speed: 'Velocidad', speeds: ['normal', 'media', 'un cuarto'], broken: 'La repetición no terminó de cargar. Revisa tu conexión y recarga la página.',
    no3d: 'Este navegador no pudo abrir los gráficos 3D. Prueba con Chrome o Safari.',
    first: ['Fredy Montero, 45+2', 'Tiro desde unos 13 m a cerca de 100 km/h. Las posiciones se midieron de las imágenes de TV. La velocidad y la altura del balón son aproximadas.', ['Toque', 'Corte', 'Tiro', 'Gol']],
    second: ['Fredy Montero, minuto 17', 'Muslo, pierna izquierda, definición, y el balón nunca pica en el camino. Las posiciones se midieron de las imágenes de TV. La altura del balón es aproximada.', ['Pase', 'Muslo', 'Tiro', 'Gol']],
    minute: (m) => `minuto ${m}`, how: { penalty: 'de penal', header: 'de cabeza', diving: 'de palomita', rebound: 'de rebote', far: 'desde lejos', tapin: 'en el área' },
    about: 'Reconstruido a ojo con las imágenes de TV: las posiciones son aproximadas.', start: { spot: 'Carrera', cross: 'Centro', run: 'Carrera' }, shot: 'Tiro', head: 'Cabeza', goal: 'Gol',
  },
};

// A shuffled pile kept on the phone: all twelve come up before any repeats, and never the same one twice in a row.
export function nextGoal(pile, last, rand = Math.random) {
  pile = (Array.isArray(pile) ? pile : []).filter((n) => Number.isInteger(n) && n >= 1 && n <= COUNT);
  if (!pile.length) {
    pile = Array.from({ length: COUNT }, (_, i) => i + 1);
    for (let i = COUNT - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [pile[i], pile[j]] = [pile[j], pile[i]]; }
    if (pile.at(-1) === last) pile.unshift(pile.pop());
  }
  return { goal: pile.at(-1), pile: pile.slice(0, -1) };
}

const YELLOW = { shirt: '#eebd2c', ink: '#14502f', shorts: '#14502f', socks: '#f1f2ef', boots: '#e9efe6' }; // the kit his own model wears

export function pick(params) {
  const saved = (() => { try { return localStorage.getItem('lang'); } catch { return null; } })();
  const lang = [params.get('lang'), saved, 'en'].find((l) => TEXT[l]), words = TEXT[lang];
  let n = +params.get('goal') || 1;
  if (params.get('goal') === 'any') { const next = nextGoal(store.get('pile'), store.get('lastGoal')); n = next.goal; store.set('pile', next.pile); store.set('lastGoal', n); }
  if (!(n >= 1 && n <= COUNT)) n = 1;
  if (params.has('film')) { const data = n === 2 ? goal2 : goal1; return { n, lang, words, film: true, data, text: n === 2 ? words.second : words.first }; }
  if (n <= 2) { const data = n === 2 ? goal2 : goal1; return { n, lang, words, data: { ...data, kits: { ...(data.kits ?? KITS), home: YELLOW } }, text: n === 2 ? words.second : words.first }; }

  const g = GOALS[n - 3], shot = rebuilt(g, 0), { halfWidth, seats, around, tvPos } = goal2, how = words.how[g.how];
  // The keeper goes for it and does not get there; on two of the penalties he went the other way.
  const to = Math.sign(g.to[0]), way = g.dive ?? to, reach = way === to ? Math.min(1.1, Math.abs(g.to[0] - shot.keeperY) * 0.4) : 1.3, t0 = shot.shot + (g.feed === 'spot' ? 0.02 : 0.12);
  const slide = (t) => { const k = Math.min(1, Math.max(0, (t - t0) / 0.5)); return k * (2 - k); };
  const GK = shot.players.GK.map((_, i) => [1.2 - 0.6 * (1 - slide(i * shot.step)), shot.keeperY + way * reach * slide(i * shot.step)]);
  return {
    n, lang, words,
    text: [`Fredy Montero, ${g.minute ? words.minute(g.minute) : how}`, `${g.minute ? `${how[0].toUpperCase()}${how.slice(1)}. ` : ''}${words.about}`, [words.start[g.feed], g.how === 'header' || g.how === 'diving' ? words.head : words.shot, words.goal]],
    data: {
      ...shot, halfWidth, seats, around, tvPos, kits: { ...goal2.kits, home: YELLOW }, players: { ...shot.players, GK }, side: g.to[0] < g.from[1] ? 1 : -1,
      fall: { from_: t0, to: t0 + 0.55, dir: [-0.15, way], angle: g.to[1] > 1.2 && way === to ? 1.0 : 1.3 }, times: [0, shot.shot, shot.net],
    },
  };
}
