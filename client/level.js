export const CELL = 8;
export const WALL = 0.8;
export const WALL_H = 1.7;
export const DOOR = 2.4;
export const BAR = 0.22;
export const RADIUS = 0.42;
export const SPEED = 4.4;
export const WARDEN_R = 0.55;
export const COURT_W = 10;
export const COURT_D = 7.5;
export const BEACON_REACH = 2.4;
export const CAGE_REACH = 2.4;
export const WARD_REACH = 7;
export const BAR_GAP = 1.0;
export const GATE = 0;
export const CAGE_DOOR = 1;

const WALLED = 0;
const DOORWAY = 1;
const OPEN = 2;
const BARS = 3;
const CAGE_GAP = 4;
const GATE_GAP = 5;

export function random(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function gridFor(players) {
  if (players <= 3) return { cols: 4, rows: 5 };
  if (players <= 8) return { cols: 5, rows: 6 };
  return { cols: 6, rows: 7 };
}

export function beaconsFor(players) {
  const count = players <= 2 ? 3 : players <= 5 ? 4 : players <= 9 ? 5 : 6;
  const need = players <= 2 ? 2 : players <= 6 ? 3 : 4;
  return { count, need };
}

export function wardensFor(players) {
  return players <= 8 ? 1 : players <= 18 ? 2 : 3;
}

const r2 = (v) => Math.round(v * 100) / 100;

export function makeLevel({ seed, players, id = 0, floor = 1 }) {
  const rand = random(seed);
  const pick = (list) => list[Math.floor(rand() * list.length)];
  const { cols, rows } = gridFor(players);
  const { count } = beaconsFor(players);
  const X0 = (-cols * CELL) / 2;
  const Z0 = (-rows * CELL) / 2;
  const at = (c, r) => r * cols + c;
  const cx = (c) => X0 + (c + 0.5) * CELL;
  const cz = (r) => Z0 + (r + 0.5) * CELL;

  const h = Array.from({ length: rows + 1 }, () => new Array(cols).fill(WALLED));
  const v = Array.from({ length: rows }, () => new Array(cols + 1).fill(WALLED));
  const edge = (a, b) => {
    const [ac, ar] = a;
    const [bc, br] = b;
    if (ac === bc) return { kind: "h", r: Math.max(ar, br), c: ac };
    return { kind: "v", r: ar, c: Math.max(ac, bc) };
  };
  const getEdge = (e) => (e.kind === "h" ? h[e.r][e.c] : v[e.r][e.c]);
  const setEdge = (e, s) => {
    if (e.kind === "h") h[e.r][e.c] = s;
    else v[e.r][e.c] = s;
  };
  const neighbors = (c, r) => {
    const out = [];
    if (r > 0) out.push([c, r - 1]);
    if (r < rows - 1) out.push([c, r + 1]);
    if (c > 0) out.push([c - 1, r]);
    if (c < cols - 1) out.push([c + 1, r]);
    return out;
  };

  const spawn = [Math.floor(cols / 2), rows - 1];
  const exit = [Math.floor(cols / 2), 0];
  const cageChoices = [];
  for (let r = 1; r < rows - 1; r++) {
    for (let c = 0; c < cols; c++) {
      if (Math.abs(r - spawn[1]) + Math.abs(c - spawn[0]) < 2) continue;
      if (c === exit[0] && r === 1) continue;
      cageChoices.push([c, r]);
    }
  }
  const middle = cageChoices.filter(([, r]) => r >= Math.floor(rows / 2) - 1 && r <= Math.floor(rows / 2));
  const cage = pick(middle.length ? middle : cageChoices);
  const isCage = (c, r) => c === cage[0] && r === cage[1];

  const seen = new Set([at(...spawn)]);
  const stack = [spawn];
  while (stack.length) {
    const [c, r] = stack[stack.length - 1];
    const next = neighbors(c, r).filter(([nc, nr]) => !seen.has(at(nc, nr)) && !isCage(nc, nr));
    if (!next.length) {
      stack.pop();
      continue;
    }
    const n = pick(next);
    setEdge(edge([c, r], n), DOORWAY);
    seen.add(at(...n));
    stack.push(n);
  }

  const special = (c, r) => isCage(c, r) || (c === spawn[0] && r === spawn[1]);
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      for (const n of [[c + 1, r], [c, r + 1]]) {
        if (n[0] >= cols || n[1] >= rows) continue;
        if (isCage(c, r) || isCage(...n)) continue;
        const e = edge([c, r], n);
        if (getEdge(e) === WALLED && rand() < 0.34) setEdge(e, DOORWAY);
        if (getEdge(e) === DOORWAY && !special(c, r) && !special(...n) && rand() < 0.28) setEdge(e, OPEN);
      }
    }
  }

  const cageNext = neighbors(...cage);
  for (const n of cageNext) setEdge(edge(cage, n), BARS);
  const doorSide = pick(cageNext.filter(([, r]) => r === cage[1]).concat(cageNext));
  setEdge(edge(cage, doorSide), CAGE_GAP);
  h[0][exit[0]] = GATE_GAP;

  const dist = new Map([[at(...spawn), 0]]);
  const queue = [spawn];
  while (queue.length) {
    const [c, r] = queue.shift();
    for (const n of neighbors(c, r)) {
      const s = getEdge(edge([c, r], n));
      if (s !== DOORWAY && s !== OPEN) continue;
      if (dist.has(at(...n))) continue;
      dist.set(at(...n), dist.get(at(c, r)) + 1);
      queue.push(n);
    }
  }

  const west = rand() < 0.5;
  const lairCells = [west ? [0, 0] : [cols - 1, 0], west ? [cols - 1, 0] : [0, 0], [cage[0] < cols / 2 ? cols - 1 : 0, Math.floor(rows / 2)]].slice(0, wardensFor(players));
  const isLairCell = (c, r) => lairCells.some((l) => l[0] === c && l[1] === r);
  const taken = new Set([at(...spawn), at(...exit), at(...cage), ...lairCells.map((l) => at(...l))]);
  const candidates = [];
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) if (!taken.has(at(c, r)) && (dist.get(at(c, r)) ?? 0) >= 2) candidates.push([c, r]);
  const beaconCells = [];
  const far = (p, list) => Math.min(...list.map((q) => Math.abs(p[0] - q[0]) + Math.abs(p[1] - q[1])));
  while (beaconCells.length < count && candidates.length) {
    const anchors = [spawn, cage, ...beaconCells];
    let best = -1;
    let bestScore = -1;
    for (let i = 0; i < candidates.length; i++) {
      const score = far(candidates[i], anchors) + rand() * 0.9;
      if (score > bestScore) {
        bestScore = score;
        best = i;
      }
    }
    beaconCells.push(candidates.splice(best, 1)[0]);
  }

  const walls = [];
  const columns = [];
  const props = [];
  const bars = [];
  const torches = [];
  const blockers = [];
  const doors = [];
  const box = (x, z, w, d) => ({ x: r2(x), z: r2(z), w: r2(w), h: r2(d) });
  const span = CELL - WALL;
  const side = (span - DOOR) / 2;
  const sideOff = DOOR / 2 + side / 2;
  const edgeBoxes = (state, mx, mz, along) => {
    const mk = (o, len, thick) => (along === "x" ? box(mx + o, mz, len, thick) : box(mx, mz + o, thick, len));
    if (state === WALLED) walls.push(mk(0, span, WALL));
    else if (state === DOORWAY || state === GATE_GAP) {
      walls.push(mk(-sideOff, side, WALL), mk(sideOff, side, WALL));
      if (state === GATE_GAP) doors.push({ ...mk(0, DOOR + 0.1, WALL * 0.6), n: GATE, kind: "gate" });
    } else if (state === BARS) bars.push(mk(0, span, BAR));
    else if (state === CAGE_GAP) {
      bars.push(mk(-sideOff, side, BAR), mk(sideOff, side, BAR));
      doors.push({ ...mk(0, DOOR + 0.1, BAR), n: CAGE_DOOR, kind: "cage" });
    }
  };
  for (let r = 0; r <= rows; r++) for (let c = 0; c < cols; c++) edgeBoxes(h[r][c], cx(c), Z0 + r * CELL, "x");
  for (let r = 0; r < rows; r++) for (let c = 0; c <= cols; c++) edgeBoxes(v[r][c], X0 + c * CELL, cz(r), "z");
  for (let r = 0; r <= rows; r++) {
    for (let c = 0; c <= cols; c++) {
      const around = [];
      if (c < cols) around.push(h[r][c]);
      if (c > 0) around.push(h[r][c - 1]);
      if (r < rows) around.push(v[r][c]);
      if (r > 0) around.push(v[r - 1][c]);
      if (around.some((s) => s !== OPEN)) walls.push(box(X0 + c * CELL, Z0 + r * CELL, WALL, WALL));
    }
  }
  const gx = cx(exit[0]);
  walls.push(box(gx - COURT_W / 2 - WALL / 2, Z0 - COURT_D / 2, WALL, COURT_D + WALL));
  walls.push(box(gx + COURT_W / 2 + WALL / 2, Z0 - COURT_D / 2, WALL, COURT_D + WALL));
  walls.push(box(gx, Z0 - COURT_D - WALL / 2, COURT_W + WALL * 2, WALL));

  const torchOn = (c, r, dir, offset = 0) => {
    const half = CELL / 2 - WALL / 2;
    const x = cx(c);
    const z = cz(r);
    if (dir === "n") torches.push({ x: r2(x + offset), z: r2(z - half), nx: 0, nz: 1 });
    if (dir === "w") torches.push({ x: r2(x - half), z: r2(z + offset), nx: 1, nz: 0 });
    if (dir === "e") torches.push({ x: r2(x + half), z: r2(z + offset), nx: -1, nz: 0 });
  };
  const sideState = (c, r, dir) => (dir === "n" ? h[r][c] : dir === "s" ? h[r + 1][c] : dir === "w" ? v[r][c] : v[r][c + 1]);
  const mountTorch = (c, r, dir = null) => {
    const options = dir ? [dir] : ["n", "w", "e"].filter((d) => {
      const s = sideState(c, r, d);
      return s === WALLED || s === DOORWAY || s === GATE_GAP;
    });
    if (!options.length) return false;
    const at = pick(options);
    const s = sideState(c, r, at);
    if (s === OPEN || s === BARS || s === CAGE_GAP) return false;
    const flip = rand() < 0.5 ? -1 : 1;
    torchOn(c, r, at, s === WALLED ? 0 : flip * sideOff);
    return true;
  };

  const quad = (c, r, qx, qz, d = 2.3) => [cx(c) + qx * d, cz(r) + qz * d];
  const QUADS = [[-1, -1], [1, -1], [-1, 1], [1, 1]];
  const kinds = [];
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const isSpawn = c === spawn[0] && r === spawn[1];
      const isExit = c === exit[0] && r === exit[1];
      const isLair = isLairCell(c, r);
      const isBeacon = beaconCells.some((b) => b[0] === c && b[1] === r);
      const opens = ["n", "s", "w", "e"].some((d) => sideState(c, r, d) === OPEN);
      let kind = "room";
      if (isCage(c, r)) kind = "cage";
      else if (isSpawn) kind = "spawn";
      else if (isLair) kind = "lair";
      else if (isBeacon) kind = "beacon";
      else if (isExit) kind = "exit";
      else kind = opens ? "hall" : pick(["store", "crypt", "store", "room"]);
      kinds.push(kind);
      if (kind === "cage") continue;
      if (kind === "spawn") {
        mountTorch(c, r, "w");
        mountTorch(c, r, "e");
        for (const [qx, qz] of [[-1, 1], [1, 1]]) {
          const [x, z] = quad(c, r, qx, qz);
          props.push({ t: "barrel", x: r2(x), z: r2(z) });
          blockers.push({ x: r2(x), z: r2(z), r: 0.4 });
        }
        continue;
      }
      if (kind === "exit") {
        torchOn(c, r, "n", -(DOOR / 2 + side / 2));
        torchOn(c, r, "n", DOOR / 2 + side / 2);
      } else if (kind !== "lair" && kind !== "beacon" && rand() < 0.55) mountTorch(c, r);
      const free = QUADS.slice();
      for (let i = free.length - 1; i > 0; i--) {
        const j = Math.floor(rand() * (i + 1));
        [free[i], free[j]] = [free[j], free[i]];
      }
      if (kind === "hall") {
        for (const [qx, qz] of QUADS) {
          const [x, z] = quad(c, r, qx, qz);
          columns.push({ x: r2(x), z: r2(z), r: 0.36 });
        }
        continue;
      }
      const n = kind === "beacon" ? 1 : kind === "lair" ? 2 : 1 + Math.floor(rand() * 3);
      for (let i = 0; i < n && i < free.length; i++) {
        const [qx, qz] = free[i];
        const [x, z] = quad(c, r, qx, qz);
        const turn = rand() < 0.5 ? 0 : 1;
        const t = kind === "crypt" ? pick(["coffin", "coffin", "column"]) : kind === "lair" ? pick(["coffin", "crate"]) : pick(["crate", "barrel", "cart", "barricade", "crate", "cart"]);
        if (t === "column") {
          columns.push({ x: r2(x), z: r2(z), r: 0.36 });
          continue;
        }
        const prop = t === "cart" ? { t, x: r2(x), z: r2(z), a: turn, f: turn ? -qx : -qz } : { t, x: r2(x), z: r2(z), a: turn };
        const f = footprint(prop);
        if (bars.some((q) => f.x0 < q.x + q.w / 2 + BAR_GAP && f.x1 > q.x - q.w / 2 - BAR_GAP && f.z0 < q.z + q.h / 2 + BAR_GAP && f.z1 > q.z - q.h / 2 - BAR_GAP)) continue;
        props.push(prop);
        if (t === "barrel") blockers.push({ x: r2(x), z: r2(z), r: 0.4 });
        else if (t === "crate") blockers.push(box(x, z, 0.85, 0.85));
        else if (t === "cart") blockers.push(turn ? box(x, z, 1.7, 1.05) : box(x, z, 1.05, 1.7));
        else if (t === "barricade") blockers.push(turn ? box(x, z, 1.9, 0.4) : box(x, z, 0.4, 1.9));
        else if (t === "coffin") blockers.push(turn ? box(x, z, 1.9, 0.95) : box(x, z, 0.95, 1.9));
      }
    }
  }

  const beacons = beaconCells.map(([c, r]) => ({ x: r2(cx(c)), z: r2(cz(r)) }));
  for (const b of beacons) blockers.push({ x: b.x, z: b.z, r: 0.6 });

  const doorOut = [doorSide[0] - cage[0], doorSide[1] - cage[1]];
  const cageDoor = doors.find((d) => d.n === CAGE_DOOR);
  const gateDoor = doors.find((d) => d.n === GATE);
  const occluders = [...walls, ...columns];
  const solids = [...occluders, ...bars, ...blockers];
  const doorSolids = [];
  for (const d of doors) doorSolids[d.n] = [{ x: d.x, z: d.z, w: d.w, h: d.h }];

  return {
    v: id,
    floor,
    seed,
    players,
    cols,
    rows,
    cell: CELL,
    x0: X0,
    z0: Z0,
    bounds: { x0: X0 - 1, x1: -X0 + 1, z0: Z0 - COURT_D - 1.5, z1: -Z0 + 1 },
    solids,
    occ: occluders.length,
    walls: walls.length,
    bars,
    doors,
    doorSolids,
    fence: doorSolids[GATE],
    beacons,
    torches,
    props,
    kinds,
    routes: kinds.map((_, i) => {
      const pos = [i % cols, Math.floor(i / cols)];
      return neighbors(...pos).filter((n) => {
        const type = getEdge(edge(pos, n));
        return type === DOORWAY || type === OPEN;
      }).map(([c, r]) => at(c, r));
    }),
    spawn: { x: r2(cx(spawn[0])), z: r2(cz(spawn[1])) },
    lairs: lairCells.map(([c, r]) => ({ x: r2(cx(c)), z: r2(cz(r)) })),
    cage: { x: r2(cx(cage[0])), z: r2(cz(cage[1])), c: cage[0], r: cage[1], door: { x: cageDoor.x, z: cageDoor.z, ox: doorOut[0], oz: doorOut[1] } },
    exit: { x: r2(gateDoor.x), z: r2(gateDoor.z), line: r2(Z0 - WALL / 2 - 0.5) },
    court: { x0: r2(gx - COURT_W / 2), x1: r2(gx + COURT_W / 2), z0: r2(Z0 - COURT_D), z1: r2(Z0 - WALL / 2) },
  };
}

export function footprint(p) {
  const turn = p.a === 1;
  let ax = 0.44;
  let az = 0.44;
  let x0 = -ax;
  let x1 = ax;
  let z0 = -az;
  let z1 = az;
  if (p.t === "barrel") {
    x0 = z0 = -0.39;
    x1 = z1 = 0.39;
  } else if (p.t === "cart") {
    const lo = p.f === 1 ? -0.85 : -1.75;
    const hi = p.f === 1 ? 1.75 : 0.85;
    if (turn) {
      x0 = lo;
      x1 = hi;
      z0 = -0.65;
      z1 = 0.65;
    } else {
      x0 = -0.65;
      x1 = 0.65;
      z0 = lo;
      z1 = hi;
    }
  } else if (p.t === "barricade") {
    ax = turn ? 1.05 : 0.13;
    az = turn ? 0.13 : 1.05;
    x0 = -ax;
    x1 = ax;
    z0 = -az;
    z1 = az;
  } else if (p.t === "coffin") {
    ax = turn ? 1.0 : 0.53;
    az = turn ? 0.53 : 1.0;
    x0 = -ax;
    x1 = ax;
    z0 = -az;
    z1 = az;
  }
  return { x0: p.x + x0, x1: p.x + x1, z0: p.z + z0, z1: p.z + z1 };
}

const byData = new WeakMap();
const recent = [];

export function levelOf(data) {
  if (!data || typeof data !== "object") return undefined;
  let level = byData.get(data);
  if (level) return level;
  for (let i = 0; i < recent.length; i++) {
    const l = recent[i];
    if (l.seed === data.seed && l.players === data.players && l.v === data.id && l.floor === (data.floor ?? 1)) {
      level = l;
      break;
    }
  }
  if (!level) {
    level = makeLevel(data);
    recent.push(level);
    if (recent.length > 24) recent.shift();
  }
  byData.set(data, level);
  return level;
}

export function cellOf(level, x, z) {
  const c = Math.floor((x - level.x0) / level.cell);
  const r = Math.floor((z - level.z0) / level.cell);
  if (c < 0 || r < 0 || c >= level.cols || r >= level.rows) return -1;
  return r * level.cols + c;
}

export function inCage(level, x, z) {
  const half = level.cell / 2 - 0.1;
  return Math.abs(x - level.cage.x) < half && Math.abs(z - level.cage.z) < half;
}
