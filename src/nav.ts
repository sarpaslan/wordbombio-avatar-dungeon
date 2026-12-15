import { WARDEN_R, type Level, type Rect, type Round } from "../client/level.js";

const RES = 0.5;
const LOOK = 18;

function inside(s: Rect | Round, x: number, z: number, grow: number): boolean {
  if ("r" in s) {
    const dx = x - s.x;
    const dz = z - s.z;
    const r = s.r + grow;
    return dx * dx + dz * dz <= r * r;
  }
  return Math.abs(x - s.x) <= s.w / 2 + grow && Math.abs(z - s.z) <= s.h / 2 + grow;
}

export class Nav {
  readonly cols: number;
  readonly rows: number;
  readonly x0: number;
  readonly z0: number;
  readonly walk: Uint8Array;
  readonly sight: Uint8Array;
  private readonly doorOf: Int8Array;
  private readonly prev: Int32Array;
  private readonly stamp: Uint32Array;
  private readonly queue: Int32Array;
  private visit = 0;

  constructor(level: Level) {
    const b = level.bounds as { x0: number; x1: number; z0: number; z1: number };
    this.x0 = b.x0;
    this.z0 = b.z0;
    this.cols = Math.ceil((b.x1 - b.x0) / RES);
    this.rows = Math.ceil((b.z1 - b.z0) / RES);
    const n = this.cols * this.rows;
    this.walk = new Uint8Array(n);
    this.sight = new Uint8Array(n);
    this.prev = new Int32Array(n);
    this.stamp = new Uint32Array(n);
    this.queue = new Int32Array(n);
    this.doorOf = new Int8Array(n).fill(-1);
    const grow = WARDEN_R + 0.05;
    for (let r = 0; r < this.rows; r++) {
      for (let c = 0; c < this.cols; c++) {
        const x = this.x0 + (c + 0.5) * RES;
        const z = this.z0 + (r + 0.5) * RES;
        const i = r * this.cols + c;
        for (let k = 0; k < level.solids.length; k++) {
          const s = level.solids[k];
          if (!this.walk[i] && inside(s, x, z, grow)) this.walk[i] = 1;
          if (k < level.occ && !this.sight[i] && inside(s, x, z, 0)) this.sight[i] = 1;
        }
      }
    }
    for (const d of level.doors) {
      for (let i = 0; i < n; i++) {
        const x = this.x0 + ((i % this.cols) + 0.5) * RES;
        const z = this.z0 + (Math.floor(i / this.cols) + 0.5) * RES;
        if (inside(d, x, z, grow)) this.doorOf[i] = d.n;
      }
    }
  }

  cell(x: number, z: number): number {
    const c = Math.floor((x - this.x0) / RES);
    const r = Math.floor((z - this.z0) / RES);
    if (c < 0 || r < 0 || c >= this.cols || r >= this.rows) return -1;
    return r * this.cols + c;
  }

  private blocked(i: number, closed: number): boolean {
    if (i < 0 || this.walk[i]) return true;
    const d = this.doorOf[i];
    return d >= 0 && (closed & (1 << d)) !== 0;
  }

  seesThrough(ax: number, az: number, bx: number, bz: number): boolean {
    const dx = bx - ax;
    const dz = bz - az;
    const steps = Math.ceil(Math.sqrt(dx * dx + dz * dz) / (RES * 0.5));
    for (let s = 1; s < steps; s++) {
      const i = this.cell(ax + (dx * s) / steps, az + (dz * s) / steps);
      if (i < 0 || this.sight[i]) return false;
    }
    return true;
  }

  walkable(ax: number, az: number, bx: number, bz: number, closed: number): boolean {
    const dx = bx - ax;
    const dz = bz - az;
    const steps = Math.ceil(Math.sqrt(dx * dx + dz * dz) / (RES * 0.5));
    for (let s = 1; s <= steps; s++) {
      if (this.blocked(this.cell(ax + (dx * s) / steps, az + (dz * s) / steps), closed)) return false;
    }
    return true;
  }

  private nearestOpen(i: number, closed: number): number {
    if (i < 0) return -1;
    if (!this.blocked(i, closed)) return i;
    const c0 = i % this.cols;
    const r0 = Math.floor(i / this.cols);
    for (let ring = 1; ring < 8; ring++) {
      for (let dr = -ring; dr <= ring; dr++) {
        for (let dc = -ring; dc <= ring; dc++) {
          if (Math.max(Math.abs(dr), Math.abs(dc)) !== ring) continue;
          const c = c0 + dc;
          const r = r0 + dr;
          if (c < 0 || r < 0 || c >= this.cols || r >= this.rows) continue;
          const j = r * this.cols + c;
          if (!this.blocked(j, closed)) return j;
        }
      }
    }
    return -1;
  }

  center(i: number): { x: number; z: number } {
    return { x: this.x0 + ((i % this.cols) + 0.5) * RES, z: this.z0 + (Math.floor(i / this.cols) + 0.5) * RES };
  }

  distance(ax: number, az: number, bx: number, bz: number, closed: number): number {
    const path = this.path(ax, az, bx, bz, closed);
    return path ? path.length * RES : Infinity;
  }

  path(ax: number, az: number, bx: number, bz: number, closed: number): number[] | null {
    const out = this.toward(ax, az, bx, bz, closed);
    return out && out.reached ? out.cells : null;
  }

  toward(ax: number, az: number, bx: number, bz: number, closed: number): { cells: number[]; reached: boolean } | null {
    const from = this.nearestOpen(this.cell(ax, az), closed);
    const to = this.nearestOpen(this.cell(bx, bz), closed);
    if (from < 0 || to < 0) return null;
    this.visit++;
    const stamp = this.stamp;
    const prev = this.prev;
    const queue = this.queue;
    let head = 0;
    let tail = 0;
    queue[tail++] = from;
    stamp[from] = this.visit;
    prev[from] = -1;
    const cols = this.cols;
    const tc = to % cols;
    const tr = (to - tc) / cols;
    const far = (i: number) => {
      const c = i % cols;
      const r = (i - c) / cols;
      return (c - tc) * (c - tc) + (r - tr) * (r - tr);
    };
    let best = from;
    let bestFar = far(from);
    let found = from === to;
    while (head < tail && !found) {
      const i = queue[head++];
      const c = i % cols;
      const r = (i - c) / cols;
      for (let k = 0; k < 8; k++) {
        const dc = k === 0 ? 1 : k === 1 ? -1 : k === 2 || k === 3 ? 0 : k === 4 || k === 6 ? 1 : -1;
        const dr = k === 2 ? 1 : k === 3 ? -1 : k < 2 ? 0 : k < 6 ? 1 : -1;
        const nc = c + dc;
        const nr = r + dr;
        if (nc < 0 || nr < 0 || nc >= cols || nr >= this.rows) continue;
        const j = nr * cols + nc;
        if (stamp[j] === this.visit || this.blocked(j, closed)) continue;
        if (dc !== 0 && dr !== 0 && (this.blocked(r * cols + nc, closed) || this.blocked(nr * cols + c, closed))) continue;
        stamp[j] = this.visit;
        prev[j] = i;
        const f = far(j);
        if (f < bestFar) {
          bestFar = f;
          best = j;
        }
        if (j === to) {
          found = true;
          break;
        }
        queue[tail++] = j;
      }
    }
    const end = found ? to : best;
    const out: number[] = [];
    for (let i = end; i !== -1; i = prev[i]) out.push(i);
    out.reverse();
    return { cells: out, reached: found };
  }

  next(ax: number, az: number, bx: number, bz: number, closed: number): { x: number; z: number } | null {
    if (this.walkable(ax, az, bx, bz, closed)) return { x: bx, z: bz };
    const way = this.toward(ax, az, bx, bz, closed);
    if (!way) return null;
    const path = way.cells;
    if (path.length < 2) return null;
    let best = path[Math.min(1, path.length - 1)];
    for (let k = Math.min(path.length - 1, LOOK); k >= 1; k--) {
      const p = this.center(path[k]);
      if (this.walkable(ax, az, p.x, p.z, closed)) {
        best = path[k];
        break;
      }
    }
    if (best === path[path.length - 1] && this.walkable(ax, az, bx, bz, closed)) return { x: bx, z: bz };
    return this.center(best);
  }
}
