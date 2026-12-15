import { test } from "node:test";
import assert from "node:assert/strict";
import { createTestGame, createTestWords } from "@wordbombio/sdk/testing";
import def, { CAGED, PATROL, CHASE } from "../client/world.js";
import { levelOf, random } from "../client/level.js";
import { dungeon, options, type Game, type Pools } from "../src/dungeon.js";

function open(seed: number, players: number) {
  const words = createTestWords();
  const pools: Pools = {
    easy: words.pool({ difficulty: [0, 0.3] }),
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

test("in any dungeon the Warden walks the halls, finds players hiding in rooms and cages them", async () => {
  const failed: number[] = [];
  const modes = new Set<number>();
  const times: number[] = [];
  for (let seed = 1; seed <= 40; seed++) {
    const t = open(seed, 3);
    t.start();
    await t.settle();
    const g = t.game as unknown as Game;
    const lv = levelOf(t.game.world.data);
    assert.ok(lv);
    const spots = [lv.beacons[0], lv.beacons[1], lv.beacons[2]];
    t.game.world.all("explorer").forEach((e, i) => t.game.world.set(e, { x: spots[i].x + 1.3, z: spots[i].z }));
    g.state.wakeAt = t.now();
    const seen = new Set<number>();
    let caught = -1;
    for (let s = 0; s < 1500 && caught < 0; s++) {
      t.advance(100);
      const w = t.game.world.all("warden")[0];
      seen.add(Number(w.mode));
      if (Object.values(g.state.people).some((p) => p.s === CAGED)) caught = s / 10;
    }
    if (caught < 0) { failed.push(seed); continue; }
    assert.ok(caught >= 0, `seed ${seed}: the Warden caught someone within 150 seconds`);
    assert.ok(seen.has(CHASE), `seed ${seed}: it gave chase`);
    for (const m of seen) modes.add(m);
    times.push(caught);
    assert.deepEqual(t.errors, []);
  }
  assert.deepEqual(failed, []);
  assert.ok(modes.has(PATROL), "it patrols");
  times.sort((a, b) => a - b);
  console.log(`first catch: median ${times[times.length >> 1]}s, slowest ${times[times.length - 1]}s`);
});
