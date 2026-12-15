import { test } from "node:test";
import assert from "node:assert/strict";
import { CAGE_DOOR, GATE, beaconsFor, inCage, levelOf, makeLevel, wardensFor } from "../client/level.js";
import { Nav } from "../src/nav.js";

test("every dungeon connects the spawn to each beacon, each lair and the gate, and keeps the cage shut", () => {
  for (const players of [1, 5, 12, 24]) {
    for (let seed = 1; seed <= 25; seed++) {
      const level = makeLevel({ seed, players });
      const nav = new Nav(level);
      const label = `${players} players, seed ${seed}`;
      const shut = (1 << GATE) | (1 << CAGE_DOOR);
      const { x, z } = level.spawn;
      assert.equal(level.beacons.length, beaconsFor(players).count, label);
      for (const b of level.beacons) assert.ok(nav.path(x, z, b.x + 1.2, b.z, shut), `${label}: beacon at ${b.x},${b.z}`);
      assert.equal(level.lairs.length, wardensFor(players), label);
      for (const l of level.lairs) assert.ok(nav.path(x, z, l.x, l.z, shut), `${label}: lair at ${l.x},${l.z}`);
      const d = level.cage.door;
      assert.ok(nav.path(x, z, d.x + d.ox * 1.4, d.z + d.oz * 1.4, shut), `${label}: outside the cage door`);
      assert.equal(nav.path(x, z, level.cage.x, level.cage.z, shut), null, `${label}: the cage is shut`);
      assert.ok(nav.path(x, z, level.cage.x, level.cage.z, 1 << GATE), `${label}: the open cage`);
      assert.equal(nav.path(x, z, level.exit.x, level.exit.line - 2, shut), null, `${label}: the gate is shut`);
      assert.ok(nav.path(x, z, level.exit.x, level.exit.line - 2, 1 << CAGE_DOOR), `${label}: the open gate`);
      assert.ok(inCage(level, level.cage.x, level.cage.z), label);
    }
  }
});

test("the same seed always builds the same dungeon", () => {
  assert.deepEqual(makeLevel({ seed: 42, players: 6 }), makeLevel({ seed: 42, players: 6 }));
  assert.notDeepEqual(makeLevel({ seed: 42, players: 6 }).solids, makeLevel({ seed: 43, players: 6 }).solids);
});

test("both halves derive the same dungeon from a tiny key, built once per key", () => {
  const key = { seed: 99, players: 20, id: 305 };
  const a = levelOf(key);
  assert.ok(a);
  assert.equal(levelOf(key), a, "the same object comes back");
  assert.equal(levelOf(JSON.parse(JSON.stringify(key))), a, "a parsed copy of the key finds it too");
  assert.deepEqual(a, makeLevel(key));
  assert.ok(JSON.stringify(key).length < 64);
});
