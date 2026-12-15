import { test } from "node:test";
import assert from "node:assert/strict";
import { footprint, makeLevel, type Rect, type Round } from "../client/level.js";

type Box = { x0: number; x1: number; z0: number; z1: number };

const boxOf = (r: Rect): Box => ({ x0: r.x - r.w / 2, x1: r.x + r.w / 2, z0: r.z - r.h / 2, z1: r.z + r.h / 2 });
const inside = (b: Box, x: number, z: number) => x > b.x0 && x < b.x1 && z > b.z0 && z < b.z1;
const overlap = (a: Box, b: Box, slack = 0.01) => a.x0 < b.x1 - slack && a.x1 > b.x0 + slack && a.z0 < b.z1 - slack && a.z1 > b.z0 + slack;
const touchesRound = (a: Box, x: number, z: number, r: number) => {
  const qx = Math.max(a.x0, Math.min(x, a.x1));
  const qz = Math.max(a.z0, Math.min(z, a.z1));
  return Math.hypot(qx - x, qz - z) < r - 0.01;
};
const isRound = (s: Rect | Round): s is Round => "r" in s;

function each(fn: (level: ReturnType<typeof makeLevel>, label: string) => void) {
  for (const players of [1, 3, 5, 8, 12, 24]) {
    for (let seed = 1; seed <= 150; seed++) fn(makeLevel({ seed, players }), `${players} players, seed ${seed}`);
  }
}

test("every torch hangs on a wall face the camera can see", () => {
  each((level, label) => {
    const walls = level.solids.slice(0, level.walls).map((s) => boxOf(s as Rect));
    const inWall = (x: number, z: number) => walls.some((w) => inside(w, x, z));
    for (const t of level.torches) {
      const at = `${label}: torch at ${t.x},${t.z}`;
      assert.notEqual(t.nz, -1, `${at} faces away from the camera`);
      assert.equal(Math.abs(t.nx) + Math.abs(t.nz), 1, at);
      const tx = -t.nz;
      const tz = t.nx;
      for (const s of [-0.1, 0, 0.1]) {
        assert.ok(inWall(t.x - t.nx * 0.03 + tx * s, t.z - t.nz * 0.03 + tz * s), `${at}: its bracket misses the wall`);
        assert.ok(!inWall(t.x + t.nx * 0.03 + tx * s, t.z + t.nz * 0.03 + tz * s), `${at}: it sits inside the wall`);
      }
      assert.ok(!inWall(t.x + t.nx * 0.3, t.z + t.nz * 0.3), `${at}: the torch pokes into a wall`);
    }
  });
});

test("every prop and pillar stands on the dungeon floor clear of walls, bars, doors and each other", () => {
  each((level, label) => {
    const floor: Box = { x0: level.x0, x1: level.x0 + level.cols * level.cell, z0: level.z0, z1: level.z0 + level.rows * level.cell };
    const hard = [...level.solids.slice(0, level.walls), ...level.bars, ...level.doors].map((s) => boxOf(s as Rect));
    const columns = level.solids.slice(level.walls, level.occ).filter(isRound);
    const feet = level.props.map((p) => footprint(p));
    level.props.forEach((p, i) => {
      const at = `${label}: ${p.t} at ${p.x},${p.z}`;
      const f = feet[i];
      assert.ok(f.x0 >= floor.x0 && f.x1 <= floor.x1 && f.z0 >= floor.z0 && f.z1 <= floor.z1, `${at} leaves the floor`);
      for (const w of hard) assert.ok(!overlap(f, w), `${at} overlaps a wall`);
      for (const q of level.bars) {
        const g = boxOf(q);
        const grown = { x0: g.x0 - 0.9, x1: g.x1 + 0.9, z0: g.z0 - 0.9, z1: g.z1 + 0.9 };
        assert.ok(!overlap(f, grown), `${at} leaves less than a body width by the cage bars`);
      }
      for (const c of columns) assert.ok(!touchesRound(f, c.x, c.z, 0.44), `${at} overlaps a pillar`);
      for (const b of level.beacons) assert.ok(!touchesRound(f, b.x, b.z, 0.68), `${at} overlaps a beacon`);
      for (let j = i + 1; j < feet.length; j++) assert.ok(!overlap(f, feet[j]), `${at} overlaps a ${level.props[j].t}`);
    });
    for (const c of columns) {
      const base: Box = { x0: c.x - 0.44, x1: c.x + 0.44, z0: c.z - 0.44, z1: c.z + 0.44 };
      const at = `${label}: pillar at ${c.x},${c.z}`;
      assert.ok(base.x0 >= floor.x0 && base.x1 <= floor.x1 && base.z0 >= floor.z0 && base.z1 <= floor.z1, `${at} leaves the floor`);
      for (const w of hard) assert.ok(!overlap(base, w), `${at} overlaps a wall`);
    }
  });
});
