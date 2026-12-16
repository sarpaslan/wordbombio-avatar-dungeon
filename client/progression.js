export const FLOORS = ["Mosslight Keep", "Amethyst Hollow", "Ember Crown"];
export const RANKS = [0, 4, 10, 18, 28, 40, 54];
export const TRAP_RADIUS = 1.45;
export const LOCK_WORDS = 3;

export function rank(xp) {
  let n = 1;
  while (n < RANKS.length && xp >= RANKS[n]) n++;
  return n;
}

export function unspent(p) {
  return rank(p.xp) - 1 - p.fleet - p.frost - p.shell;
}

export function trapsFor(level, floor) {
  const sites = [];
  for (let i = 0; i < level.kinds.length; i++) {
    const kind = level.kinds[i];
    if (!["crypt", "hall", "store", "room"].includes(kind)) continue;
    if (kind !== "crypt" && (i * 7 + level.seed) % 5 >= floor + 1) continue;
    sites.push({
      x: level.x0 + (i % level.cols + 0.5) * level.cell,
      z: level.z0 + (Math.floor(i / level.cols) + 0.5) * level.cell,
      offset: (i * 1723) % 5000,
    });
  }
  return sites;
}

export function pulse(t, site, floor) {
  if (t < site.offset) return 0;
  const ms = (t - site.offset) % (7000 - floor * 600);
  return ms < 1600 ? 1 : ms < 3000 ? 2 : 0;
}
