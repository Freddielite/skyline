// One continuous light cycle (0.9.8). The game still draws three looks (day, dusk, night), but nothing in the
// simulation may jump when the look changes: crowds, tracks and the like follow these smooth weights instead.
// `ph` is the share of the day gone by ((clock / 180) % 1). The ramps are centred on the old cut-offs
// (0.55 dusk, 0.62 night, 0.9 dawn), so the city's rhythm stays where it was.
const sm = (x) => { x = x < 0 ? 0 : x > 1 ? 1 : x; return x * x * (3 - 2 * x); };

// [day, dusk, night], adding up to 1
export function lightWeights(ph) {
  let d = 0, s = 0, n = 0;
  if (ph < 0.06) { s = 1 - sm(ph / 0.06); d = 1 - s; }
  else if (ph < 0.5) d = 1;
  else if (ph < 0.58) { s = sm((ph - 0.5) / 0.08); d = 1 - s; }
  else if (ph < 0.6) s = 1;
  else if (ph < 0.68) { n = sm((ph - 0.6) / 0.08); s = 1 - n; }
  else if (ph < 0.88) n = 1;
  else if (ph < 0.94) { s = sm((ph - 0.88) / 0.06); n = 1 - s; }
  else s = 1;
  return [d, s, n];
}

// Weights for a fixed light (Menu -> Time of day not on Auto): 0 day, 1 dusk, 2 night.
export const fixedWeights = (mode) => [mode === 0 ? 1 : 0, mode === 1 ? 1 : 0, mode === 2 ? 1 : 0];

// How lively the streets and parks are for these weights: full by day, a bit less at dusk, quiet at night.
export const crowdOf = (w) => w[0] + w[1] * 0.65 + w[2] * 0.2;
