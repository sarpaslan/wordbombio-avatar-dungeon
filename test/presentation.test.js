import { test } from "node:test";
import assert from "node:assert/strict";
import { makeLevel, cellOf } from "../client/level.js";
import { trapsFor, pulse } from "../client/progression.js";
import { route } from "../client/journal.js";
import { buildLevel, STRIDE } from "../client/mesh.js";

test("map routes lead through adjacent rooms to each beacon and the gate, never through cage bars", () => {
  for (const players of [1, 8, 32]) for (let seed = 1; seed <= 60; seed++) {
    const lv = makeLevel({ seed, players });
    const start = cellOf(lv, lv.spawn.x, lv.spawn.z);
    const cage = lv.kinds.indexOf("cage");
    const s = { gate: false, beacons: lv.beacons.map(() => ({ lit: false })) };
    const goals = lv.beacons.map(b => cellOf(lv, b.x, b.z));
    while (goals.some((_, i) => !s.beacons[i].lit)) {
      const path = route(lv, start, s);
      assert.equal(path[0], start);
      assert.ok(!path.includes(cage));
      const index = goals.indexOf(path.at(-1));
      assert.ok(index >= 0 && !s.beacons[index].lit);
      for (let i = 1; i < path.length; i++) assert.ok(lv.routes[path[i-1]].includes(path[i]));
      s.beacons[index].lit = true;
    }
    s.gate = true;
    assert.equal(route(lv, start, s).at(-1), lv.kinds.indexOf("exit"));
    assert.deepEqual(route(lv, cage, s), []);
  }
});

test("all floors build finite meshes and warn before activating corridor traps", () => {
  for (const floor of [1,2,3]) {
    const lv = makeLevel({ seed: 7, players: 32, floor });
    const geometry = buildLevel(lv);
    assert.equal(geometry.length % (3 * STRIDE), 0);
    assert.ok(geometry.every(Number.isFinite));
    const traps = trapsFor(lv, floor);
    assert.ok(traps.length);
    for (const site of traps) {
      assert.ok(!["spawn", "cage", "beacon", "exit"].includes(lv.kinds[cellOf(lv,site.x,site.z)]));
      assert.equal(pulse(site.offset - 1, site, floor), 0);
      assert.equal(pulse(site.offset, site, floor), 1);
      assert.equal(pulse(site.offset + 1600, site, floor), 2);
      assert.equal(pulse(site.offset + 3000, site, floor), 0);
    }
  }
});
