import { moveFields, slide, walk } from "@wordbombio/avatar-toolkit/move";
import { RADIUS, SPEED, WARDEN_R, levelOf } from "./level.js";

export const DASH_SPEED = 13;
export const DASH_TICKS = 6;
export const DASH_COOLDOWN = 240;

export const FREE = 0;
export const CAGED = 1;
export const ESCAPED = 2;

export const ASLEEP = 0;
export const PATROL = 1;
export const HUNT = 2;
export const CHASE = 3;
export const STUNNED = 4;
export const FEAST = 5;

const INPUT = { move: "stick", talk: "button", dash: "button" };

function shut(me, w, d, r) {
  if (!me.shut) return;
  for (let n = 0; n < d.doorSolids.length; n++) if (me.shut & (1 << n)) slide(me, d.doorSolids[n], { r });
}

export default {
  axes: "xz",
  tick: 30,
  rate: 15,
  input: INPUT,
  cues: ["dash"],
  kinds: {
    explorer: {
      speed: DASH_SPEED,
      fields: { mode: "u8", talk: "flag" },
      own: { fleet: "u8", slow: "flag", shut: "u8", face: "angle", ...moveFields() },
      step(me, input, w) {
        me.talk = input.talk ? 1 : 0;
        const d = levelOf(w.data);
        if (!d) return;
        const move = input.move;
        if (move.x || move.y) me.face = w.kit.atan2(move.x, move.y);
        if (me.dash > 1 && me.dash <= DASH_COOLDOWN - DASH_TICKS && me.fleet) {
          me.dash = Math.max(1, me.dash - me.fleet * 0.35);
        }
        walk(me, move, w, {
          speed: SPEED * (me.slow ? 0.55 : 1),
          dash: input.dash && me.mode === 0,
          face: me.face,
          dashSpeed: DASH_SPEED,
          dashTicks: DASH_TICKS,
          dashCooldown: DASH_COOLDOWN,
        });
        if (me.dash === DASH_COOLDOWN) w.cue("dash");
        slide(me, d.solids, { r: RADIUS, bounds: d.bounds });
        shut(me, w, d, RADIUS);
        if (me.mode === 2) slide(me, d.fence, { r: RADIUS });
      },
    },
    warden: {
      speed: 7,
      fields: { mode: "u8" },
      own: { tx: "num", tz: "num", spd: "num", shut: "u8", vx: "num", vz: "num" },
      tick(me, w) {
        const d = levelOf(w.data);
        if (!d) return;
        const dx = me.tx - me.x;
        const dz = me.tz - me.z;
        const len = Math.sqrt(dx * dx + dz * dz);
        const k = me.spd > 0 && len > 0.08 ? (len > 0.5 ? 1 / len : 2) : 0;
        walk(me, { x: dx * k, y: dz * k }, w, { speed: me.spd > 0 ? me.spd : 1, accel: 26, friction: 12 });
        slide(me, d.solids, { r: WARDEN_R, bounds: d.bounds });
        shut(me, w, d, WARDEN_R);
      },
    },
    door: {
      fields: { open: "flag", n: "u8" },
    },
  },
};
