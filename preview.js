import { levelOf } from "./client/level.js";

export default (world, wb) => {
  world.data = { seed: 7, players: 4, id: 1 };
  const level = levelOf(world.data);
  for (const d of level.doors) world.spawn("door", { x: d.x, z: d.z, n: d.n, open: 1 });
  for (const l of level.lairs) world.spawn("warden", { x: l.x, z: l.z, mode: 0, tx: l.x, tz: l.z, spd: 0 });
  world.spawn("explorer", { owner: wb.me.sid, x: level.spawn.x, z: level.spawn.z });
};
