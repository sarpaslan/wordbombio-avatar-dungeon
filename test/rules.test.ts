import { test } from "node:test";
import assert from "node:assert/strict";
import { createTestGame, createTestWords } from "@wordbombio/sdk/testing";
import def, { CAGED, ESCAPED, FREE } from "../client/world.js";
import { CAGE_DOOR, RADIUS, levelOf, makeLevel, random } from "../client/level.js";
import { CATCH, SPAWN_GAP, cageSpot, clearAt, dungeon, options, spawnFor, type Game, type Pools } from "../src/dungeon.js";
import { Nav } from "../src/nav.js";

function open(seed: number, players: number) {
  const words = createTestWords();
  const pools: Pools = {
    easy: words.pool({ difficulty: [0, 0.3], length: [2, 3] }),
    normal: words.pool({ difficulty: [0.3, 0.6] }),
    hard: words.pool({ difficulty: [0.6, 0.9] }),
  };
  return createTestGame(dungeon(pools, () => seed, random(seed * 7 + 1)), {
    world: def,
    words,
    players: Array.from({ length: players }, (_, i) => ({ name: `P${i}` })),
    options: { defs: options, values: { minutes: 10, warden: "normal", prompts: "normal" } },
  });
}

type T = ReturnType<typeof open>;

const game = (t: T) => t.game as unknown as Game;
const level = (t: T) => {
  const data = levelOf(t.game.world.data);
  assert.ok(data);
  return data;
};
const ex = (t: T, sid: string) => {
  const e = t.game.world.all("explorer").find((x) => x.owner === sid);
  assert.ok(e, `${sid} walks`);
  return e;
};
const move = (t: T, sid: string, x: number, z: number) => t.game.world.set(ex(t, sid), { x, z });
const cageDoor = (t: T) => t.game.world.all("door").find((d) => d.n === CAGE_DOOR);
const side = (t: T, x: number, z: number) => {
  const d = level(t).cage.door;
  return (x - d.x) * d.ox + (z - d.z) * d.oz;
};
const inside = (t: T, x: number, z: number) => {
  const c = level(t).cage;
  return Math.abs(x - c.x) < 4 && Math.abs(z - c.z) < 4 && side(t, x, z) < 0;
};
let serial = 0;
const wordFor = (prompt: string) => `${prompt}${"QWXZ"[serial % 4]}${String.fromCharCode(65 + (serial++ % 26))}`.toLowerCase();

async function begin(t: T) {
  t.start();
  await t.settle();
  t.advance(200);
  await t.settle();
  t.advance(100);
}

const sleep = (t: T) => {
  game(t).state.wakeAt = t.now() + 3_600_000;
};

const cage = (t: T, sid: string) => {
  const lv = level(t);
  game(t).state.people[sid].s = CAGED;
  t.game.world.set(ex(t, sid), { x: lv.cage.x, z: lv.cage.z, mode: CAGED });
};

const rescue = (t: T, by: string) => {
  const d = level(t).cage.door;
  move(t, by, d.x + d.ox * 1.3, d.z + d.oz * 1.3);
  t.submit(by, wordFor(game(t).state.cage.p["en-US"] ?? ""));
  assert.equal(cageDoor(t)?.open, 1, "the cage opens");
};

const shutSoon = (t: T) => {
  const left = game(t).state.cage.openUntil - t.now();
  t.advance(Math.max(0, left - 60));
};

test("a Warden that sees a player it can't path to still closes in and catches them", async () => {
  let checked = 0;
  for (let seed = 1; seed <= 40 && checked < 3; seed++) {
    const lv = makeLevel({ seed, players: 2 });
    const nav = new Nav(lv);
    let spot: { x: number; z: number; wx: number; wz: number } | null = null;
    for (let x = lv.x0 + 1; x < lv.x0 + lv.cols * lv.cell - 1 && !spot; x += 0.25) {
      for (let z = lv.z0 + 1; z < lv.z0 + lv.rows * lv.cell - 1 && !spot; z += 0.25) {
        if (!clearAt(lv, x, z, RADIUS + 0.02) || nav.path(lv.lairs[0].x, lv.lairs[0].z, x, z, 1 << CAGE_DOOR) !== null) continue;
        const c = lv.cage;
        if (Math.abs(x - c.x) < 4.3 && Math.abs(z - c.z) < 4.3) continue;
        for (const [dx, dz] of [[2, 0], [-2, 0], [0, 2], [0, -2]]) {
          const wx = x + dx;
          const wz = z + dz;
          if (nav.path(lv.lairs[0].x, lv.lairs[0].z, wx, wz, 1 << CAGE_DOOR) && nav.seesThrough(wx, wz, x, z) && clearAt(lv, wx, wz, 0.6)) {
            spot = { x, z, wx, wz };
            break;
          }
        }
      }
    }
    if (!spot) continue;
    const t = open(seed, 2);
    await begin(t);
    const g = game(t);
    move(t, "s1", spot.x, spot.z);
    move(t, "s2", level(t).spawn.x, level(t).spawn.z);
    const w = t.game.world.all("warden")[0];
    t.game.world.set(w, { x: spot.wx, z: spot.wz });
    g.state.wakeAt = t.now();
    const from = { x: w.x, z: w.z };
    for (let i = 0; i < 150 && g.state.people.s1.s === FREE; i++) t.advance(100);
    const a = ex(t, "s1");
    const near = Math.hypot(w.x - a.x, w.z - a.z);
    assert.ok(g.state.people.s1.s === CAGED || Math.hypot(w.x - from.x, w.z - from.z) > 0.5, `seed ${seed}: the Warden doesn't freeze (caught or moved on), distance ${near.toFixed(2)} vs catch ${CATCH.toFixed(2)}`);
    checked++;
  }
  assert.ok(checked > 0, "found pockets to test");
});

test("a free player in the doorway when the cage shuts ends up clearly inside and caught, or clearly outside and free", async () => {
  for (const at of [-0.05, 0.05, -0.4, 0.4]) {
    const t = open(7, 3);
    await begin(t);
    sleep(t);
    const g = game(t);
    const d = level(t).cage.door;
    cage(t, "s2");
    t.advance(200);
    rescue(t, "s1");
    move(t, "s2", d.x + d.ox * 3, d.z + d.oz * 3);
    shutSoon(t);
    move(t, "s1", d.x + d.ox * at, d.z + d.oz * at);
    t.advance(400);
    assert.equal(cageDoor(t)?.open, 0, "the cage is shut");
    const a = ex(t, "s1");
    const s = side(t, a.x, a.z);
    if (at < 0) {
      assert.equal(g.state.people.s1.s, CAGED, `at ${at}: caught`);
      assert.ok(inside(t, a.x, a.z), `at ${at}: inside`);
    } else {
      assert.equal(g.state.people.s1.s, FREE, `at ${at}: free`);
      assert.ok(s > 0.4, `at ${at}: clear of the door (${s.toFixed(2)})`);
    }
    assert.ok(!(g.state.people.s1.s === FREE && inside(t, a.x, a.z)), "never free inside a shut cage");
  }
});

test("a caged player who steps out just before the cage shuts is free", async () => {
  const t = open(7, 3);
  await begin(t);
  sleep(t);
  const g = game(t);
  const d = level(t).cage.door;
  cage(t, "s2");
  t.advance(200);
  rescue(t, "s1");
  move(t, "s1", d.x + d.ox * 3, d.z + d.oz * 3 + 1);
  shutSoon(t);
  move(t, "s2", d.x + d.ox * 0.6, d.z + d.oz * 0.6);
  t.advance(30);
  t.advance(400);
  assert.equal(cageDoor(t)?.open, 0);
  assert.equal(g.state.people.s2.s, FREE);
  assert.equal(ex(t, "s2").mode, FREE);
});

test("the cage still opens for a word when someone stands inside it", async () => {
  const t = open(7, 2);
  await begin(t);
  sleep(t);
  const lv = level(t);
  const g = game(t);
  t.game.world.set(ex(t, "s2"), { x: lv.cage.x, z: lv.cage.z });
  g.state.people.s2.s = FREE;
  rescue(t, "s1");
});

test("spectating and coming back keeps a player where their status says", async () => {
  const t = open(7, 3);
  await begin(t);
  sleep(t);
  const g = game(t);
  const lv = level(t);

  cage(t, "s2");
  t.advance(200);
  t.change("s2", { spectating: true });
  t.advance(200);
  t.change("s2", { spectating: false });
  t.advance(200);
  const b = ex(t, "s2");
  assert.equal(g.state.people.s2.s, CAGED);
  assert.ok(inside(t, b.x, b.z), "a caged player comes back in the cage");

  move(t, "s1", lv.beacons[0].x + 2, lv.beacons[0].z);
  t.advance(200);
  const before = { x: ex(t, "s1").x, z: ex(t, "s1").z };
  t.change("s1", { spectating: true });
  t.advance(200);
  t.change("s1", { spectating: false });
  t.advance(200);
  const a = ex(t, "s1");
  assert.ok(Math.hypot(a.x - before.x, a.z - before.z) < 0.5, "a free player comes back where they left");

  g.state.people.s3.s = ESCAPED;
  t.game.world.set(ex(t, "s3"), { x: lv.exit.x, z: lv.court.z0 + 2, mode: ESCAPED });
  t.advance(200);
  t.change("s3", { spectating: true });
  t.advance(200);
  t.change("s3", { spectating: false });
  t.advance(200);
  assert.ok(ex(t, "s3").z < lv.exit.line, "an escaped player comes back outside");
});

test("a Warden in the cage when it shuts is put out past the door", async () => {
  const t = open(7, 3);
  await begin(t);
  sleep(t);
  const lv = level(t);
  const d = lv.cage.door;
  cage(t, "s2");
  t.advance(200);
  rescue(t, "s1");
  move(t, "s1", d.x + d.ox * 3, d.z + d.oz * 3);
  move(t, "s2", d.x + d.ox * 3 + d.oz * 1.5, d.z + d.oz * 3 + d.ox * 1.5);
  const w = t.game.world.all("warden")[0];
  t.game.world.set(w, { x: lv.cage.x + 1, z: lv.cage.z + 1, tx: lv.cage.x + 1, tz: lv.cage.z + 1 });
  shutSoon(t);
  t.advance(400);
  assert.equal(cageDoor(t)?.open, 0);
  assert.ok(side(t, w.x, w.z) > 0.5, "the Warden stands outside the shut cage");
});

test("the match doesn't end as caught while a freed player is still walking out of the open cage", async () => {
  const t = open(7, 2);
  await begin(t);
  sleep(t);
  const g = game(t);
  cage(t, "s2");
  t.advance(200);
  rescue(t, "s1");
  g.state.people.s1.s = CAGED;
  t.game.world.set(ex(t, "s1"), { mode: CAGED });
  t.advance(300);
  assert.ok(!t.events.some((e) => e.name === "over"), "no end while the cage stands open");
  const d = level(t).cage.door;
  move(t, "s2", d.x + d.ox * 2, d.z + d.oz * 2);
  t.advance(300);
  assert.equal(g.state.people.s2.s, FREE);
  assert.ok(!t.events.some((e) => e.name === "over"), "the freed player keeps the match going");
});

test("a missing prompt accepts nothing", async () => {
  const t = open(7, 2);
  await begin(t);
  sleep(t);
  const g = game(t);
  const lv = level(t);
  g.state.beacons[0].p = {};
  g.state.ward.p = {};
  move(t, "s1", lv.beacons[0].x + 1.3, lv.beacons[0].z);
  const from = t.events.length;
  t.submit("s1", "ab");
  t.advance(50);
  assert.equal(g.state.beacons[0].have, 0);
  assert.ok(t.events.slice(from).some((e) => e.name === "nope"), "the word is refused");
});

test("a match nobody plays in ends on its own", async () => {
  const t = open(7, 2);
  await begin(t);
  t.change("s1", { spectating: true });
  t.change("s2", { spectating: true });
  t.advance(7_000);
  assert.ok(t.events.some((e) => e.name === "over"), "the empty match ends");
});

test("caught players and spawning players each get their own spot", () => {
  for (let seed = 1; seed <= 60; seed++) {
    for (const players of [1, 4, 9, 16, 24]) {
      const lv = makeLevel({ seed, players });
      const slots = Array.from({ length: Math.min(players, 22) }, (_, n) => cageSpot(lv, n));
      for (let i = 0; i < slots.length; i++) {
        assert.ok(clearAt(lv, slots[i].x, slots[i].z, RADIUS), `seed ${seed}: cage slot ${i} is clear`);
        for (let j = i + 1; j < slots.length; j++) assert.ok(Math.hypot(slots[i].x - slots[j].x, slots[i].z - slots[j].z) >= 0.9, `seed ${seed}: cage slots ${i} and ${j} apart`);
      }
      const taken: { x: number; z: number }[] = [];
      for (let i = 0; i < players; i++) {
        const p = spawnFor(lv, taken);
        assert.ok(clearAt(lv, p.x, p.z, RADIUS), `seed ${seed}, ${players} players: spawn ${i} clear of props`);
        for (const q of taken) assert.ok(Math.hypot(p.x - q.x, p.z - q.z) >= SPAWN_GAP - 1e-9, `seed ${seed}, ${players} players: spawn ${i} apart`);
        taken.push(p);
      }
    }
  }
});
