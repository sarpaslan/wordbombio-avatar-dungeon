import { WALL_H, random } from "./level.js";
import { BRICK, CLOTH, COBBLE, FLOOR, IRON, STONE, TOP, WOOD } from "./layers.js";

export const STRIDE = 16;
const IRON_COL = [0.5, 0.5, 0.54];
const WALL_TOP = [0.71, 0.75, 0.99];

export class Builder {
  constructor() {
    this.v = [];
    this.px = 0;
    this.pz = 0;
  }

  vert(x, y, z, nx, ny, nz, u, v, c, layer, emit = 0, cut = 0) {
    this.v.push(x, y, z, nx, ny, nz, u, v, c[0], c[1], c[2], layer, emit, cut, this.px, this.pz);
  }

  piece(x, z, build) {
    this.px = x;
    this.pz = z;
    build();
    this.px = 0;
    this.pz = 0;
  }

  tri(a, b, c, n, uv, col, layer, emit = 0, cut = [0, 0, 0]) {
    this.vert(a[0], a[1], a[2], n[0], n[1], n[2], uv[0], uv[1], col, layer, emit, cut[0]);
    this.vert(b[0], b[1], b[2], n[0], n[1], n[2], uv[2], uv[3], col, layer, emit, cut[1]);
    this.vert(c[0], c[1], c[2], n[0], n[1], n[2], uv[4], uv[5], col, layer, emit, cut[2]);
  }

  quad(a, b, c, d, n, uv, col, layer, emit = 0, cut = [0, 0, 0, 0]) {
    this.tri(a, b, c, n, [uv[0], uv[1], uv[2], uv[3], uv[4], uv[5]], col, layer, emit, [cut[0], cut[1], cut[2]]);
    this.tri(a, c, d, n, [uv[0], uv[1], uv[4], uv[5], uv[6], uv[7]], col, layer, emit, [cut[0], cut[2], cut[3]]);
  }

  box(x0, x1, y0, y1, z0, z1, side, top, col, opts = {}) {
    const s = opts.scale ?? 0.5;
    const topCol = opts.topCol ?? col;
    const cut = opts.cut ? 1 : 0;
    const ct = [cut, cut, cut, cut];
    const cs = [0, 0, cut, cut];
    const tu = (x, z) => [x * s, z * s];
    const t = [...tu(x0, z0), ...tu(x1, z0), ...tu(x1, z1), ...tu(x0, z1)];
    this.quad([x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1], [0, 1, 0], t, topCol, top, opts.emit ?? 0, ct);
    const sides = [
      [[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], [0, 0, 1], x0, x1],
      [[x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0], [0, 0, -1], -x1, -x0],
      [[x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [1, 0, 0], -z1, -z0],
      [[x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], [-1, 0, 0], z0, z1],
    ];
    for (const [a, b, c, d, n, u0, u1] of sides) {
      const uv = [u0 * s, y0 * s, u1 * s, y0 * s, u1 * s, y1 * s, u0 * s, y1 * s];
      this.quad(a, b, c, d, n, uv, col, side, opts.emit ?? 0, cs);
    }
  }

  wall(x, z, w, h, col, height = WALL_H, pieces = null) {
    const along = w >= h;
    const len = along ? w : h;
    const n = Math.max(1, Math.round(len / 1.2));
    for (let i = 0; i < n; i++) {
      const a = -len / 2 + (len * i) / n;
      const b = -len / 2 + (len * (i + 1)) / n;
      const m = (a + b) / 2;
      if (pieces) pieces.push(along ? { x0: x + a, x1: x + b, z0: z - h / 2, z1: z + h / 2 } : { x0: x - w / 2, x1: x + w / 2, z0: z + a, z1: z + b });
      if (along) this.piece(x + m, z, () => this.box(x + a, x + b, 0, height, z - h / 2, z + h / 2, BRICK, TOP, col, { scale: 0.42, topCol: WALL_TOP, cut: true }));
      else this.piece(x, z + m, () => this.box(x - w / 2, x + w / 2, 0, height, z + a, z + b, BRICK, TOP, col, { scale: 0.42, topCol: WALL_TOP, cut: true }));
    }
  }

  cylinder(cx, cz, r0, r1, y0, y1, sides, layer, col, opts = {}) {
    const emit = opts.emit ?? 0;
    const cap = opts.cap !== false;
    const s = opts.scale ?? 0.5;
    for (let i = 0; i < sides; i++) {
      const a0 = (i / sides) * Math.PI * 2 + (opts.turn ?? 0);
      const a1 = ((i + 1) / sides) * Math.PI * 2 + (opts.turn ?? 0);
      const c0 = Math.cos(a0);
      const s0 = Math.sin(a0);
      const c1 = Math.cos(a1);
      const s1 = Math.sin(a1);
      const am = (a0 + a1) / 2;
      const slope = (r0 - r1) / Math.max(0.01, y1 - y0);
      const n = [Math.cos(am), slope, Math.sin(am)];
      const u0 = (i / sides) * r0 * 6.28 * s;
      const u1 = ((i + 1) / sides) * r0 * 6.28 * s;
      this.quad([cx + c0 * r0, y0, cz + s0 * r0], [cx + c0 * r1, y1, cz + s0 * r1], [cx + c1 * r1, y1, cz + s1 * r1], [cx + c1 * r0, y0, cz + s1 * r0], n, [u0, y0 * s, u0, y1 * s, u1, y1 * s, u1, y0 * s], col, layer, emit);
      if (cap && r1 > 0) this.tri([cx, y1, cz], [cx + c1 * r1, y1, cz + s1 * r1], [cx + c0 * r1, y1, cz + s0 * r1], [0, 1, 0], [cx * s, cz * s, (cx + c1 * r1) * s, (cz + s1 * r1) * s, (cx + c0 * r1) * s, (cz + s0 * r1) * s], opts.capCol ?? col, opts.capLayer ?? layer, emit);
    }
  }

  oriented(c, ax, ay, az, layer, col, emit = 0) {
    const p = (sx, sy, sz) => [c[0] + ax[0] * sx + ay[0] * sy + az[0] * sz, c[1] + ax[1] * sx + ay[1] * sy + az[1] * sz, c[2] + ax[2] * sx + ay[2] * sy + az[2] * sz];
    const norm = (v) => {
      const l = Math.hypot(v[0], v[1], v[2]) || 1;
      return [v[0] / l, v[1] / l, v[2] / l];
    };
    const faces = [
      [[-1, -1, 1], [1, -1, 1], [1, 1, 1], [-1, 1, 1], az],
      [[1, -1, -1], [-1, -1, -1], [-1, 1, -1], [1, 1, -1], az.map((v) => -v)],
      [[1, -1, 1], [1, -1, -1], [1, 1, -1], [1, 1, 1], ax],
      [[-1, -1, -1], [-1, -1, 1], [-1, 1, 1], [-1, 1, -1], ax.map((v) => -v)],
      [[-1, 1, 1], [1, 1, 1], [1, 1, -1], [-1, 1, -1], ay],
      [[-1, -1, -1], [1, -1, -1], [1, -1, 1], [-1, -1, 1], ay.map((v) => -v)],
    ];
    const lx = Math.hypot(...ax);
    const ly = Math.hypot(...ay);
    for (const [a, b, cc, d, n] of faces) {
      this.quad(p(...a), p(...b), p(...cc), p(...d), norm(n), [0, 0, lx, 0, lx, ly, 0, ly], col, layer, emit);
    }
  }

  data() {
    return new Float32Array(this.v);
  }
}

const tint = (rand, base, spread) => {
  const k = 1 - spread / 2 + rand() * spread;
  return [base[0] * k, base[1] * k, base[2] * k];
};

function floorAo(level, x, z) {
  let d = 9;
  for (let i = 0; i < level.occ; i++) {
    const s = level.solids[i];
    let q;
    if (s.r !== undefined) q = Math.hypot(x - s.x, z - s.z) - s.r;
    else q = Math.max(Math.abs(x - s.x) - s.w / 2, Math.abs(z - s.z) - s.h / 2);
    if (q < d) d = q;
  }
  return 0.55 + 0.45 * Math.min(1, Math.max(0, d) / 1.1);
}

export function flame(b, x, y, z, size, col) {
  const h = size * 1.6;
  const r = size * 0.45;
  const top = [x, y + h, z];
  const mid = y + h * 0.3;
  const ring = [];
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2;
    ring.push([x + Math.cos(a) * r, mid, z + Math.sin(a) * r]);
  }
  for (let i = 0; i < 5; i++) {
    const a = ring[i];
    const c = ring[(i + 1) % 5];
    b.tri(a, top, c, [0, 0.3, 1], [0, 0.3, 0.5, 1, 1, 0.3], col, CLOTH, 1);
    b.tri(c, [x, y, z], a, [0, -1, 0], [1, 0.3, 0.5, 0, 0, 0.3], col, CLOTH, 1);
  }
}

export function buildLevel(level) {
  const b = new Builder();
  const rand = random(level.seed ^ 0x5bd1e995);
  const X1 = level.x0 + level.cols * level.cell;
  const Z1 = level.z0 + level.rows * level.cell;
  const step = 1;
  const stride = level.cols * level.cell + 1;
  const ao = new Float32Array(stride * (level.rows * level.cell + 1));
  for (let z = level.z0; z <= Z1; z++) {
    for (let x = level.x0; x <= X1; x++) ao[(z-level.z0)*stride+x-level.x0] = floorAo(level,x,z);
  }
  for (let z = level.z0; z < Z1 - 1e-6; z += step) {
    for (let x = level.x0; x < X1 - 1e-6; x += step) {
      const corner = (z-level.z0)*stride+x-level.x0;
      const a = ao[corner], bb = ao[corner+1], c = ao[corner+stride+1], d = ao[corner+stride];
      const uv = [x * 0.3, z * 0.3, (x + step) * 0.3, z * 0.3, (x + step) * 0.3, (z + step) * 0.3, x * 0.3, (z + step) * 0.3];
      b.v.push(x, 0, z, 0, 1, 0, uv[0], uv[1], a, a * 0.97, a * 0.94, FLOOR, 0, 0, 0, 0);
      b.v.push(x + step, 0, z, 0, 1, 0, uv[2], uv[3], bb, bb * 0.97, bb * 0.94, FLOOR, 0, 0, 0, 0);
      b.v.push(x + step, 0, z + step, 0, 1, 0, uv[4], uv[5], c, c * 0.97, c * 0.94, FLOOR, 0, 0, 0, 0);
      b.v.push(x, 0, z, 0, 1, 0, uv[0], uv[1], a, a * 0.97, a * 0.94, FLOOR, 0, 0, 0, 0);
      b.v.push(x + step, 0, z + step, 0, 1, 0, uv[4], uv[5], c, c * 0.97, c * 0.94, FLOOR, 0, 0, 0, 0);
      b.v.push(x, 0, z + step, 0, 1, 0, uv[6], uv[7], d, d * 0.97, d * 0.94, FLOOR, 0, 0, 0, 0);
    }
  }
  sanctuary(b, level);
  const ct = level.court;
  b.quad([ct.x0, 0, ct.z0], [ct.x1, 0, ct.z0], [ct.x1, 0, ct.z1 + 0.6], [ct.x0, 0, ct.z1 + 0.6], [0, 1, 0], [ct.x0 * 0.4, ct.z0 * 0.4, ct.x1 * 0.4, ct.z0 * 0.4, ct.x1 * 0.4, ct.z1 * 0.4, ct.x0 * 0.4, ct.z1 * 0.4], [0.75, 0.8, 0.85], COBBLE);

  const pieces = [];
  for (let i = 0; i < level.walls; i++) {
    const s = level.solids[i];
    const k = 0.85 + rand() * 0.15;
    b.wall(s.x, s.z, s.w, s.h, [k, k * 0.97, k * 0.94], WALL_H, pieces);
  }
  for (let i = level.walls; i < level.occ; i++) {
    const s = level.solids[i];
    const col = tint(rand, [0.85, 0.83, 0.8], 0.12);
    b.box(s.x - 0.44, s.x + 0.44, 0, 0.24, s.z - 0.44, s.z + 0.44, STONE, STONE, col);
    b.box(s.x - 0.38, s.x + 0.38, 0.24, 0.34, s.z - 0.38, s.z + 0.38, STONE, STONE, col);
    b.piece(s.x, s.z, () => {
      sinks(b, 0.98, () => b.cylinder(s.x, s.z, s.r, s.r * 0.9, 0.34, WALL_H - 0.24, 8, STONE, col, { cap: false }));
      sinks(b, 0.99, () => b.box(s.x - 0.38, s.x + 0.38, WALL_H - 0.24, WALL_H - 0.14, s.z - 0.38, s.z + 0.38, STONE, STONE, col));
      sinks(b, 1, () => b.box(s.x - 0.44, s.x + 0.44, WALL_H - 0.14, WALL_H, s.z - 0.44, s.z + 0.44, STONE, TOP, col, { topCol: WALL_TOP }));
    });
  }

  for (const bar of level.bars) bars(b, bar, 0);

  for (const p of level.props) prop(b, p, rand);

  for (const bc of level.beacons) {
    b.cylinder(bc.x, bc.z, 0.68, 0.62, 0, 0.18, 8, STONE, [0.7, 0.72, 0.75], { turn: 0.39 });
    b.cylinder(bc.x, bc.z, .48, .49, .18, .24, 8, IRON, [.94,.63,.27],{emit:2});
    b.cylinder(bc.x, bc.z, .48, .52, .96, 1.01, 8, IRON, [.4,.89,1],{emit:2});
    b.cylinder(bc.x, bc.z, 0.38, 0.32, 0.18, 0.85, 8, STONE, [0.62, 0.64, 0.68], { turn: 0.39, cap: false });
    b.cylinder(bc.x, bc.z, 0.32, 0.55, 0.85, 1.02, 8, IRON, [1.1, 1.04, 1.34], { turn: 0.39, capCol: [0.46, 0.31, 0.48] });
  }

  const pile = (x, z, n) => {
    for (let i = 0; i < n; i++) {
      const a = rand() * 6.28;
      const r = rand() * 0.5;
      const px = x + Math.cos(a) * r;
      const pz = z + Math.sin(a) * r;
      const ang = rand() * 3.14;
      const l = 0.18 + rand() * 0.2;
      b.oriented([px, 0.03, pz], [Math.cos(ang) * l, 0, Math.sin(ang) * l], [0, 0.03, 0], [-Math.sin(ang) * 0.035, 0, Math.cos(ang) * 0.035], STONE, [0.95, 0.92, 0.82]);
    }
    const sx = x + (rand() - 0.5) * 0.3;
    const sz = z + (rand() - 0.5) * 0.3;
    b.box(sx - 0.1, sx + 0.1, 0, 0.17, sz - 0.11, sz + 0.11, STONE, STONE, [0.95, 0.92, 0.82]);
    b.box(sx - 0.07, sx - 0.02, 0.07, 0.12, sz + 0.105, sz + 0.115, CLOTH, CLOTH, [0.05, 0.05, 0.05]);
    b.box(sx + 0.02, sx + 0.07, 0.07, 0.12, sz + 0.105, sz + 0.115, CLOTH, CLOTH, [0.05, 0.05, 0.05]);
  };
  const half = level.cell / 2 - 0.9;
  for (let r = 0; r < level.rows; r++) {
    for (let c = 0; c < level.cols; c++) {
      const kind = level.kinds[r * level.cols + c];
      const cx = level.x0 + (c + 0.5) * level.cell;
      const cz = level.z0 + (r + 0.5) * level.cell;
      const corner = () => [cx + (rand() < 0.5 ? -1 : 1) * (half - rand() * 0.3), cz + (rand() < 0.5 ? -1 : 1) * (half - rand() * 0.3)];
      if (kind === "lair") for (let i = 0; i < 3; i++) pile(...corner(), 6);
      else if (kind !== "cage" && kind !== "spawn" && rand() < 0.35) pile(...corner(), 3);
      if (kind === "cage") {
        for (let i = 0; i < 4; i++) {
          const [x, z] = corner();
          b.box(x - 0.35, x + 0.35, 0, 0.06, z - 0.5, z + 0.5, WOOD, WOOD, [0.55, 0.45, 0.32]);
        }
      }
      const rubble = 2 + Math.floor(rand() * 4);
      for (let i = 0; i < rubble; i++) {
        const [x, z] = corner();
        const s = 0.08 + rand() * 0.14;
        const col = tint(rand, [0.6, 0.57, 0.53], 0.3);
        b.box(x - s, x + s, 0, s * 1.2, z - s * 0.8, z + s * 0.8, STONE, STONE, col);
      }
    }
  }
  for (const t of level.torches) {
    const bx = t.x - t.nx * 0.05;
    const bz = t.z - t.nz * 0.05;
    const p = pieces.find((q) => bx > q.x0 && bx < q.x1 && bz > q.z0 && bz < q.z1);
    b.piece(p ? (p.x0 + p.x1) / 2 : bx, p ? (p.z0 + p.z1) / 2 : bz, () => sinks(b, 2, () => torch(b, t)));
  }
  return b.data();
}

function sinks(b, level, build) {
  const from = b.v.length;
  build();
  for (let k = from + 13; k < b.v.length; k += STRIDE) b.v[k] = level;
}

function torch(b, t) {
  const tx = -t.nz;
  const tz = t.nx;
  const slab = (n0, n1, s0, s1, y0, y1, layer, col) => {
    const xa = t.x + t.nx * n0 + tx * s0;
    const xb = t.x + t.nx * n1 + tx * s1;
    const za = t.z + t.nz * n0 + tz * s0;
    const zb = t.z + t.nz * n1 + tz * s1;
    b.box(Math.min(xa, xb), Math.max(xa, xb), y0, y1, Math.min(za, zb), Math.max(za, zb), layer, layer, col);
  };
  slab(-0.03, 0.04, -0.1, 0.1, 0.98, 1.34, IRON, IRON_COL);
  slab(0.04, 0.07, -0.05, 0.05, 1.02, 1.3, IRON, [0.42, 0.42, 0.46]);
  slab(0.04, 0.27, -0.025, 0.025, 1.14, 1.2, IRON, IRON_COL);
  const sx = t.x + t.nx * 0.3;
  const sz = t.z + t.nz * 0.3;
  b.cylinder(sx, sz, 0.085, 0.095, 1.12, 1.24, 6, IRON, IRON_COL);
  b.cylinder(sx, sz, 0.045, 0.065, 0.96, 1.42, 5, WOOD, [0.7, 0.6, 0.5]);
  slab(0.04, 0.27, -0.02, 0.02, 1.0, 1.04, IRON, IRON_COL);
  slab(0.25, 0.29, -0.02, 0.02, 0.96, 1.04, IRON, IRON_COL);
  flame(b, sx, 1.42, sz, 0.17, [1.0, 0.62, 0.22]);
}

function bars(b, box, y0, height = 1.95, ox = 0, oz = 0) {
  const along = box.w >= box.h;
  const len = along ? box.w : box.h;
  const n = Math.max(2, Math.round(len / 0.3));
  const col = [0.55, 0.55, 0.6];
  const at = (t) => (along ? [box.x + t, box.z] : [box.x, box.z + t]);
  const rails = [y0 + 0.08, y0 + height - 0.12, y0 + height * 0.55];
  for (let i = 0; i <= n; i++) {
    const t = -len / 2 + (len * i) / n;
    const [x, z] = at(t);
    b.piece(x + ox, z + oz, () => sinks(b, 1, () => {
      b.box(x - 0.035, x + 0.035, y0, y0 + height, z - 0.035, z + 0.035, IRON, IRON, col);
      if (i === n) return;
      const t1 = -len / 2 + (len * (i + 1)) / n;
      for (const y of rails) {
        if (along) b.box(box.x + t, box.x + t1, y, y + 0.08, box.z - 0.05, box.z + 0.05, IRON, IRON, col);
        else b.box(box.x - 0.05, box.x + 0.05, y, y + 0.08, box.z + t, box.z + t1, IRON, IRON, col);
      }
    }));
  }
}

export function buildDoor(door) {
  const b = new Builder();
  bars(b, { x: 0, z: 0, w: door.w, h: door.h }, 0, door.kind === "gate" ? 2.1 : 1.95, door.x, door.z);
  return b.data();
}

function prop(b, p, rand) {
  const { x, z } = p;
  const turn = p.a === 1;
  const wood = tint(rand, [0.9, 0.85, 0.78], 0.2);
  if (p.t === "crate") {
    const s = 0.42;
    b.box(x - s, x + s, 0, 0.84, z - s, z + s, WOOD, WOOD, wood, { scale: 1.1 });
    b.box(x - s - 0.02, x + s + 0.02, 0.38, 0.46, z - s - 0.02, z + s + 0.02, WOOD, WOOD, [wood[0] * 0.6, wood[1] * 0.6, wood[2] * 0.6]);
    if (rand() < 0.5) b.box(x - 0.3, x + 0.3, 0.84, 1.4, z - 0.3, z + 0.3, WOOD, WOOD, wood, { scale: 1.1 });
  } else if (p.t === "barrel") {
    b.cylinder(x, z, 0.34, 0.38, 0, 0.45, 10, WOOD, wood, { cap: false, scale: 1.2 });
    b.cylinder(x, z, 0.38, 0.34, 0.45, 0.9, 10, WOOD, wood, { scale: 1.2, capCol: [0.35, 0.25, 0.15] });
    b.cylinder(x, z, 0.375, 0.39, 0.2, 0.26, 10, IRON, [0.5, 0.5, 0.52], { cap: false });
    b.cylinder(x, z, 0.39, 0.375, 0.64, 0.7, 10, IRON, [0.5, 0.5, 0.52], { cap: false });
  } else if (p.t === "cart") {
    const w = turn ? 1.7 : 1.05;
    const d = turn ? 1.05 : 1.7;
    b.box(x - w / 2, x + w / 2, 0.42, 0.55, z - d / 2, z + d / 2, WOOD, WOOD, wood, { scale: 1.1 });
    const rim = 0.08;
    b.box(x - w / 2, x + w / 2, 0.55, 0.85, z - d / 2, z - d / 2 + rim, WOOD, WOOD, wood);
    b.box(x - w / 2, x + w / 2, 0.55, 0.85, z + d / 2 - rim, z + d / 2, WOOD, WOOD, wood);
    b.box(x - w / 2, x - w / 2 + rim, 0.55, 0.85, z - d / 2, z + d / 2, WOOD, WOOD, wood);
    b.box(x + w / 2 - rim, x + w / 2, 0.55, 0.85, z - d / 2, z + d / 2, WOOD, WOOD, wood);
    if (rand() < 0.6) b.box(x - w / 3, x + w / 4, 0.55, 0.7, z - d / 4, z + d / 3, STONE, STONE, [0.45, 0.43, 0.4]);
    for (const s of [-1, 1]) {
      for (const t of [-0.3, 0.3]) {
        const wx = turn ? x + t * w : x + s * (w / 2 + 0.06);
        const wz = turn ? z + s * (d / 2 + 0.06) : z + t * d;
        const ax = turn ? [0, 0, 0.06] : [0.06, 0, 0];
        const r = 0.3;
        for (let i = 0; i < 6; i++) {
          const a = (i / 6) * Math.PI;
          const dir = turn ? [Math.cos(a) * r, Math.sin(a) * r, 0] : [0, Math.sin(a) * r, Math.cos(a) * r];
          const side = turn ? [-Math.sin(a) * 0.05, Math.cos(a) * 0.05, 0] : [0, Math.cos(a) * 0.05, -Math.sin(a) * 0.05];
          b.oriented([wx, 0.3, wz], dir, side, ax, WOOD, [0.45, 0.32, 0.2]);
        }
      }
    }
    const f = p.f === 1 ? 1 : -1;
    const hx = turn ? x + f * (w / 2 + 0.45) : x;
    const hz = turn ? z : z + f * (d / 2 + 0.45);
    for (const s of [-0.25, 0.25]) {
      if (turn) b.box(hx - 0.45, hx + 0.45, 0.5, 0.56, hz + s - 0.03, hz + s + 0.03, WOOD, WOOD, wood);
      else b.box(hx + s - 0.03, hx + s + 0.03, 0.5, 0.56, hz - 0.45, hz + 0.45, WOOD, WOOD, wood);
    }
  } else if (p.t === "barricade") {
    const len = 1.9;
    const ax = turn ? [1, 0, 0] : [0, 0, 1];
    const side = turn ? [0, 0, 1] : [1, 0, 0];
    for (const s of [-1, 1]) {
      const px = x + ax[0] * s * (len / 2 - 0.1);
      const pz = z + ax[2] * s * (len / 2 - 0.1);
      b.box(px - 0.07, px + 0.07, 0, 1.05, pz - 0.07, pz + 0.07, WOOD, WOOD, wood);
    }
    for (const s of [-1, 1]) {
      const ang = 0.5 * s;
      const u = [ax[0] * Math.cos(ang) * (len / 2), Math.sin(ang) * (len / 2), ax[2] * Math.cos(ang) * (len / 2)];
      const v = [-ax[0] * Math.sin(ang) * 0.09, Math.cos(ang) * 0.09, -ax[2] * Math.sin(ang) * 0.09];
      b.oriented([x + side[0] * 0.08 * s, 0.55, z + side[2] * 0.08 * s], u, v, side.map((q) => q * 0.04), WOOD, wood);
    }
    b.oriented([x, 0.95, z], ax.map((q) => q * (len / 2 + 0.1)), [0, 0.08, 0], side.map((q) => q * 0.05), WOOD, wood);
  } else if (p.t === "coffin") {
    const w = turn ? 1.9 : 0.95;
    const d = turn ? 0.95 : 1.9;
    const col = tint(rand, [0.72, 0.72, 0.74], 0.15);
    b.box(x - w / 2, x + w / 2, 0, 0.55, z - d / 2, z + d / 2, STONE, STONE, col);
    b.box(x - w / 2 - 0.05, x + w / 2 + 0.05, 0.55, 0.65, z - d / 2 - 0.05, z + d / 2 + 0.05, STONE, STONE, [col[0] * 0.9, col[1] * 0.9, col[2] * 0.9]);
    const cross = [col[0] * 0.8, col[1] * 0.8, col[2] * 0.8];
    if (turn) {
      b.box(x - 0.6, x + 0.6, 0.65, 0.7, z - 0.06, z + 0.06, STONE, STONE, cross);
      b.box(x - 0.42, x - 0.3, 0.65, 0.7, z - 0.3, z + 0.3, STONE, STONE, cross);
    } else {
      b.box(x - 0.06, x + 0.06, 0.65, 0.7, z - 0.6, z + 0.6, STONE, STONE, cross);
      b.box(x - 0.3, x + 0.3, 0.65, 0.7, z - 0.42, z - 0.3, STONE, STONE, cross);
    }
  }
}

export function buildFlameBall() {
  const b = new Builder();
  flame(b, 0, 0, 0, 1, [1, 1, 1]);
  return b.data();
}

function sanctuary(b, level) {
  const { x, z } = level.spawn;
  const gold = [1.45, 1.02, .52];
  const amethyst = level.floor === 2, ember = level.floor === 3;
  const rug = amethyst ? [.81,.43,1.08] : ember ? [1.04,.38,.35] : [.29,.78,.91];
  const crystal = amethyst ? [.57,.22,.75] : ember ? [.86,.28,.16] : [.19,.35,.63];
  const tip = amethyst ? [.93,.57,1] : ember ? [1,.76,.25] : [.39,.84,.98];
  const band = (r, w, y, col, n, turn) => {
    for (let i = 0; i < n; i++) {
      const a = turn + (i + .5) * 2 * Math.PI / n;
      const c = Math.cos(a), s = Math.sin(a), l = r * Math.tan(Math.PI / n);
      b.oriented([x+c*r,y,z+s*r],[w*c,0,w*s],[0,.003,0],[-l*s,0,l*c],CLOTH,col);
    }
  };
  b.cylinder(x,z,2.74,2.74,.003,.012,8,CLOTH,rug,{ turn: Math.PI / 8 });
  band(2.42,.064,.018,gold,8,Math.PI / 8);
  band(2.24,.018,.021,gold,8,Math.PI / 8);
  band(1.2,.024,.018,[.67,1.24,1.27],16,0);
  for (let i=0;i<8;i++) {
    const a = i*Math.PI/4, c=Math.cos(a), s=Math.sin(a);
    const l = i%2 ? 1.52 : 1.99;
    const side = [x+c*.74-s*.24,.026,z+s*.74+c*.24];
    const other = [x+c*.74+s*.24,.026,z+s*.74-c*.24];
    b.quad([x,.026,z],side,[x+c*l,.026,z+s*l],other,[0,1,0],[0,0,0,1,1,1,1,0],i%2 ? [.6,1,1.12] : gold,CLOTH);
    b.cylinder(x+c*2.15,z+s*2.15,.075,.075,.022,.029,4,CLOTH,[.28,.92,.92],{emit:2});
  }
  const cluster = (x,z,blue) => {
    for (let j=0;j<3;j++) {
      const dx=x+[0,-.28,.24][j], dz=z+[0,.23,.27][j], h=[.54,.3,.23][j];
      b.cylinder(dx,dz,h*.18,h*.11,0,h*.7,5,STONE,[1.5,1.3,1.26]);
      b.cylinder(dx,dz,h*.48,h*.18,h*.66,h,7,CLOTH,blue ? [.17,.67,.7] : [.85,.24,.37],{emit:2,capCol:cream});
    }
  };
  const cream = [1,.83,.52];
  for (let i=0; i<level.kinds.length; i++) {
    const kind = level.kinds[i];
    const cx=level.x0+(i%level.cols+.5)*level.cell, cz=level.z0+(Math.floor(i/level.cols)+.5)*level.cell;
    if (kind === "spawn" || kind === "beacon" || kind === "exit") {
      for (const sign of [-1,1]) {
        cluster(cx+sign*2.9,cz-2.96,sign===1);
        for (let j=0;j<3;j++) {
          const h=[.76,1.22,.54][j], px=cx+sign*(2.46+j*.36), pz=cz-3.19;
          b.cylinder(px,pz,.15,.18,0,h*.68,5,CLOTH,crystal,{emit:2});
          b.cylinder(px,pz,.18,0,h*.68,h,5,CLOTH,tip,{emit:2});
        }
      }
    } else if (i%2 && kind !== "cage") cluster(cx-3.02,cz-3.02,!!(i%3));
  }
}
