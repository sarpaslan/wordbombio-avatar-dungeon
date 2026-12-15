export const LIGHT_STRIDE = 8;
const GRID = 4;
const MAX_RAYS = 520;
const BASE_RAYS = 40;
const EPS = 0.0007;
const PEN = 0.32;

export class Shadows {
  constructor(level) {
    const segs = [];
    const add = (ax, az, bx, bz) => segs.push(ax, az, bx, bz);
    for (let i = 0; i < level.occ; i++) {
      const s = level.solids[i];
      if (s.r !== undefined) {
        const n = 8;
        for (let k = 0; k < n; k++) {
          const a0 = (k / n) * Math.PI * 2;
          const a1 = ((k + 1) / n) * Math.PI * 2;
          add(s.x + Math.cos(a0) * s.r, s.z + Math.sin(a0) * s.r, s.x + Math.cos(a1) * s.r, s.z + Math.sin(a1) * s.r);
        }
      } else {
        const x0 = s.x - s.w / 2;
        const x1 = s.x + s.w / 2;
        const z0 = s.z - s.h / 2;
        const z1 = s.z + s.h / 2;
        add(x0, z0, x1, z0);
        add(x1, z0, x1, z1);
        add(x1, z1, x0, z1);
        add(x0, z1, x0, z0);
      }
    }
    this.segs = new Float32Array(segs);
    const count = segs.length / 4;
    const b = level.bounds;
    this.gx0 = b.x0;
    this.gz0 = b.z0;
    this.gc = Math.ceil((b.x1 - b.x0) / GRID);
    this.gr = Math.ceil((b.z1 - b.z0) / GRID);
    const cells = Array.from({ length: this.gc * this.gr }, () => []);
    for (let i = 0; i < count; i++) {
      const ax = this.segs[i * 4];
      const az = this.segs[i * 4 + 1];
      const bx = this.segs[i * 4 + 2];
      const bz = this.segs[i * 4 + 3];
      const c0 = this.col(Math.min(ax, bx));
      const c1 = this.col(Math.max(ax, bx));
      const r0 = this.row(Math.min(az, bz));
      const r1 = this.row(Math.max(az, bz));
      for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) cells[r * this.gc + c].push(i);
    }
    this.start = new Int32Array(cells.length + 1);
    let n = 0;
    for (let i = 0; i < cells.length; i++) {
      this.start[i] = n;
      n += cells[i].length;
    }
    this.start[cells.length] = n;
    this.items = new Int32Array(n);
    n = 0;
    for (const list of cells) for (const i of list) this.items[n++] = i;
    this.stamp = new Uint32Array(count);
    this.visit = 0;
    this.near = new Int32Array(count);
    this.angles = new Float64Array(MAX_RAYS);
  }

  col(x) {
    return Math.max(0, Math.min(this.gc - 1, Math.floor((x - this.gx0) / GRID)));
  }

  row(z) {
    return Math.max(0, Math.min(this.gr - 1, Math.floor((z - this.gz0) / GRID)));
  }

  cast(lx, lz, R, out, at, r, g, b, kind, phase) {
    this.visit++;
    const segs = this.segs;
    const near = this.near;
    let nn = 0;
    const c0 = this.col(lx - R);
    const c1 = this.col(lx + R);
    const r0 = this.row(lz - R);
    const r1 = this.row(lz + R);
    for (let rr = r0; rr <= r1; rr++) {
      for (let cc = c0; cc <= c1; cc++) {
        const cell = rr * this.gc + cc;
        for (let k = this.start[cell]; k < this.start[cell + 1]; k++) {
          const i = this.items[k];
          if (this.stamp[i] === this.visit) continue;
          this.stamp[i] = this.visit;
          near[nn++] = i;
        }
      }
    }
    const angles = this.angles;
    let na = 0;
    for (let k = 0; k < BASE_RAYS; k++) angles[na++] = -Math.PI + (k / BASE_RAYS) * Math.PI * 2;
    const R2 = R * R * 1.1;
    for (let k = 0; k < nn && na < MAX_RAYS - 6; k++) {
      const i = near[k] * 4;
      for (let e = 0; e < 4; e += 2) {
        const dx = segs[i + e] - lx;
        const dz = segs[i + e + 1] - lz;
        if (dx * dx + dz * dz > R2) continue;
        const a = Math.atan2(dz, dx);
        angles[na++] = a - EPS;
        angles[na++] = a + EPS;
      }
    }
    angles.fill(Infinity, na);
    angles.sort();
    let firstX = 0;
    let firstZ = 0;
    let prevX = 0;
    let prevZ = 0;
    for (let k = 0; k <= na; k++) {
      const a = k === na ? angles[0] : angles[k];
      let hx;
      let hz;
      if (k === na) {
        hx = firstX;
        hz = firstZ;
      } else {
        const dx = Math.cos(a);
        const dz = Math.sin(a);
        let t = R;
        let hit = false;
        for (let m = 0; m < nn; m++) {
          const i = near[m] * 4;
          const ax = segs[i];
          const az = segs[i + 1];
          const ex = segs[i + 2] - ax;
          const ez = segs[i + 3] - az;
          const den = dx * ez - dz * ex;
          if (den > -1e-9 && den < 1e-9) continue;
          const wx = ax - lx;
          const wz = az - lz;
          const tt = (wx * ez - wz * ex) / den;
          if (tt < 0 || tt >= t) continue;
          const s = (wx * dz - wz * dx) / den;
          if (s < 0 || s > 1) continue;
          t = tt;
          hit = true;
        }
        if (hit) t = Math.min(R, t + PEN);
        hx = lx + dx * t;
        hz = lz + dz * t;
      }
      if (k === 0) {
        firstX = hx;
        firstZ = hz;
      } else {
        at = put(out, at, lx, lz, 0, 0, r, g, b, kind, phase);
        at = put(out, at, prevX, prevZ, (prevX - lx) / R, (prevZ - lz) / R, r, g, b, kind, phase);
        at = put(out, at, hx, hz, (hx - lx) / R, (hz - lz) / R, r, g, b, kind, phase);
      }
      prevX = hx;
      prevZ = hz;
    }
    return at;
  }
}

function put(out, at, x, z, u, v, r, g, b, kind, phase) {
  if (at + LIGHT_STRIDE > out.length) return at;
  out[at] = x;
  out[at + 1] = z;
  out[at + 2] = u;
  out[at + 3] = v;
  out[at + 4] = r;
  out[at + 5] = g;
  out[at + 6] = b;
  out[at + 7] = kind * 8 + phase;
  return at + LIGHT_STRIDE;
}
