import { test } from "node:test";
import assert from "node:assert/strict";
import { createTestGame, createTestWords } from "@wordbombio/sdk/testing";
import def, { CAGED, CHASE, ESCAPED, FREE, STUNNED } from "../client/world.js";
import { CAGE_DOOR, GATE, inCage, levelOf } from "../client/level.js";
import { END_MS, dungeon, options, type Game, type Pools } from "../src/dungeon.js";

type Values = { minutes?: number; warden?: "calm" | "normal" | "relentless"; prompts?: "easy" | "normal" | "hard" };

function open(names: string[], values: Values = {}) {
  const words = createTestWords();
  const pools: Pools = {
    easy: words.pool({ difficulty: [0, 0.3], length: [2, 3] }),
    normal: words.pool({ difficulty: [0.3, 0.6] }),
    hard: words.pool({ difficulty: [0.6, 0.9] }),
  };
  const t = createTestGame(dungeon(pools, () => 7), {
    world: def,
    words,
    players: names.map((name) => ({ name })),
    options: { defs: options, values: { minutes: 5, warden: "normal", prompts: "normal", ...values } },
  });
  return t;
}

type T = ReturnType<typeof open>;

const game = (t: T) => t.game as unknown as Game;
const level = (t: T) => {
  const data = levelOf(t.game.world.data);
  assert.ok(data, "the dungeon is built");
  return data;
};
const explorer = (t: T, sid: string) => {
  const e = t.game.world.all("explorer").find((x) => x.owner === sid);
  assert.ok(e, `${sid} walks`);
  return e;
};
const warden = (t: T) => {
  const w = t.game.world.all("warden")[0];
  assert.ok(w, "the Warden is there");
  return w;
};
const move = (t: T, sid: string, x: number, z: number) => t.game.world.set(explorer(t, sid), { x, z });
let serial = 0;
const wordFor = (prompt: string) => `${prompt}${"QWXZ"[serial % 4]}${String.fromCharCode(65 + (serial++ % 26))}`.toLowerCase();

async function begin(t: T) {
  t.start();
  await t.settle();
  t.advance(200);
  await t.settle();
  t.advance(100);
}

test("words light every beacon, the gate opens, and the ones who walk out rank first", async () => {
  const t = open(["Ann", "Bob"], { warden: "calm" });
  await begin(t);
  const g = game(t);
  const lv = level(t);
  assert.equal(g.state.phase, "dark");
  assert.equal(g.state.beacons.length, 3);
  assert.ok(g.state.beacons.every((b) => b.need === 2 && (b.p["en-US"] ?? "").length >= 2), "every beacon has a prompt");
  assert.ok((g.state.ward.p["en-US"] ?? "").length >= 2, "the ward has a prompt");

  for (let i = 0; i < lv.beacons.length; i++) {
    const b = lv.beacons[i];
    move(t, "s1", b.x + 1.3, b.z);
    for (let k = 0; k < 2; k++) {
      const prompt = g.state.beacons[i].p["en-US"] ?? "";
      t.submit("s1", wordFor(prompt));
      t.advance(50);
    }
    assert.equal(g.state.beacons[i].lit, true, `beacon ${i} is lit`);
  }
  assert.equal(g.state.gate, true);
  assert.equal(g.state.phase, "escape");
  assert.equal(t.game.world.all("door").find((d) => d.n === GATE)?.open, 1);
  assert.ok(t.events.some((e) => e.name === "gate"));

  move(t, "s1", lv.exit.x, lv.exit.z + 2.5);
  t.client("s1").world.input.set("move", { x: 0, y: -1 });
  t.advance(2000);
  assert.equal(g.state.people.s1.s, ESCAPED, "Ann walked out through the gate");
  assert.equal(explorer(t, "s1").mode, ESCAPED);
  t.client("s1").world.input.set("move", { x: 0, y: 1 });
  t.advance(1500);
  assert.ok(explorer(t, "s1").z < lv.exit.line + 0.5, "the way back in is shut for Ann");

  move(t, "s2", lv.exit.x, lv.exit.z + 2.5);
  t.client("s2").world.input.set("move", { x: 0, y: -1 });
  t.advance(2000);
  assert.deepEqual(t.events.find((e) => e.name === "over")?.data, { why: "out", out: 2, of: 2 });
  const held = t.result;
  assert.equal(held, null, "the match holds a moment on the ending");
  t.advance(END_MS);
  await t.settle();
  assert.deepEqual(t.events.filter((e) => e.name === "escaped").map((e) => (e.data as { sid: string }).sid), ["s1", "s2"]);
  assert.ok(t.result && t.result !== "aborted", "the match ended");
  assert.deepEqual([...t.result.ranking], ["s1", "s2"]);
  assert.equal(t.result.outcome, undefined);
  assert.ok((t.result.scores as Record<string, number>).s1 > (t.result.scores as Record<string, number>).s2);
  assert.deepEqual(t.errors, []);
});

test("the Warden catches a player it sees, and a friend's word at the cage sets them free", async () => {
  const t = open(["Ann", "Bob"], { warden: "calm" });
  await begin(t);
  const g = game(t);
  const lv = level(t);
  g.state.wakeAt = t.now();
  const w = warden(t);
  move(t, "s1", w.x + 2.2, w.z);
  move(t, "s2", lv.cage.door.x + lv.cage.door.ox * 1.3, lv.cage.door.z + lv.cage.door.oz * 1.3);
  let chased = false;
  for (let i = 0; i < 40 && g.state.people.s1.s !== CAGED; i++) {
    t.advance(100);
    chased ||= warden(t).mode === CHASE;
  }
  assert.ok(chased, "the Warden gave chase");
  assert.equal(g.state.people.s1.s, CAGED, "Ann is caught");
  t.advance(300);
  const ann = explorer(t, "s1");
  assert.ok(inCage(lv, ann.x, ann.z), "Ann is in the cage");
  const seen = t.client("s1").world.mine;
  assert.ok(seen && inCage(lv, seen.x, seen.z), "Ann sees herself in the cage");
  assert.equal(g.state.people.s1.caught, 1);
  g.state.wakeAt = t.now() + 60_000;

  move(t, "s2", lv.cage.door.x + lv.cage.door.ox * 1.3, lv.cage.door.z + lv.cage.door.oz * 1.3);
  t.submit("s2", wordFor(g.state.cage.p["en-US"] ?? ""));
  t.advance(100);
  assert.equal(t.game.world.all("door").find((d) => d.n === CAGE_DOOR)?.open, 1, "the cage opened");
  assert.ok(t.events.some((e) => e.name === "freed"));
  move(t, "s1", lv.cage.door.x - lv.cage.door.ox * 1, lv.cage.door.z - lv.cage.door.oz * 1);
  t.client("s1").world.input.set("move", { x: lv.cage.door.ox, y: lv.cage.door.oz });
  t.advance(1500);
  t.client("s1").world.input.set("move", { x: 0, y: 0 });
  assert.equal(g.state.people.s1.s, FREE, "Ann walked out free");
  t.advance(3500);
  assert.equal(t.game.world.all("door").find((d) => d.n === CAGE_DOOR)?.open, 0, "the cage shut again");
  assert.deepEqual(t.errors, []);
});

test("a ward word stuns a Warden in reach", async () => {
  const t = open(["Ann", "Bob"]);
  await begin(t);
  const g = game(t);
  g.state.wakeAt = t.now();
  const w = warden(t);
  move(t, "s1", w.x + 3, w.z);
  t.advance(300);
  t.submit("s1", wordFor(g.state.ward.p["en-US"] ?? ""));
  t.advance(200);
  assert.equal(warden(t).mode, STUNNED);
  assert.ok(t.events.some((e) => e.name === "ward" && (e.data as { hit: boolean }).hit));
  assert.ok(t.view("s1")?.wardAt ?? 0 > t.now());
  const at = { x: warden(t).x, z: warden(t).z };
  t.advance(3000);
  assert.ok(Math.abs(warden(t).x - at.x) < 0.3 && Math.abs(warden(t).z - at.z) < 0.3, "the stunned Warden stands still");
  t.submit("s1", wordFor(g.state.ward.p["en-US"] ?? ""));
  assert.ok(t.events.some((e) => e.name === "nope" && (e.data as { why: string }).why === "fit"), "a second ward waits for its cooldown");
  assert.deepEqual(t.errors, []);
});

test("refused words: not a word, a repeat, and one that fits nothing here", async () => {
  const t = open(["Ann"]);
  await begin(t);
  const g = game(t);
  const lv = level(t);
  const b = lv.beacons[0];
  move(t, "s1", b.x + 1.3, b.z);
  const word = wordFor(g.state.beacons[0].p["en-US"] ?? "");
  t.submit("s1", word, { word: word.toUpperCase(), valid: false, folded: false, categories: [], data: undefined });
  t.submit("s1", word);
  t.submit("s1", word);
  t.submit("s1", "zzzzzzqq");
  const whys = t.events.filter((e) => e.name === "nope").map((e) => (e.data as { why: string }).why);
  assert.deepEqual(whys, ["invalid", "used", "fit"]);
  assert.equal(g.state.beacons[0].have, 1);
});

test("a lone player who gets caught loses, and so does a team the clock runs out on", async () => {
  const t = open(["Ann"]);
  await begin(t);
  const g = game(t);
  g.state.wakeAt = t.now();
  const w = warden(t);
  move(t, "s1", w.x + 2, w.z);
  for (let i = 0; i < 80 && !t.result; i++) {
    t.advance(100);
    await t.settle();
  }
  assert.ok(t.result && t.result !== "aborted");
  assert.equal(t.result.outcome, "loss");
  assert.deepEqual([...t.result.ranking], ["s1"]);

  const u = open(["Ann", "Bob"]);
  await begin(u);
  game(u).state.endsAt = u.now() + 300;
  u.advance(600 + END_MS);
  await u.settle();
  assert.ok(u.result && u.result !== "aborted");
  assert.equal(u.result.outcome, "loss");
  assert.equal(game(u).state.phase, "wait");
});

test("between matches the gate and cage stand open, and a new match builds a new dungeon", async () => {
  const t = open(["Ann", "Bob"]);
  await begin(t);
  const first = level(t).v;
  t.stop();
  assert.ok(t.game.world.all("door").every((d) => d.open === 1));
  t.start();
  await t.settle();
  t.advance(100);
  assert.notEqual(level(t).v, first);
  assert.ok(t.game.world.all("door").every((d) => d.open === 0));
  for (const sid of ["s1", "s2"]) {
    const e = explorer(t, sid);
    assert.ok(Math.abs(e.x - level(t).spawn.x) < 3 && Math.abs(e.z - level(t).spawn.z) < 3, `${sid} starts in the antechamber`);
  }
});

test("big rooms get more Wardens that split up, and one ward stuns every Warden in reach", async () => {
  const names = Array.from({ length: 12 }, (_, i) => `P${i}`);
  const t = open(names);
  await begin(t);
  const g = game(t);
  assert.equal(t.game.world.all("warden").length, 2);
  g.state.wakeAt = t.now();
  for (const [i, e] of t.game.world.all("explorer").entries()) t.game.world.set(e, { x: level(t).spawn.x + (i % 4) * 0.5, z: level(t).spawn.z });
  t.advance(8000);
  const [a, b] = t.game.world.all("warden");
  assert.ok(a.mode !== 0 && b.mode !== 0, "both woke");
  assert.ok(Math.hypot(a.x - b.x, a.z - b.z) > 8, "they hunt apart");

  const me = explorer(t, "s1");
  t.game.world.set(a, { x: me.x + 2, z: me.z });
  t.game.world.set(b, { x: me.x - 2, z: me.z });
  t.submit("s1", wordFor(g.state.ward.p["en-US"] ?? ""));
  t.advance(150);
  assert.deepEqual(t.game.world.all("warden").map((w) => w.mode), [STUNNED, STUNNED]);
  assert.deepEqual(t.errors, []);

  const full = open(Array.from({ length: 24 }, (_, i) => `P${i}`));
  await begin(full);
  assert.equal(full.game.world.all("warden").length, 3);
});

test("shut doors hold on the process and on the walker's own screen, and open ones let them through", async () => {
  const t = open(["Ann", "Bob"]);
  await begin(t);
  const g = game(t);
  const lv = level(t);
  g.state.wakeAt = t.now() + 600_000;
  t.client("s1").lag(150);
  move(t, "s1", lv.exit.x, lv.exit.z + 2);
  t.client("s1").world.input.set("move", { x: 0, y: -1 });
  t.advance(2500);
  assert.ok(explorer(t, "s1").z > lv.exit.z, "the shut gate holds");
  const seen = t.client("s1").world.mine;
  assert.ok(seen && seen.z > lv.exit.z, "Ann's own screen agrees");

  const d = lv.cage.door;
  g.state.people.s2.s = CAGED;
  t.game.world.set(explorer(t, "s2"), { x: lv.cage.x, z: lv.cage.z, mode: CAGED });
  t.client("s2").world.input.set("move", { x: d.ox, y: d.oz });
  t.advance(2500);
  assert.ok(inCage(lv, explorer(t, "s2").x, explorer(t, "s2").z), "the shut cage holds");
  t.client("s1").world.input.set("move", { x: 0, y: 0 });
  move(t, "s1", d.x + d.ox * 1.3, d.z + d.oz * 1.3);
  t.submit("s1", wordFor(g.state.cage.p["en-US"] ?? ""));
  t.advance(2000);
  assert.ok(!inCage(lv, explorer(t, "s2").x, explorer(t, "s2").z), "Bob walks out of the open cage");
  assert.equal(g.state.people.s2.s, FREE);
  assert.deepEqual(t.errors, []);
});
