const TEX = 256;
const FLOOR = 0;
const BRICK = 1;
const WOOD = 2;
const IRON = 3;
const TOP = 4;
const CLOTH = 5;
const STONE = 6;
const COBBLE = 7;
const LAYERS = 8;

function hash(x, y, s) {
  let h = Math.imul(x | 0, 374761393) ^ Math.imul(y | 0, 668265263) ^ Math.imul(s | 0, 1274126177);
  h = Math.imul(h ^ (h >>> 13), 1103515245);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

function noise(x, y, period, s) {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const fx = x - xi;
  const fy = y - yi;
  const ux = fx * fx * (3 - 2 * fx);
  const uy = fy * fy * (3 - 2 * fy);
  const x0 = xi % period;
  const y0 = yi % period;
  const x1 = x0 + 1 === period ? 0 : x0 + 1;
  const y1 = y0 + 1 === period ? 0 : y0 + 1;
  const a = hash(x0, y0, s);
  const b = hash(x1, y0, s);
  const c = hash(x0, y1, s);
  const d = hash(x1, y1, s);
  return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
}

function fbm(x, y, period, s, octaves = 4) {
  let sum = 0;
  let amp = 0.5;
  let f = 1;
  for (let o = 0; o < octaves; o++) {
    sum += amp * noise(x * f, y * f, period * f, s + o * 17);
    amp *= 0.5;
    f *= 2;
  }
  return sum;
}

function worley(u, v, cells, s) {
  const x = u * cells;
  const y = v * cells;
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  let d1 = 9;
  let d2 = 9;
  let id = 0;
  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      const cx = xi + dx;
      const cy = yi + dy;
      const wx = ((cx % cells) + cells) % cells;
      const wy = ((cy % cells) + cells) % cells;
      const px = cx + 0.15 + 0.7 * hash(wx, wy, s);
      const py = cy + 0.15 + 0.7 * hash(wx, wy, s + 5);
      const d = (px - x) * (px - x) + (py - y) * (py - y);
      if (d < d1) {
        d2 = d1;
        d1 = d;
        id = wx * 131 + wy;
      } else if (d < d2) d2 = d;
    }
  }
  return { edge: Math.sqrt(d2) - Math.sqrt(d1), id };
}

const clamp = (v) => (v < 0 ? 0 : v > 255 ? 255 : v);

function paint(out, layer, fn) {
  const base = layer * TEX * TEX * 4;
  const px = [0, 0, 0];
  for (let y = 0; y < TEX; y++) {
    for (let x = 0; x < TEX; x++) {
      fn(x / TEX, y / TEX, px);
      const i = base + (y * TEX + x) * 4;
      out[i] = clamp(px[0] * 255);
      out[i + 1] = clamp(px[1] * 255);
      out[i + 2] = clamp(px[2] * 255);
      out[i + 3] = 255;
    }
  }
}

function makeTextures() {
  const out = new Uint8Array(LAYERS * TEX * TEX * 4);

  paint(out, FLOOR, (u, v, px) => {
    const w = worley(u, v, 5, 11);
    const tone = 0.78 + 0.22 * hash(w.id, 3, 7);
    const n = fbm(u * 16, v * 16, 16, 3);
    const fine = fbm(u * 64, v * 64, 64, 9, 2);
    const grout = Math.min(1, w.edge / 0.07);
    const crack = fbm(u * 8, v * 8, 8, 21) > 0.66 && Math.abs(fbm(u * 24, v * 24, 24, 4) - 0.5) < 0.012 ? 0.55 : 1;
    const g = (0.42 + 0.25 * n + 0.12 * fine) * tone * (0.35 + 0.65 * grout) * crack;
    px[0] = g * 1.02;
    px[1] = g * 0.96;
    px[2] = g * 0.9;
  });

  paint(out, BRICK, (u, v, px) => {
    const rows = 8;
    const row = Math.floor(v * rows);
    const off = row % 2 ? 0.5 : 0;
    const cols = 4;
    const bu = (u * cols + off) % cols;
    const col = Math.floor(bu);
    const fu = bu - col;
    const fv = v * rows - row;
    const edge = Math.min(fu * 2.2, (1 - fu) * 2.2, fv * 1.1 * 2.2 / 1.1, (1 - fv) * 2.2);
    const mortar = Math.min(1, edge / 0.09);
    const tone = 0.72 + 0.28 * hash(col, row, 3);
    const n = fbm(u * 32, v * 32, 32, 5, 3);
    const chip = fbm(u * 16, v * 16, 16, 8) > 0.68 ? 0.7 : 1;
    const g = (0.4 + 0.3 * n) * tone * (0.3 + 0.7 * mortar) * chip;
    px[0] = g * 1.0;
    px[1] = g * 0.93;
    px[2] = g * 0.86;
  });

  paint(out, WOOD, (u, v, px) => {
    const planks = 4;
    const p = Math.floor(u * planks);
    const fu = u * planks - p;
    const gap = Math.min(1, Math.min(fu, 1 - fu) / 0.05);
    const grain = 0.5 + 0.5 * Math.sin((v * 40 + fbm(u * 8 + p, v * 2, 8, 2) * 8 + p * 3) * Math.PI);
    const tone = 0.75 + 0.25 * hash(p, 1, 4);
    const knot = fbm(u * 12, v * 12, 12, 6) > 0.72 ? 0.65 : 1;
    const g = (0.55 + 0.2 * grain + 0.15 * fbm(u * 32, v * 64, 32, 7, 2)) * tone * (0.3 + 0.7 * gap) * knot;
    px[0] = g * 0.62;
    px[1] = g * 0.42;
    px[2] = g * 0.25;
  });

  paint(out, IRON, (u, v, px) => {
    const n = fbm(u * 24, v * 24, 24, 12);
    const rust = Math.max(0, fbm(u * 6, v * 6, 6, 13) - 0.5) * 2;
    const g = 0.28 + 0.2 * n;
    px[0] = g + rust * 0.25;
    px[1] = g + rust * 0.1;
    px[2] = g * 1.05;
  });

  paint(out, TOP, (u, v, px) => {
    const n = fbm(u * 16, v * 16, 16, 14);
    const g = 0.2 + 0.12 * n;
    px[0] = g;
    px[1] = g * 0.97;
    px[2] = g * 0.95;
  });

  paint(out, CLOTH, (u, v, px) => {
    const weave = 0.5 + 0.5 * Math.sin(u * TEX * 0.8) * Math.sin(v * TEX * 0.8);
    const n = fbm(u * 8, v * 8, 8, 15);
    const g = 0.55 + 0.25 * n + 0.08 * weave;
    px[0] = g;
    px[1] = g;
    px[2] = g;
  });

  paint(out, STONE, (u, v, px) => {
    const n = fbm(u * 12, v * 12, 12, 16);
    const fine = fbm(u * 48, v * 48, 48, 17, 2);
    const g = 0.5 + 0.22 * n + 0.1 * fine;
    px[0] = g;
    px[1] = g * 0.97;
    px[2] = g * 0.93;
  });

  paint(out, COBBLE, (u, v, px) => {
    const w = worley(u, v, 9, 19);
    const tone = 0.7 + 0.3 * hash(w.id, 9, 3);
    const grout = Math.min(1, w.edge / 0.12);
    const moss = Math.max(0, fbm(u * 6, v * 6, 6, 20) - 0.45) * (1 - grout);
    const g = (0.45 + 0.2 * fbm(u * 32, v * 32, 32, 21, 3)) * tone * (0.25 + 0.75 * grout);
    px[0] = g * 0.95 - moss * 0.1;
    px[1] = g + moss * 0.35;
    px[2] = g * 1.02 - moss * 0.1;
  });

  return out;
}

const pixels = makeTextures();
self.postMessage(pixels, [pixels.buffer]);
