// How much has arrived, by weight, so the bar moves with the real download.
const WEIGHT = { 'crowd.webp': 69, 'a.glb': 342, 'b.glb': 338, fredy: 806, 'b-hair.webp': 40, picture: 65 }, ALL = 2250, got = {};
let tell = () => {}, done = 0;
export function arrived(name, part = 1) {
  got[name] = Math.min(1, part) * (WEIGHT[name] ?? WEIGHT.picture);
  done = Math.max(done, Math.min(1, Object.values(got).reduce((a, b) => a + b, 0) / ALL)); tell(done);
}
export const whileLoading = (f) => { tell = f; f(done); };
