import { Builder, STRIDE } from "./mesh.js";
import { CLOTH } from "./layers.js";
import { TRAP_RADIUS, pulse, trapsFor } from "./progression.js";

const ink = [0.08, 0.055, 0.15], gold = [1, 0.69, 0.2], rose = [1, 0.35, 0.45];
const mint = [0.46, 1, 0.91], cream = [1, 0.96, 0.76];
const sides = [-1, 1];
function bead(b, x, y, z, w, h, d, color, n = 8) {
  const start = b.v.length;
  for (let i = 0; i < 4; i++) {
    const a = Math.PI * (i / 4 - 0.5), end = a + Math.PI / 4;
    b.cylinder(x, z, w * Math.cos(a), w * Math.cos(end), y + h * Math.sin(a), y + h * Math.sin(end), n, CLOTH, color, { cap: false });
  }
  for (let j = start + 2; j < b.v.length; j += STRIDE) b.v[j] = z + (b.v[j] - z) * d / w;
}

function spirit() {
  const b = new Builder();
  bead(b, 0, 0, 0, .26, .27, .23, mint);
  for (const k of sides) {
    bead(b, k * .09, .13, .17, .032, .061, .047, ink, 5);
    bead(b, k * .151, .075, .164, .045, .024, .028, rose, 5);
    bead(b, .26 * k, -.02, .02, .076, .065, .1, cream, 5);
    b.oriented([.085 * k,.288,0],[.11*k,.057,0],[-.02*k,.035,0],[0,0,.066],CLOTH,[.57,.96,.27]);
  }
  bead(b, 0, .078, .227, .025, .018, .018, ink, 4);
  return b.data();
}

function cloak(monster) {
  const b = new Builder();
  const hood = monster ? [.33,.17,.44] : [.16,.68,.67];
  b.cylinder(0,0,.44,.25,.11,.82,10,CLOTH,hood);
  bead(b,0,1,0,.54,.52,.47,hood,12);
  bead(b,0,1.13,.245,.452,.367,.33,ink,12);
  bead(b,0,.62,.03,.42,.125,.41,monster ? rose : gold);
  for (const k of sides) {
    b.cylinder(.329*k,0,.19,0,1.24,monster ? 1.95 : 1.67,6,CLOTH,monster ? gold : hood);
    bead(b,.145*k,1.26,.522,.052,.094,.047,monster ? rose : cream);
    bead(b,.245*k,1.14,.516,.057,.033,.032,rose,6);
    bead(b,.376*k,.484,0,.105,.15,.105,hood);
    bead(b,.18*k,.115,.1,.16,.115,.2,ink);
  }
  b.oriented([0,.633,.46],[.087,.087,0],[-.087,.087,0],[0,0,.024],CLOTH,monster ? ink : rose);
  return b.data();
}

const friend = spirit(), explorer = cloak(false), warden = cloak(true);
const gem = new Builder();
gem.cylinder(0,0,0,.24,-.45,0,5,CLOTH,[.45,.68,.89]);
gem.cylinder(0,0,.24,0,0,.38,5,CLOTH,[.8,1,1]);
const shard = gem.data();

export function circle(renderer, x, z, radius, width, col, parts = 24, dashed = false) {
  for (let j = 0; j < parts; j++) {
    const a = j * 6.283185 / parts, b = (j + (dashed ? .65 : 1)) * 6.283185 / parts;
    const c = Math.cos(a), s = Math.sin(a), u = Math.cos(b), v = Math.sin(b);
    const r = radius - width;
    renderer.fxQuad(x+c*radius,z+s*radius,x+u*radius,z+v*radius,x+u*r,z+v*r,x+c*r,z+s*r,.044,...col,2);
  }
}

export class Charms {
  constructor(renderer) {
    this.renderer = renderer;
  }

  draw(level, state, now, cam, time, lite) {
    const floor = state?.floor || 1;
    if (level !== this.level || floor !== this.floor) {
      this.level = level;
      this.floor = floor;
      this.traps = trapsFor(level, floor);
    }
    const r = this.renderer;
    if (!state || state.phase === "wait") return;
    for (const { echo } of state.beacons) {
      if (!echo) continue;
      const live = now >= echo.at;
      circle(r,echo.x,echo.z,TRAP_RADIUS,.09,live ? rose : gold,28,!live);
      const radius = live ? .35 : TRAP_RADIUS * Math.max(.1,(echo.at-now)/2400);
      circle(r,echo.x,echo.z,radius,.065,rose,16);
    }
    for (const site of this.traps) {
      const { x, z } = site;
      if (Math.abs(x - cam.x) > 15 || Math.abs(z - cam.z) > 16) continue;
      const phase = pulse(now - state.wakeAt, site, floor);
      const color = phase === 2 ? rose : phase === 1 ? gold : [.29,.22,.36];
      circle(r,x,z,TRAP_RADIUS,phase ? .12 : .05,color,20,phase !== 2);
      circle(r,x,z,.58,.08,color,4);
      if (phase) {
        r.fxMesh(shard,x,.6,z,.5,1,.5,...color,3,time);
        if (phase === 2) circle(r,x,z,.74 + .45 * Math.sin(time * 6),.06,color);
      }
    }
    if (state.gate) {
      circle(r,level.exit.x,level.exit.z,1.16,.1,mint,20,true);
    }
    if (lite) return;
    for (const t of level.torches) {
      if (Math.abs(t.x - cam.x) > 11 || Math.abs(t.z - cam.z) > 12 || state.darkUntil > now) continue;
      for (let i = 0; i < 4; i++) {
        const f = (time * .55 + i * .25 + Math.abs(t.x)) % 1;
        r.fxMesh(shard,t.x+t.nx*.58+Math.sin(f*7+i)*.12,1.45+f*.91,t.z+t.nz*.58,.065,.074,.065,1,.7,.34,2,time);
      }
    }
  }

  trail(level, path, gate, time) {
    if (!path?.length || level !== this.level) return;
    const from = path[0];
    const to = path[1] ?? (gate && level.kinds[from] === "exit" ? from-level.cols : from);
    if (to === from) return;
    const dx = Math.abs(to-from) === 1 ? to-from : 0;
    const dz = dx === 0 ? Math.sign(to-from) : 0;
    const cx = level.x0 + (from%level.cols+.5)*level.cell;
    const cz = level.z0 + (Math.floor(from/level.cols)+.5)*level.cell;
    for (let i = 0; i < 3; i++) {
      const dist = 2.94 + i*.38;
      const x = cx + dist*dx, z = cz + dist*dz;
      const k = .83 + .17*Math.sin(time*5-i*1.5);
      for (const side of sides) {
        const a = -.24*side*dz-.18*dx, b = .24*side*dx-.18*dz;
        this.renderer.fxQuad(x,z,x+a,z+b,x+a-dx*.105,z+b-dz*.105,x-dx*.105,z-dz*.105,.06,k,.79*k,.37*k,2);
      }
    }
  }

  avatar(e, lead, fallback, time, shield, medals) {
    const r = this.renderer;
    const bob = Math.sin(time*3 + e.id)*.06;
    if (fallback) {
      const move = Math.min(1,e.speed/4);
      r.fxMesh(explorer,e.x,Math.abs(Math.sin(time*10))*.09*move,e.z,1,1+bob*.38,1,1,1,1,3,-e.yaw);
    }
    if (lead) {
      circle(r,e.x,e.z,.66,.046,shield ? gold : mint,20,true);
      if (medals) {
        for (let j=0; j<4; j++) {
          if (!(medals & (1<<j))) continue;
          const a = time*1.6 + j*Math.PI/2;
          r.fxMesh(shard,e.x+.74+Math.cos(a)*.35,1.23+bob+Math.sin(a)*.09,e.z+.11+Math.sin(a)*.35,.14,.15,.14,1,.83,.32,3,time);
        }
      }
      r.fxMesh(friend,e.x+.74+.055*Math.sin(time*1.7),1.19+bob,e.z+.11,.85,.85,.85,1,1,1,3,.16*Math.sin(time*2));
    } else r.fxMesh(shard,e.x+.4,1.31+bob,e.z,.34,.36,.34,...mint,3,time);
  }

  monster(e, asleep, time) {
    this.renderer.fxMesh(warden,e.x,0,e.z,1.43,(asleep ? .87 : 1.51)+Math.sin(time*4)*.05,1.43,1,1,1,3,-e.yaw);
  }
}
