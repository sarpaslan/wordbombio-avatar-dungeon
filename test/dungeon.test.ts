import { test } from "node:test";
import assert from "node:assert/strict";
import { createTestGame, createTestWords } from "@wordbombio/sdk/testing";
import def, { CAGED, CHASE, ESCAPED, FREE, STUNNED } from "../client/world.js";
import { CAGE_DOOR, GATE, inCage, levelOf } from "../client/level.js";
import { boards, countEscapes } from "../src/boards.js";
import { END_MS, dungeon, options, type Game, type Pools } from "../src/dungeon.js";

type Values = { journey?: "sprint" | "expedition"; minutes?: number; warden?: "calm" | "normal" | "relentless"; prompts?: "easy" | "normal" | "hard" };

function rolls() {
  let n = 7;
  return () => (n = (n * 48271) % 2147483647) / 2147483647;
}

function open(names: string[], values: Values = {}, escaped?: ReturnType<typeof countEscapes>) {
  const words = createTestWords();
  const pools: Pools = {
    easy: words.pool({ difficulty: [0, 0.3], length: [2, 3] }),
    normal: words.pool({ difficulty: [0.3, 0.6] }),
    hard: words.pool({ difficulty: [0.6, 0.9] }),
  };
  const t = createTestGame(dungeon(pools, () => 7, rolls(), escaped), {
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
  assert.deepEqual(t.game.details, [{ label: "Beacons lit", value: "3 of 3" }, { label: "Escaped", value: 2 }]);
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
  let last: { x: number; z: number } | undefined;
  let longest = 0;
  let jumps = 0;
  for (let ms = 0; ms < 600; ms += 10) {
    t.advance(10);
    const drawn = [...t.client("s2").world.entities].find((e) => e.owner === "s1");
    if (drawn && last) {
      const step = Math.hypot(drawn.x - last.x, drawn.z - last.z);
      if (step > 0.3) jumps++;
      longest = Math.max(longest, step);
    }
    last = drawn && { x: drawn.x, z: drawn.z };
  }
  assert.ok(jumps === 1 && longest > 4, "Bob sees Ann land in the cage at once, not slide through the walls");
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

test("a player who leaves and joins again keeps their run and stays in the cage, also over a restart", async () => {
  let t = open(["Ann", "Bob"]);
  await begin(t);
  const w = warden(t);
  game(t).state.wakeAt = t.now();
  move(t, "s1", w.x + 0.7, w.z);
  t.advance(300);
  game(t).state.wakeAt = t.now() + 600_000;
  Object.assign(game(t).state.people.s1, { score: 150, words: 7, xp: 9 });
  const run = structuredClone(game(t).state.people.s1);
  assert.equal(run.s, CAGED);

  const back = (sid: string) => {
    const { userId } = t.game.players.get(sid)!;
    t.leave(sid);
    t.advance(1000);
    const player = t.join({ name: "Ann", userId, spectating: true });
    assert.equal(game(t).state.people[player.sid], undefined);
    t.change(player.sid, { spectating: false });
    t.advance(300);
    return player.sid;
  };
  const second = back("s1");
  assert.deepEqual(game(t).state.people[second], run);
  assert.equal(game(t).state.people.s1, undefined);
  const e = explorer(t, second);
  assert.equal(e.mode, CAGED);
  assert.ok(inCage(level(t), e.x, e.z), "Ann is back in the cage");

  t.leave(second);
  t = t.restart();
  t.advance(200);
  const third = t.join({ name: "Ann", userId: "u1" }).sid;
  t.advance(300);
  assert.deepEqual(game(t).state.people[third], run);
  assert.equal(explorer(t, third).mode, CAGED);

  t.leave(third);
  t.stop();
  const fourth = t.join({ name: "Ann", userId: "u1" }).sid;
  assert.equal(game(t).state.people[fourth].score, 0);
  await begin(t);
  assert.deepEqual([game(t).state.people[fourth].score, explorer(t, fourth).mode], [0, FREE]);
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

function chargeAll(t: T) {
  const g = game(t);
  level(t).beacons.forEach((spot, i) => {
    move(t, "s1", spot.x + 1.3, spot.z);
    const b = g.state.beacons[i];
    for (let j = 0; j < b.need; j++) t.submit("s1", wordFor(b.p["en-US"]));
    assert.ok(b.lit);
  });
  assert.ok(g.state.gate);
}

test("expedition carries light and upgrades through three floors under one deadline", async () => {
  const t = open(["Ann"], { journey: "expedition" });
  await begin(t);
  const g = game(t);
  const deadline = g.state.endsAt;
  for (let floor = 1; floor <= 3; floor++) {
    const lv = level(t);
    assert.equal(g.state.floor, floor);
    assert.equal(g.state.endsAt, deadline);
    assert.equal(g.state.gate, false);
    assert.equal(g.state.beacons.filter((b) => b.volatile).length, floor);
    assert.equal(g.state.beacons[0].need, floor === 3 ? 3 : 2);
    const p = g.state.people.s1;
    if (floor > 1) {
      assert.equal(p.shields, 1);
      assert.ok(p.xp >= 12);
      assert.equal(explorer(t, "s1").fleet, 1);
      assert.equal(explorer(t, "s1").mode, FREE);
      assert.equal(g.view("s1").wardAt, 0);
    }
    chargeAll(t);
    if (floor === 1) {
      t.input("s1", "upgrade", "shell");
      t.input("s1", "upgrade", "fleet");
      assert.equal(p.shell, 1);
      p.shields = 0;
    }
    move(t, "s1", lv.exit.x, lv.exit.line - 1);
    t.advance(300);
    if (floor < 3) {
      assert.notEqual(lv.v, level(t).v);
      assert.equal(t.events.filter((e) => e.name === "over").length, 0);
    }
  }
  t.advance(END_MS);
  await t.settle();
  assert.ok(t.result && t.result !== "aborted" && !t.result.outcome);
  assert.deepEqual(t.errors, []);
});

test("expedition regroups stragglers but an intermediate escape never wins on timeout", async () => {
  for (const timeout of [false, true]) {
    const t = open(["Ann", "Bob"], { journey: "expedition" });
    await begin(t);
    const g = game(t);
    chargeAll(t);
    const lv = level(t);
    move(t, "s1", lv.exit.x, lv.exit.line - 1);
    t.advance(200);
    assert.equal(g.state.floor, 1);
    assert.ok(g.state.descendAt > t.now());
    if (timeout) g.state.endsAt = t.now() + 1000;
    t.advance(12300);
    await t.settle();
    if (timeout) {
      assert.ok(t.result && t.result !== "aborted");
      assert.equal(t.result.outcome, "loss");
    } else {
      assert.equal(g.state.floor, 2);
      assert.equal(g.state.people.s2.s, FREE);
    }
    assert.deepEqual(t.errors, []);
  }
});

test("upgrades cost earned levels, cap at two, and a shell absorbs one catch", async () => {
  const t = open(["Ann", "Bob"]);
  await begin(t);
  const g = game(t);
  const p = g.state.people.s1;
  t.input("s1","upgrade","fleet");
  assert.equal(p.fleet,0);
  p.xp = 18;
  for (const key of ["bad", "frost", "frost", "frost", "shell", "fleet"]) t.input("s1","upgrade",key);
  assert.deepEqual([p.frost,p.shell,p.fleet],[2,1,0]);
  const w = warden(t);
  g.state.wakeAt = t.now();
  move(t, "s1", w.x + .65, w.z);
  t.advance(250);
  assert.equal(p.s, FREE);
  assert.equal(p.shields, 0);
  assert.equal(w.mode, STUNNED);
  assert.ok(t.events.some((e) => e.name === "block"));
  t.submit("s1", wordFor(g.state.ward.p["en-US"]));
  assert.equal(g.view("s1").wardAt, t.now() + 12000);
  assert.deepEqual(t.errors, []);
});

test("timed beacon loses a charge, restoring it grants no extra XP or score", async () => {
  const t = open(["Ann"]);
  await begin(t);
  const g = game(t);
  g.state.wakeAt = t.now() + 60000;
  const i = g.state.beacons.findIndex(b => b.volatile);
  const b = g.state.beacons[i], spot = level(t).beacons[i];
  move(t, "s1", spot.x + 1.3, spot.z);
  t.submit("s1", wordFor(b.p["en-US"]));
  const {xp,score} = g.state.people.s1;
  assert.equal(b.have, 1);
  t.advance(14100);
  assert.equal(b.have, 0);
  t.submit("s1", wordFor(b.p["en-US"]));
  assert.equal(b.have, 1);
  assert.equal(g.state.people.s1.xp, xp);
  assert.equal(g.state.people.s1.score, score);
  assert.deepEqual(t.errors, []);
});

test("three distinct prisoner words open the cage once while someone is free", async () => {
  const t = open(["Ann", "Bob"]);
  await begin(t);
  const g = game(t), w = warden(t);
  g.state.wakeAt = t.now();
  move(t, "s1", w.x + .7, w.z);
  t.advance(300);
  assert.equal(g.state.people.s1.s, CAGED);
  g.state.wakeAt = t.now() + 60000;
  for (let i=3; i>0; i--) {
    const word = wordFor(g.state.cage.p["en-US"]);
    t.submit("s1", word);
    t.submit("s1", word);
    assert.equal(g.state.cage.locks,i-1);
  }
  assert.ok(g.state.cage.openUntil > t.now());
  t.advance(5000);
  t.submit("s1", wordFor(g.state.cage.p["en-US"]));
  assert.ok(g.state.cage.openUntil < t.now());
  assert.deepEqual(t.errors, []);
});

test("echo snares are telegraphed, slow the walker briefly and clear on completion", async () => {
  const t = open(["Ann"], { journey: "expedition" });
  await begin(t);
  const g = game(t);
  chargeAll(t);
  move(t, "s1", level(t).exit.x, level(t).exit.line - 1);
  t.advance(300);
  assert.equal(level(t).floor, 2);
  const b = g.state.beacons[0], spot = level(t).beacons[0];
  move(t, "s1", spot.x + 1.3, spot.z);
  t.submit("s1", wordFor(b.p["en-US"]));
  assert.ok(b.echo && b.echo.at === t.now() + 2400);
  t.advance(2100);
  assert.equal(explorer(t, "s1").slow, 0);
  t.advance(500);
  assert.equal(explorer(t, "s1").slow, 1);
  assert.equal(t.events.filter(e => e.name === "snare").length, 1);
  t.advance(1900);
  assert.equal(explorer(t, "s1").slow, 0);
  t.submit("s1", wordFor(b.p["en-US"]));
  assert.ok(b.lit && !b.echo);
  assert.deepEqual(t.errors, []);
});

test("room records survive a rematch, upgrades and XP do not", async () => {
  const t = open(["Ann"]);
  await begin(t);
  const g = game(t);
  chargeAll(t);
  t.input("s1", "upgrade", "fleet");
  move(t, "s1", level(t).exit.x, level(t).exit.line - 1);
  t.advance(END_MS + 300);
  await t.settle();
  assert.equal(g.view("s1").wins, 1);
  assert.equal(g.view("s1").medals, 5);
  const best = g.view("s1").best;
  assert.ok(best && best > 60);
  await begin(t);
  assert.equal(g.view("s1").best, best);
  assert.equal(g.state.people.s1.xp, 0);
  assert.equal(explorer(t, "s1").fleet, 0);
  assert.deepEqual(t.errors, []);
});

test("a beacon word does not waste a matching ward when no Warden is awake", async () => {
  const t = open(["Ann"]);
  await begin(t);
  const g = game(t);
  const b = level(t).beacons[0];
  move(t, "s1", b.x + 1.3, b.z);
  const word = g.state.beacons[0].p["en-US"] + g.state.ward.p["en-US"];
  t.submit("s1", word.toLowerCase());
  assert.equal(g.state.beacons[0].have, 1);
  assert.equal(g.view("s1").wardAt, 0);
  assert.deepEqual(t.errors, []);
});

function scoreboard() {
  const saved: string[] = [];
  const count = countEscapes({
    submit: async (board, player, value, { variant } = {}) => {
      assert.ok(boards.find((b) => b.id === board)?.variants?.some((v) => v.id === variant), `${board} has ${variant}`);
      saved.push(`${typeof player === "string" ? player : player.userId} ${variant} ${value}`);
      return "saved";
    },
  });
  return { saved, count };
}

test("an escape counts once for each player who got out, when the results show", async () => {
  const { saved, count } = scoreboard();
  const t = open(["Ann", "Bob", "Cem"], {}, count);
  for (let run = 1; run <= 2; run++) {
    await begin(t);
    const g = game(t);
    g.state.wakeAt = t.now() + 600_000;
    chargeAll(t);
    for (const sid of ["s1", "s2"]) move(t, sid, level(t).exit.x, level(t).exit.line - 1);
    t.advance(200);
    g.state.endsAt = t.now() + 100;
    t.advance(200);
    assert.ok(t.events.some((e) => e.name === "over"));
    assert.equal(saved.length, (run - 1) * 2, "nothing is saved before the match ends");
    t.advance(END_MS);
    await t.settle();
    assert.equal(saved.length, run * 2);
  }
  assert.deepEqual(saved.slice(2), ["u1 sprint 1", "u2 sprint 1"]);
  assert.deepEqual(t.errors, []);
});

test("an expedition counts on its last floor only, and a loss or a stopped match never does", async () => {
  const { saved, count } = scoreboard();
  const leave = (t: T) => {
    chargeAll(t);
    move(t, "s1", level(t).exit.x, level(t).exit.line - 1);
    t.advance(300);
  };

  const lost = open(["Ann", "Bob"], { journey: "expedition" }, count);
  await begin(lost);
  leave(lost);
  assert.equal(game(lost).state.people.s1.s, ESCAPED);
  game(lost).state.endsAt = lost.now() + 100;
  lost.advance(END_MS + 300);
  await lost.settle();
  assert.ok(lost.result && lost.result !== "aborted");
  assert.equal(lost.result.outcome, "loss");

  const stopped = open(["Ann"], {}, count);
  await begin(stopped);
  leave(stopped);
  assert.ok(stopped.events.some((e) => e.name === "over"));
  stopped.stop();
  stopped.advance(END_MS + 5_000);
  await stopped.settle();
  assert.deepEqual(saved, []);

  const won = open(["Ann"], { journey: "expedition" }, count);
  await begin(won);
  for (let floor = 1; floor <= 3; floor++) {
    assert.deepEqual(saved, []);
    leave(won);
  }
  won.advance(END_MS);
  await won.settle();
  assert.deepEqual(saved, ["u1 expedition 1"]);
});
