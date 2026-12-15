import { WordBombError, solves, type HostedGame, type HostedPlayer, type SyllablePool } from "@wordbombio/sdk";
import type { Ent } from "@wordbombio/sdk/world";
import { ASLEEP, CAGED, CHASE, ESCAPED, FEAST, FREE, HUNT, PATROL, STUNNED } from "../client/world.js";
import { BEACON_REACH, CAGE_DOOR, CAGE_REACH, GATE, RADIUS, WARD_REACH, WARDEN_R, beaconsFor, levelOf, type Level, type LevelKey } from "../client/level.js";
import { Nav } from "./nav.js";

export const options = {
  minutes: { type: "number", label: "Match length (minutes)", min: 3, max: 10, default: 6 },
  warden: {
    type: "choice",
    label: "Warden",
    choices: [
      { value: "calm", label: "Calm" },
      { value: "normal", label: "Normal" },
      { value: "relentless", label: "Relentless" },
    ],
    default: "normal",
  },
  prompts: {
    type: "choice",
    label: "Prompts",
    choices: [
      { value: "easy", label: "Easy" },
      { value: "normal", label: "Normal" },
      { value: "hard", label: "Hard" },
    ],
    default: "normal",
  },
} as const;

export type Difficulty = "easy" | "normal" | "hard";
export type Pools = Record<Difficulty, SyllablePool>;
export type Prompts = Record<string, string>;

export interface Beacon {
  need: number;
  have: number;
  lit: boolean;
  p: Prompts;
}

export interface Person {
  s: number;
  score: number;
  caught: number;
  words: number;
}

export interface State {
  phase: "wait" | "dark" | "escape";
  level: number;
  endsAt: number;
  wakeAt: number;
  darkUntil: number;
  gate: boolean;
  beacons: Beacon[];
  cage: { p: Prompts; openUntil: number };
  ward: { p: Prompts };
  people: Record<string, Person>;
}

export interface View {
  wardAt: number;
}

export type Game = HostedGame<State, View, typeof options, LevelKey>;

export const WAKE_MS = 12_000;
export const WARD_MS = 20_000;
export const STUN_MS = 4_000;
export const CAGE_OPEN_MS = 4_500;
export const FEAST_MS = 2_200;
export const DARK_MS = 7_000;
export const END_MS = 2_500;
export const CATCH = WARDEN_R + RADIUS + 0.12;
export const SPEEDS: Record<number, number> = { [PATROL]: 2.5, [HUNT]: 3.6, [CHASE]: 4.75 };
export const PACE: Record<"calm" | "normal" | "relentless", number> = { calm: 0.86, normal: 1, relentless: 1.1 };
export const POINTS = { letter: 1, word: 10, light: 20, rescue: 30, ward: 15, escape: 60, caught: -15 };

const BRAIN_MS = 100;
const PASSING = new Set(["GAME_SERVER_DOWN", "RATE_LIMITED", "TIMEOUT"]);
const EASIER: Record<Difficulty, Difficulty> = { easy: "easy", normal: "easy", hard: "normal" };

interface Noise {
  x: number;
  z: number;
  at: number;
}

interface Brain {
  chase: string;
  seen: Noise | null;
  noise: Noise | null;
  goal: { x: number; z: number } | null;
  stunUntil: number;
  feastUntil: number;
  avoidCageUntil: number;
  stuckSid: string;
  stuckSince: number;
  stuckD: number;
  skip: Map<string, number>;
}

const blank = (): Brain => ({ chase: "", seen: null, noise: null, goal: null, stunUntil: 0, feastUntil: 0, avoidCageUntil: 0, stuckSid: "", stuckSince: 0, stuckD: 0, skip: new Map() });

const fresh = (): State => ({
  phase: "wait",
  level: 0,
  endsAt: 0,
  wakeAt: 0,
  darkUntil: 0,
  gate: false,
  beacons: [],
  cage: { p: {}, openUntil: 0 },
  ward: { p: {} },
  people: {},
});

export const fits = (word: string, prompt: string | undefined): boolean => !!prompt && solves(word, prompt);
export const promptFor = (p: Prompts, language: string): string => p[language] || Object.values(p).find(Boolean) || "";
export const STUCK_MS = 2_500;
export const SKIP_MS = 6_000;
export const EMPTY_MS = 5_000;
const CAGE_HALF = 4;
const BAND = 0.7;
export const SPAWN_GAP = 0.95;
const DOOR_HALF = 1.75;

type Spot = { x: number; z: number };

export function clearAt(level: Level, x: number, z: number, r: number): boolean {
  return level.solids.every((q) => {
    if ("r" in q) return (x - q.x) ** 2 + (z - q.z) ** 2 >= (q.r + r) ** 2;
    const cx = Math.max(q.x - q.w / 2, Math.min(x, q.x + q.w / 2));
    const cz = Math.max(q.z - q.h / 2, Math.min(z, q.z + q.h / 2));
    return (x - cx) ** 2 + (z - cz) ** 2 >= r * r;
  });
}

const spawnGrid = new WeakMap<Level, Spot[]>();

export function spawnFor(level: Level, taken: Spot[]): Spot {
  let grid = spawnGrid.get(level);
  if (!grid) {
    const cx = level.spawn.x;
    const cz = level.spawn.z + 0.6;
    const out: Spot[] = [];
    for (let i = -3; i <= 3; i++) {
      for (let j = -3; j <= 3; j++) {
        const x = level.spawn.x + i * 1.0 + 0.5 * (j & 1);
        const z = level.spawn.z + j * 1.0;
        if (Math.abs(x - level.spawn.x) > 3.1 || Math.abs(z - level.spawn.z) > 3.1) continue;
        if (clearAt(level, x, z, RADIUS + 0.05)) out.push({ x, z });
      }
    }
    out.sort((a, b) => (a.x - cx) ** 2 + (a.z - cz) ** 2 - ((b.x - cx) ** 2 + (b.z - cz) ** 2));
    spawnGrid.set(level, (grid = out));
  }
  for (const p of grid) {
    if (taken.some((q) => (q.x - p.x) ** 2 + (q.z - p.z) ** 2 < SPAWN_GAP * SPAWN_GAP)) continue;
    return p;
  }
  return grid[taken.length % Math.max(1, grid.length)] ?? { x: level.spawn.x, z: level.spawn.z };
}

export function cageSpot(level: Level, n: number): Spot {
  const k = n % 22;
  const inner = k < 6;
  const a = inner ? (k * Math.PI) / 3 + (n >= 22 ? Math.PI / 6 : 0) : ((k - 6) * Math.PI) / 8;
  const r = inner ? 1.2 : 2.6;
  return { x: level.cage.x + Math.cos(a) * r, z: level.cage.z + Math.sin(a) * r };
}

export function dungeon(pools: Pools, seed: () => number = () => Math.floor(Math.random() * 2 ** 31), rand: () => number = Math.random) {
  return (game: Game): void => {
    const world = game.world;
    if (!game.resumed || !game.started) game.state = fresh();
    const state = () => game.state;
    let level: Level;
    let nav: Nav;
    let made = 0;
    const brains = new Map<number, Brain>();
    let nextDark = 0;

    const seated = () => [...game.players.values()].filter((p) => !p.spectating);
    const explorer = (sid: string): Ent | undefined => world.all("explorer").find((e) => e.owner === sid);
    const wardens = (): Ent[] => world.all("warden");
    const brainOf = (w: Ent): Brain => {
      let b = brains.get(w.id);
      if (!b) brains.set(w.id, (b = blank()));
      return b;
    };
    const door = (n: number): Ent | undefined => world.all("door").find((e) => e.n === n);
    const syncShut = () => {
      const mask = closed();
      for (const e of world.all("explorer")) if (e.shut !== mask) world.set(e, { shut: mask });
      for (const e of world.all("warden")) if (e.shut !== mask) world.set(e, { shut: mask });
    };
    const setDoor = (n: number, open: number) => {
      const d = door(n);
      if (!d || d.open === open) return;
      world.set(d, { open });
      syncShut();
    };
    const closed = () => {
      let mask = 0;
      for (const d of world.all("door")) if (!d.open) mask |= 1 << Number(d.n);
      return mask;
    };
    const person = (sid: string): Person => (state().people[sid] ??= { s: FREE, score: 0, caught: 0, words: 0 });
    const clearOf = (x: number, z: number, r: number) => clearAt(level, x, z, r);
    const freeSpawn = (taken: Spot[]) => spawnFor(level, taken);
    const cageSlot = (n: number) => cageSpot(level, n);
    const doorSide = (x: number, z: number) => {
      const d = level.cage.door;
      return (x - d.x) * d.ox + (z - d.z) * d.oz;
    };
    const inCell = (x: number, z: number) => Math.abs(x - level.cage.x) < CAGE_HALF && Math.abs(z - level.cage.z) < CAGE_HALF;
    const insideCage = (x: number, z: number) => inCell(x, z) && doorSide(x, z) < 0;
    const lastSpot = new Map<string, { x: number; z: number }>();
    let emptySince = 0;

    const build = (players: number) => {
      made++;
      world.data = { seed: seed(), players: Math.max(1, players), id: game.match * 100 + (made % 100) };
      const next = levelOf(world.data);
      if (!next) throw new Error("no dungeon");
      level = next;
      nav = new Nav(level);
      for (const e of world.all("door")) world.remove(e);
      for (const e of world.all("warden")) world.remove(e);
      for (const d of level.doors) world.spawn("door", { x: d.x, z: d.z, n: d.n, open: 0 });
      syncShut();
      brains.clear();
      for (const l of level.lairs) world.spawn("warden", { x: l.x, z: l.z, mode: ASLEEP, tx: l.x, tz: l.z, spd: 0, shut: closed() });
      const taken: { x: number; z: number }[] = [];
      for (const e of world.all("explorer")) {
        const p = freeSpawn(taken);
        taken.push(p);
        world.set(e, { ...p, mode: FREE, talk: 0 });
      }
      lastSpot.clear();
      state().level = level.v;
    };

    const resume = () => {
      const data = levelOf(world.data);
      if (!data) return false;
      level = data;
      nav = new Nav(level);
      return true;
    };

    if (!(game.resumed && resume())) build(4);
    const lobbyDoors = () => {
      for (const d of level.doors) setDoor(d.n, 1);
    };
    if (!game.started) lobbyDoors();

    const drop = (sid: string) => {
      const e = explorer(sid);
      if (e) lastSpot.set(sid, { x: e.x, z: e.z });
      world.drop(sid);
    };
    const comeback = (sid: string): { x: number; z: number; mode: number } => {
      const s = state();
      const st = s.people[sid]?.s ?? FREE;
      const live = s.phase !== "wait" && !!s.endsAt;
      if (live && st === CAGED) return { ...cageSlot(world.all("explorer").filter((x) => x.mode === CAGED).length), mode: CAGED };
      if (live && st === ESCAPED) {
        const c = level.court;
        return { x: (c.x0 + c.x1) / 2 + (rand() - 0.5) * 4, z: (c.z0 + c.z1) / 2, mode: ESCAPED };
      }
      const last = lastSpot.get(sid);
      lastSpot.delete(sid);
      if (live && last && clearOf(last.x, last.z, RADIUS)) return { ...last, mode: FREE };
      return { ...freeSpawn(world.all("explorer")), mode: FREE };
    };
    const place = (player: HostedPlayer) => {
      if (player.spectating) {
        drop(player.sid);
        return;
      }
      person(player.sid);
      if (explorer(player.sid)) return;
      world.spawn("explorer", { owner: player.sid, ...comeback(player.sid), shut: closed() });
      if (game.started) fill();
    };

    game.on("join", ({ player }) => place(player));
    game.on("change", ({ player }) => place(player));
    game.on("leave", ({ player }) => drop(player.sid));
    game.on("languages", () => {
      if (game.started) void ready().then(fill);
    });

    const poolFor = (easy: boolean) => {
      const d = game.options.prompts;
      return pools[easy ? EASIER[d] : d];
    };
    const roll = (easy: boolean, language: string, avoid: string[]) => poolFor(easy).take(language, avoid)?.syllable ?? "";
    const showing = (language: string) => {
      const s = state();
      const out = s.beacons.map((b) => b.p[language] ?? "");
      out.push(s.cage.p[language] ?? "", s.ward.p[language] ?? "");
      return out.filter(Boolean);
    };
    const fill = () => {
      const s = state();
      for (const language of game.languages) {
        for (const b of s.beacons) if (!b.lit && !b.p[language]) b.p[language] = roll(false, language, showing(language));
        if (!s.cage.p[language]) s.cage.p[language] = roll(true, language, showing(language));
        if (!s.ward.p[language]) s.ward.p[language] = roll(true, language, showing(language));
      }
    };
    const ready = () =>
      Promise.all(
        game.languages.flatMap((language) => [poolFor(false).ready(language).catch(() => {}), poolFor(true).ready(language).catch(() => {})]),
      );

    const noise = (x: number, z: number) => {
      let best: Brain | null = null;
      let bestD = Infinity;
      for (const w of wardens()) {
        const b = brainOf(w);
        const d = (w.x - x) ** 2 + (w.z - z) ** 2 + (b.chase ? 400 : 0);
        if (d < bestD) {
          bestD = d;
          best = b;
        }
      }
      if (best) best.noise = { x, z, at: game.now() };
    };

    const finish = () => {
      const signal = game.signal;
      const s = state();
      const ranked = seated()
        .map((p) => p.sid)
        .filter((sid) => s.people[sid])
        .sort((a, b) => {
          const pa = s.people[a];
          const pb = s.people[b];
          const ea = pa.s === ESCAPED ? 1 : 0;
          const eb = pb.s === ESCAPED ? 1 : 0;
          return eb - ea || pb.score - pa.score;
        });
      const scores: Record<string, number> = {};
      for (const sid of ranked) scores[sid] = s.people[sid].score;
      const escaped = ranked.some((sid) => s.people[sid].s === ESCAPED);
      const ending = !ranked.length ? game.abort() : escaped ? game.end({ ranking: ranked, scores }) : game.end({ ranking: ranked, outcome: "loss", scores });
      ending.catch((e) => {
        if (!signal.aborted && e instanceof WordBombError && PASSING.has(e.code)) game.after(3_000, finish);
      });
    };

    let ending = false;

    const setMode = (e: Ent, mode: number) => {
      if (e.mode !== mode) world.set(e, { mode });
    };

    const cageOne = (sid: string, e: Ent) => {
      const p = person(sid);
      p.s = CAGED;
      p.caught++;
      p.score += POINTS.caught;
      const n = world.all("explorer").filter((x) => x.mode === CAGED).length;
      world.set(e, { ...cageSlot(n), mode: CAGED, talk: 0 });
      game.emit("caught", { sid });
    };

    const sees = (w: Ent, e: Ent, dark: boolean): boolean => {
      const dx = e.x - w.x;
      const dz = e.z - w.z;
      const d = Math.sqrt(dx * dx + dz * dz);
      if (d > 11) return false;
      if (!nav.seesThrough(w.x, w.z, e.x, e.z)) return false;
      if (d < 4.5) return true;
      if (state().gate && d < 9) return true;
      if (e.talk && d < 7.5) return true;
      if (d >= 10) return false;
      if (!dark) {
        for (const t of level.torches) {
          const tx = t.x + t.nx * 0.56;
          const tz = t.z + t.nz * 0.56;
          const q = (e.x - tx) ** 2 + (e.z - tz) ** 2;
          if (q < 30 && nav.seesThrough(tx, tz, e.x, e.z)) return true;
        }
      }
      for (let i = 0; i < level.beacons.length; i++) {
        if (!state().beacons[i]?.lit) continue;
        const b = level.beacons[i];
        if ((e.x - b.x) ** 2 + (e.z - b.z) ** 2 < 42 && nav.seesThrough(b.x, b.z, e.x, e.z)) return true;
      }
      return false;
    };

    const patrolGoal = (w: Ent, brain: Brain, free: Ent[]) => {
      const now = game.now();
      const others: { x: number; z: number }[] = [];
      for (const o of wardens()) {
        if (o.id === w.id) continue;
        others.push(brainOf(o).goal ?? o);
      }
      const options: { x: number; z: number }[] = [];
      for (let r = 0; r < level.rows; r++) {
        for (let c = 0; c < level.cols; c++) {
          if (c === level.cage.c && r === level.cage.r) continue;
          const x = level.x0 + (c + 0.5) * level.cell;
          const z = level.z0 + (r + 0.5) * level.cell;
          if (now < brain.avoidCageUntil && Math.abs(x - level.cage.x) + Math.abs(z - level.cage.z) < level.cell * 2.1) continue;
          if (Math.abs(x - w.x) + Math.abs(z - w.z) < level.cell * 0.9) continue;
          if (others.some((o) => Math.abs(x - o.x) + Math.abs(z - o.z) < level.cell * 1.5)) continue;
          options.push({ x, z });
        }
      }
      if (!options.length) return null;
      const near = free.length ? free[Math.floor(rand() * free.length)] : null;
      if (near && rand() < 0.6) {
        options.sort((a, b) => Math.abs(a.x - near.x) + Math.abs(a.z - near.z) - (Math.abs(b.x - near.x) + Math.abs(b.z - near.z)));
        return options[Math.floor(rand() * Math.min(5, options.length))];
      }
      return options[Math.floor(rand() * options.length)];
    };

    const think = (w: Ent, brain: Brain, free: Ent[], dark: boolean) => {
      const s = state();
      const now = game.now();
      let mode: number = PATROL;
      let goal: { x: number; z: number } | null = null;
      if (now < s.wakeAt) mode = ASLEEP;
      else if (now < brain.stunUntil) mode = STUNNED;
      else if (now < brain.feastUntil) mode = FEAST;
      else {
        let best: Ent | null = null;
        let bestD = Infinity;
        for (const [sid, until] of brain.skip) if (until <= now) brain.skip.delete(sid);
        for (const e of free) {
          if (!e.owner || s.people[e.owner]?.s !== FREE || brain.skip.has(e.owner) || inCell(e.x, e.z) || !sees(w, e, dark)) continue;
          const d = (e.x - w.x) ** 2 + (e.z - w.z) ** 2 - (e.owner === brain.chase ? 6 : 0);
          if (d < bestD) {
            bestD = d;
            best = e;
          }
        }
        if (best) {
          if (brain.chase !== best.owner) game.emit("spotted", { sid: best.owner });
          brain.chase = best.owner ?? "";
          brain.seen = { x: best.x, z: best.z, at: now };
          brain.noise = null;
          mode = CHASE;
          goal = { x: best.x, z: best.z };
        } else {
          brain.chase = "";
          const near = (n: Noise) => (n.x - w.x) ** 2 + (n.z - w.z) ** 2 < 1.2;
          if (brain.seen && (now - brain.seen.at > 7_000 || near(brain.seen))) brain.seen = null;
          if (brain.noise && (now - brain.noise.at > 9_000 || near(brain.noise))) brain.noise = null;
          const lead = brain.seen ?? brain.noise;
          if (lead) {
            mode = HUNT;
            goal = lead;
          } else {
            if (!brain.goal || (brain.goal.x - w.x) ** 2 + (brain.goal.z - w.z) ** 2 < 2) brain.goal = patrolGoal(w, brain, free);
            goal = brain.goal;
          }
        }
      }
      if (mode === ASLEEP || mode === STUNNED || mode === FEAST || !goal) {
        world.set(w, { mode, tx: w.x, tz: w.z, spd: 0 });
        return;
      }
      const step = nav.next(w.x, w.z, goal.x, goal.z, closed()) ?? (mode === CHASE ? goal : null);
      if (!step) {
        brain.goal = null;
        brain.noise = null;
        brain.seen = null;
        world.set(w, { mode, tx: w.x, tz: w.z, spd: 0 });
        return;
      }
      const pace = PACE[game.options.warden] * (s.gate ? 1.08 : 1) * (dark ? 1.06 : 1);
      world.set(w, { mode, tx: step.x, tz: step.z, spd: SPEEDS[mode] * pace });
      if (mode !== CHASE) return;
      const gap = Math.hypot(goal.x - w.x, goal.z - w.z);
      if (brain.stuckSid !== brain.chase || gap < brain.stuckD - 0.3) {
        brain.stuckSid = brain.chase;
        brain.stuckSince = now;
        brain.stuckD = gap;
      } else if (now - brain.stuckSince > STUCK_MS && gap > CATCH) {
        brain.skip.set(brain.chase, now + SKIP_MS);
        Object.assign(brain, { chase: "", seen: null, goal: null, stuckSid: "" });
      }
      for (const e of free) {
        if (!e.owner || s.people[e.owner]?.s !== FREE) continue;
        const dx = e.x - w.x;
        const dz = e.z - w.z;
        if (dx * dx + dz * dz > CATCH * CATCH) continue;
        cageOne(e.owner, e);
        Object.assign(brain, { feastUntil: now + FEAST_MS, avoidCageUntil: now + 12_000, chase: "", seen: null, noise: null, goal: null });
        world.set(w, { mode: FEAST, tx: w.x, tz: w.z, spd: 0 });
        break;
      }
    };

    const thinkAll = () => {
      const s = state();
      const dark = game.now() < s.darkUntil;
      const free = world.all("explorer").filter((e) => e.owner && s.people[e.owner]?.s === FREE);
      for (const w of wardens()) think(w, brainOf(w), free, dark);
    };

    const shutCage = () => {
      const d = level.cage.door;
      const lateral = (x: number, z: number) => Math.abs((x - d.x) * d.oz - (z - d.z) * d.ox);
      for (const e of world.all("explorer")) {
        if (!e.owner) continue;
        const side = doorSide(e.x, e.z);
        const inBand = Math.abs(side) < BAND && lateral(e.x, e.z) < DOOR_HALF;
        const inside = inCell(e.x, e.z) && side < 0;
        if (inBand) {
          const to = inside ? -BAND : BAND;
          world.set(e, { x: e.x + d.ox * (to - side), z: e.z + d.oz * (to - side) });
        }
        if (!inside) continue;
        const p = person(e.owner);
        if (p.s === FREE) {
          p.s = CAGED;
          game.emit("caught", { sid: e.owner, self: true });
        }
        setMode(e, CAGED);
      }
      for (const w of wardens()) {
        const near = Math.abs(doorSide(w.x, w.z)) < WARDEN_R + 0.2 && lateral(w.x, w.z) < DOOR_HALF;
        if (!inCell(w.x, w.z) && !near) continue;
        const out = WARDEN_R + 0.35;
        world.set(w, { x: d.x + d.ox * out, z: d.z + d.oz * out, tx: d.x + d.ox * out, tz: d.z + d.oz * out });
        brainOf(w).goal = null;
      }
      setDoor(CAGE_DOOR, 0);
    };

    const tick = () => {
      const s = state();
      if (s.phase === "wait" || ending) return;
      const now = game.now();
      const cageDoor = door(CAGE_DOOR);
      if (cageDoor?.open) {
        for (const e of world.all("explorer")) {
          const p = e.owner ? s.people[e.owner] : undefined;
          if (p && p.s === CAGED && !insideCage(e.x, e.z)) p.s = FREE;
        }
      }
      if (cageDoor?.open && now >= s.cage.openUntil) shutCage();
      for (const e of world.all("explorer")) {
        if (!e.owner) continue;
        const p = s.people[e.owner];
        if (!p) continue;
        if (p.s === FREE && s.gate && e.z < level.exit.line) {
          p.s = ESCAPED;
          p.score += POINTS.escape;
          game.emit("escaped", { sid: e.owner });
        }
        setMode(e, p.s);
      }
      if (s.phase === "dark" && !s.gate && now >= nextDark) {
        nextDark = now + 70_000 + rand() * 40_000;
        if (now > s.wakeAt + 20_000) {
          s.darkUntil = now + DARK_MS;
          game.emit("dark", { until: s.darkUntil });
        }
      }
      thinkAll();
      const people = seated().filter((p) => s.people[p.sid] && explorer(p.sid));
      const free = people.filter((p) => s.people[p.sid].s === FREE);
      const leaving = !!door(CAGE_DOOR)?.open && people.some((p) => s.people[p.sid].s === CAGED);
      if (people.length) emptySince = 0;
      else if (!emptySince) emptySince = now;
      const empty = !people.length && now - emptySince >= EMPTY_MS;
      if ((people.length > 0 && free.length === 0 && !leaving) || empty || now >= s.endsAt) {
        ending = true;
        const out = people.filter((p) => s.people[p.sid].s === ESCAPED).length;
        game.emit("over", { why: now >= s.endsAt ? "time" : empty ? "empty" : out ? "out" : "caught", out, of: people.length });
        for (const w of wardens()) world.set(w, out ? { tx: w.x, tz: w.z, spd: 0 } : { mode: FEAST, tx: w.x, tz: w.z, spd: 0 });
        game.after(END_MS, finish);
      }
    };

    game.on("start", () => {
      const s = state();
      ending = false;
      emptySince = 0;
      if (!s.endsAt) {
        const players = seated().length;
        build(players);
        const { need } = beaconsFor(players);
        const now = game.now();
        game.state = {
          ...fresh(),
          phase: "dark",
          level: level.v,
          endsAt: now + game.options.minutes * 60_000,
          wakeAt: now + WAKE_MS,
          beacons: level.beacons.map(() => ({ need, have: 0, lit: false, p: {} })),
        };
        for (const p of seated()) person(p.sid);
        for (const sid of game.players.keys()) game.view(sid).wardAt = 0;
        nextDark = now + 60_000 + rand() * 30_000;
        game.emit("begin", { level: level.v });
      }
      brains.clear();
      game.after(Math.max(0, state().wakeAt - game.now()), () => game.emit("wake", { n: wardens().length }));
      game.every(BRAIN_MS, tick);
      fill();
      void ready().then(() => {
        if (game.started) fill();
      });
    });

    game.on("stop", () => {
      const s = state();
      s.endsAt = 0;
      s.phase = "wait";
      s.darkUntil = 0;
      ending = false;
      for (const w of wardens()) world.set(w, { mode: ASLEEP, tx: w.x, tz: w.z, spd: 0 });
      lobbyDoors();
      for (const e of world.all("explorer")) world.set(e, { mode: FREE });
      for (const p of Object.values(s.people)) p.s = FREE;
    });

    game.on("submit", ({ player, word, valid }) => {
      const s = state();
      const nope = (why: string) => game.emit("nope", { word, why }, { to: player.sid });
      if (s.phase === "wait" || ending) return nope("wait");
      const e = explorer(player.sid);
      const p = s.people[player.sid];
      if (!e || !p) return nope("watching");
      if (p.s !== FREE) return nope(p.s === CAGED ? "caged" : "escaped");
      if (!valid) return nope("invalid");
      if (game.used.has(word)) return nope("used");
      const now = game.now();
      const language = player.language;
      let did = false;

      for (let i = 0; i < level.beacons.length; i++) {
        const b = level.beacons[i];
        const beacon = s.beacons[i];
        if (!beacon || beacon.lit) continue;
        if ((e.x - b.x) ** 2 + (e.z - b.z) ** 2 > BEACON_REACH ** 2) continue;
        if (!fits(word, promptFor(beacon.p, language))) continue;
        did = true;
        beacon.have++;
        p.words++;
        p.score += POINTS.word + word.length * POINTS.letter;
        noise(b.x, b.z);
        if (beacon.have >= beacon.need) {
          beacon.lit = true;
          beacon.p = {};
          p.score += POINTS.light;
          game.emit("lit", { i, sid: player.sid });
          if (s.beacons.every((x) => x.lit)) {
            s.gate = true;
            s.phase = "escape";
            setDoor(GATE, 1);
            game.emit("gate", {});
          }
        } else {
          beacon.p[language] = roll(false, language, showing(language));
          game.emit("beacon", { i, sid: player.sid, word });
        }
        break;
      }

      const d = level.cage.door;
      const caged = world.all("explorer").filter((x) => x.owner && (s.people[x.owner]?.s === CAGED || insideCage(x.x, x.z))).length;
      const outside = (e.x - d.x) * d.ox + (e.z - d.z) * d.oz > 0;
      if (caged > 0 && outside && (e.x - d.x) ** 2 + (e.z - d.z) ** 2 < CAGE_REACH ** 2 && fits(word, promptFor(s.cage.p, language))) {
        did = true;
        p.score += POINTS.rescue * caged;
        s.cage.openUntil = now + CAGE_OPEN_MS;
        setDoor(CAGE_DOOR, 1);
        s.cage.p[language] = roll(true, language, showing(language));
        noise(d.x, d.z);
        game.emit("freed", { sid: player.sid, n: caged });
      }

      const view = game.view(player.sid);
      if ((view.wardAt ?? 0) <= now && fits(word, promptFor(s.ward.p, language))) {
        did = true;
        view.wardAt = now + WARD_MS;
        s.ward.p[language] = roll(true, language, showing(language));
        let hit = false;
        for (const w of wardens()) {
          if (w.mode === ASLEEP) continue;
          const dx = w.x - e.x;
          const dz = w.z - e.z;
          if (dx * dx + dz * dz >= WARD_REACH * WARD_REACH || !nav.seesThrough(e.x, e.z, w.x, w.z)) continue;
          hit = true;
          Object.assign(brainOf(w), { stunUntil: now + STUN_MS, chase: "", seen: null });
          world.set(w, { mode: STUNNED, tx: w.x, tz: w.z, spd: 0 });
        }
        if (hit) p.score += POINTS.ward;
        else noise(e.x, e.z);
        game.emit("ward", { sid: player.sid, hit, x: e.x, z: e.z });
      }

      if (did) game.used.add(word);
      else nope("fit");
    });
  };
}
