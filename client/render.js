import { buildDoor, buildFlameBall, buildLevel, STRIDE } from "./mesh.js";
import { LIGHT_STRIDE, Shadows } from "./light.js";
import { LAYERS, TEX } from "./layers.js";

const SCENE_VS = `#version 300 es
layout(location = 0) in vec3 aPos;
layout(location = 1) in vec3 aNormal;
layout(location = 2) in vec2 aUv;
layout(location = 3) in vec3 aColor;
layout(location = 4) in vec3 aMat;
layout(location = 5) in vec2 aPivot;
uniform mat4 uVP;
uniform float uOpen;
uniform mat4 uModel;
uniform float uTime;
uniform vec3 uCut;
out vec3 vColor;
out vec2 vUv;
flat out float vLayer;
out float vEmit;
out float vShade;
void main() {
  vec4 wp = uModel * vec4(aPos, 1.0);
  if (aMat.z > 0.5 && uCut.z > 0.5) {
    vec2 d = aPivot - uCut.xy;
    if (d.y > -0.3 && d.y < 3.4 && abs(d.x) < 2.7) wp.y = aMat.z > 1.5 || uOpen > 0.5 ? wp.y - 6.0 : min(wp.y, aMat.z - 0.58);
  }
  if (aMat.y > 0.5 && aMat.y < 1.5 && aUv.y > 0.6) {
    wp.x += sin(uTime * 11.0 + wp.z * 7.0) * 0.035;
    wp.z += cos(uTime * 9.0 + wp.x * 7.0) * 0.035;
    wp.y += sin(uTime * 15.0 + wp.x * 3.0) * 0.04;
  }
  vec3 n = normalize(mat3(uModel) * aNormal);
  vShade = 0.68 + 0.3 * max(n.y, 0.0) + 0.12 * n.z;
  vColor = aColor;
  vUv = aUv;
  vLayer = aMat.x;
  vEmit = aMat.y;
  gl_Position = uVP * wp;
}`;

const SCENE_FS = `#version 300 es
precision mediump float;
precision mediump sampler2DArray;
uniform sampler2DArray uTex;
in vec3 vColor;
in vec2 vUv;
flat in float vLayer;
in float vEmit;
in float vShade;
out vec4 outColor;
void main() {
  vec3 t = texture(uTex, vec3(vUv, vLayer)).rgb;
  vec3 c = vEmit > 2.5 ? vColor * (vShade + 0.04) : vEmit > 0.5 ? vColor : t * vColor * vShade;
  outColor = vec4(c, vEmit > 0.5 ? 0.0 : 1.0);
}`;

const LIGHT_VS = `#version 300 es
layout(location = 0) in vec2 aPos;
layout(location = 1) in vec2 aLocal;
layout(location = 2) in vec3 aColor;
layout(location = 3) in float aKind;
uniform vec4 uRect;
uniform float uTime;
uniform float uTorch;
out vec2 vLocal;
out vec3 vColor;
void main() {
  float kind = floor(aKind / 8.0);
  float ph = aKind - kind * 8.0;
  float f = 1.0;
  if (kind == 1.0) f = uTorch * (0.84 + 0.09 * sin(uTime * 7.3 + ph * 5.1) + 0.07 * sin(uTime * 17.0 + ph * 11.0));
  else if (kind == 2.0) f = 0.88 + 0.12 * sin(uTime * 2.1 + ph * 3.0);
  vColor = aColor * f;
  vLocal = aLocal;
  gl_Position = vec4((aPos - uRect.xy) / uRect.zw * 2.0 - 1.0, 0.0, 1.0);
}`;

const LIGHT_FS = `#version 300 es
precision mediump float;
in vec2 vLocal;
in vec3 vColor;
out vec4 outColor;
void main() {
  float d = clamp(length(vLocal), 0.0, 1.0);
  float f = (1.0 - d);
  f = f * f * (0.55 + 0.45 / (1.0 + 6.0 * d * d));
  outColor = vec4(vColor * f * 0.5, 1.0);
}`;

const POST_VS = `#version 300 es
const vec2 P[3] = vec2[3](vec2(-1.0, -1.0), vec2(3.0, -1.0), vec2(-1.0, 3.0));
out vec2 vUv;
void main() {
  vec2 p = P[gl_VertexID];
  vUv = p * 0.5 + 0.5;
  gl_Position = vec4(p, 0.0, 1.0);
}`;

const POST_FS = `#version 300 es
precision highp float;
uniform sampler2D uColor;
uniform sampler2D uDepth;
uniform sampler2D uLight;
uniform mat4 uInv;
uniform vec4 uRect;
uniform float uTime;
uniform float uDanger;
uniform float uFlash;
uniform float uAmbient;
uniform float uFade;
uniform vec3 uMoon;
in vec2 vUv;
out vec4 outColor;

void main() {
  vec4 c = texture(uColor, vUv);
  float d = texture(uDepth, vUv).r;
  vec3 col = vec3(.046,.036,.102);
  if (d < 1.0) {
    vec4 p = uInv * vec4(vUv * 2.0 - 1.0, d * 2.0 - 1.0, 1.0);
    p /= p.w;
    vec2 luv = (p.xz - uRect.xy) / uRect.zw;
    vec3 L = texture(uLight, luv).rgb * 2.0;
    if (p.y > 1.2) {
      vec2 o = vec2(0.5) / uRect.zw;
      vec3 m = max(max(texture(uLight, luv + vec2(o.x, 0.0)).rgb, texture(uLight, luv - vec2(o.x, 0.0)).rgb), max(texture(uLight, luv + vec2(0.0, o.y)).rgb, texture(uLight, luv - vec2(0.0, o.y)).rgb));
      L = max(L, m * 1.5);
    }
    L *= 1.0 - 0.2 * clamp(p.y / 2.4, 0.0, 1.0);
    float emit = 1.0 - c.a;
    vec3 lit = c.rgb * (uAmbient * uMoon + L * 1.46);
    col = mix(lit + uMoon * .032, c.rgb * 1.14, emit);
  }
  col = col / (1.0 + col * 0.3) * 1.2;
  vec2 q = vUv - 0.5;
  float vig = clamp(1.0 - dot(q, q) * (.85 + uDanger * 1.4), 0.0, 1.0);
  col *= vig;
  float beat = pow(0.5 + 0.5 * sin(uTime * 7.5), 6.0);
  float edge = smoothstep(0.12, 0.5, length(q));
  col = mix(col, col * vec3(1.25, 0.55, 0.5) + vec3(0.22, 0.0, 0.01) * edge * (0.5 + 0.5 * beat), uDanger * edge);
  col += uFlash * vec3(0.7, 0.85, 1.0);
  outColor = vec4(col * uFade, 1.0);
}`;

function compile(gl, vs, fs) {
  const shader = (type, src) => {
    const s = gl.createShader(type);
    gl.shaderSource(s, src);
    gl.compileShader(s);
    return s;
  };
  const p = gl.createProgram();
  const shaders = [shader(gl.VERTEX_SHADER, vs), shader(gl.FRAGMENT_SHADER, fs)];
  for (const s of shaders) gl.attachShader(p, s);
  gl.linkProgram(p);
  return { p, shaders, u: {} };
}

function reflect(gl, { p, shaders, u }) {
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) {
    throw new Error([gl.getProgramInfoLog(p), ...shaders.map((s) => gl.getShaderInfoLog(s))].join(" "));
  }
  for (const s of shaders) gl.deleteShader(s);
  const n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
  for (let i = 0; i < n; i++) {
    const info = gl.getActiveUniform(p, i);
    u[info.name] = gl.getUniformLocation(p, info.name);
  }
}

async function generateSurfaces() {
  let worker;
  let timer;
  try {
    worker = new Worker(new URL("textures.js", import.meta.url));
    return await new Promise((resolve, reject) => {
      timer = setTimeout(reject, 3000);
      worker.onerror = reject;
      worker.onmessage = ({ data }) => {
        if (data instanceof Uint8Array && data.length === TEX * TEX * LAYERS * 4) resolve(data);
        else reject();
      };
    });
  } finally {
    clearTimeout(timer);
    worker?.terminate();
  }
}

async function surfacePixels() {
  try {
    return await generateSurfaces();
  } catch {
    const res = await fetch(new URL("textures.webp", import.meta.url));
    if (!res.ok) throw new Error(`textures ${res.status}`);
    return createImageBitmap(await res.blob(), { premultiplyAlpha: "none", colorSpaceConversion: "none" });
  }
}

function sceneVao(gl, data, usage = gl.STATIC_DRAW) {
  const vao = gl.createVertexArray();
  gl.bindVertexArray(vao);
  const buf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buf);
  gl.bufferData(gl.ARRAY_BUFFER, data, usage);
  const B = STRIDE * 4;
  const attr = (i, n, off) => {
    gl.enableVertexAttribArray(i);
    gl.vertexAttribPointer(i, n, gl.FLOAT, false, B, off * 4);
  };
  attr(0, 3, 0);
  attr(1, 3, 3);
  attr(2, 2, 6);
  attr(3, 3, 8);
  attr(4, 3, 11);
  attr(5, 2, 14);
  gl.bindVertexArray(null);
  return { vao, buf, count: data.length / STRIDE };
}

function lightVao(gl, data, usage) {
  const vao = gl.createVertexArray();
  gl.bindVertexArray(vao);
  const buf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buf);
  gl.bufferData(gl.ARRAY_BUFFER, data, usage);
  const B = LIGHT_STRIDE * 4;
  const attr = (i, n, off) => {
    gl.enableVertexAttribArray(i);
    gl.vertexAttribPointer(i, n, gl.FLOAT, false, B, off * 4);
  };
  attr(0, 2, 0);
  attr(1, 2, 2);
  attr(2, 3, 4);
  attr(3, 1, 7);
  gl.bindVertexArray(null);
  return { vao, buf, count: 0 };
}

export function perspective(out, fov, aspect, near, far) {
  const f = 1 / Math.tan(fov / 2);
  const nf = 1 / (near - far);
  out.fill(0);
  out[0] = f / aspect;
  out[5] = f;
  out[10] = (far + near) * nf;
  out[11] = -1;
  out[14] = 2 * far * near * nf;
  return out;
}

export function lookAt(out, ex, ey, ez, tx, ty, tz) {
  let zx = ex - tx;
  let zy = ey - ty;
  let zz = ez - tz;
  const zl = Math.hypot(zx, zy, zz);
  zx /= zl;
  zy /= zl;
  zz /= zl;
  const xl = Math.hypot(zz, zx);
  const xx = zz / xl;
  const xz = -zx / xl;
  const yx = zy * xz;
  const yy = zz * xx - zx * xz;
  const yz = -zy * xx;
  out[0] = xx;
  out[1] = yx;
  out[2] = zx;
  out[3] = 0;
  out[4] = 0;
  out[5] = yy;
  out[6] = zy;
  out[7] = 0;
  out[8] = xz;
  out[9] = yz;
  out[10] = zz;
  out[11] = 0;
  out[12] = -(xx * ex + xz * ez);
  out[13] = -(yx * ex + yy * ey + yz * ez);
  out[14] = -(zx * ex + zy * ey + zz * ez);
  out[15] = 1;
  return out;
}

export function multiply(out, a, b) {
  for (let c = 0; c < 4; c++) {
    const b0 = b[c * 4];
    const b1 = b[c * 4 + 1];
    const b2 = b[c * 4 + 2];
    const b3 = b[c * 4 + 3];
    for (let r = 0; r < 4; r++) out[c * 4 + r] = a[r] * b0 + a[4 + r] * b1 + a[8 + r] * b2 + a[12 + r] * b3;
  }
  return out;
}

export function invert(out, m) {
  const a00 = m[0], a01 = m[1], a02 = m[2], a03 = m[3];
  const a10 = m[4], a11 = m[5], a12 = m[6], a13 = m[7];
  const a20 = m[8], a21 = m[9], a22 = m[10], a23 = m[11];
  const a30 = m[12], a31 = m[13], a32 = m[14], a33 = m[15];
  const b00 = a00 * a11 - a01 * a10;
  const b01 = a00 * a12 - a02 * a10;
  const b02 = a00 * a13 - a03 * a10;
  const b03 = a01 * a12 - a02 * a11;
  const b04 = a01 * a13 - a03 * a11;
  const b05 = a02 * a13 - a03 * a12;
  const b06 = a20 * a31 - a21 * a30;
  const b07 = a20 * a32 - a22 * a30;
  const b08 = a20 * a33 - a23 * a30;
  const b09 = a21 * a32 - a22 * a31;
  const b10 = a21 * a33 - a23 * a31;
  const b11 = a22 * a33 - a23 * a32;
  const det = b00 * b11 - b01 * b10 + b02 * b09 + b03 * b08 - b04 * b07 + b05 * b06;
  const id = det ? 1 / det : 0;
  out[0] = (a11 * b11 - a12 * b10 + a13 * b09) * id;
  out[1] = (a02 * b10 - a01 * b11 - a03 * b09) * id;
  out[2] = (a31 * b05 - a32 * b04 + a33 * b03) * id;
  out[3] = (a22 * b04 - a21 * b05 - a23 * b03) * id;
  out[4] = (a12 * b08 - a10 * b11 - a13 * b07) * id;
  out[5] = (a00 * b11 - a02 * b08 + a03 * b07) * id;
  out[6] = (a32 * b02 - a30 * b05 - a33 * b01) * id;
  out[7] = (a20 * b05 - a22 * b02 + a23 * b01) * id;
  out[8] = (a10 * b10 - a11 * b08 + a13 * b06) * id;
  out[9] = (a01 * b08 - a00 * b10 - a03 * b06) * id;
  out[10] = (a30 * b04 - a31 * b02 + a33 * b00) * id;
  out[11] = (a21 * b02 - a20 * b04 - a23 * b00) * id;
  out[12] = (a11 * b07 - a10 * b09 - a12 * b06) * id;
  out[13] = (a00 * b09 - a01 * b07 + a02 * b06) * id;
  out[14] = (a31 * b01 - a30 * b03 - a32 * b00) * id;
  out[15] = (a20 * b03 - a21 * b01 + a22 * b00) * id;
  return out;
}

function model(out, x, y, z, yaw) {
  const c = Math.cos(yaw);
  const s = Math.sin(yaw);
  out.fill(0);
  out[0] = c;
  out[2] = -s;
  out[5] = 1;
  out[8] = s;
  out[10] = c;
  out[12] = x;
  out[13] = y;
  out[14] = z;
  out[15] = 1;
  return out;
}

const FX_MAX = 60000;
const LIGHT_ONE = 520 * 3 * LIGHT_STRIDE;
const LIGHT_CACHE = 12;
const DYN_MAX = 36 * 520 * 3 * LIGHT_STRIDE;

export const LIGHTS = {
  torch: { r: 7.5, color: [1.0, 0.54, 0.24], k: 1.05 },
  beacon: { r: 9.5, color: [0.3, 0.82, 1.0], k: 1.0 },
  cage: { r: 5.8, color: [0.4, 0.85, 0.45], k: 0.42 },
  moon: { r: 12, color: [0.45, 0.62, 1.0], k: 0.85 },
  mine: { r: 5.4, color: [1.0, 0.86, 0.72], k: 0.9 },
  other: { r: 3.7, color: [1.0, 0.78, 0.5], k: 0.45 },
  warden: { r: 3.4, color: [0.9, 0.08, 0.04], k: 0.6 },
  eyes: { r: 1.7, color: [1.0, 0.24, 0.08], k: 0.8 },
  ward: { r: 8, color: [0.6, 0.85, 1.0], k: 1.4 },
};

export class Renderer {
  constructor(gl) {
    this.gl = gl;
    this.scene = compile(gl, SCENE_VS, SCENE_FS);
    this.light = compile(gl, LIGHT_VS, LIGHT_FS);
    this.post = compile(gl, POST_VS, POST_FS);
    this.programs = [this.scene, this.light, this.post];
    this.parallel = gl.getExtension("KHR_parallel_shader_compile");
    this.linkUntil = performance.now() + 1500;
    this.emptyVao = gl.createVertexArray();
    this.tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, this.tex);
    gl.texImage3D(gl.TEXTURE_2D_ARRAY, 0, gl.RGBA8, 1, 1, LAYERS, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([
      122, 115, 108, 255, 102, 95, 88, 255, 108, 73, 43, 255, 97, 94, 97, 255,
      65, 63, 62, 255, 171, 171, 171, 255, 165, 160, 153, 255, 104, 110, 112, 255,
    ]));
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, null);
    this.flame = buildFlameBall();
    this.fxData = new Float32Array(FX_MAX * STRIDE);
    this.fx = sceneVao(gl, this.fxData, gl.DYNAMIC_DRAW);
    this.dynData = new Float32Array(DYN_MAX);
    this.dyn = lightVao(gl, this.dynData, gl.DYNAMIC_DRAW);
    this.stat = lightVao(gl, new Float32Array(LIGHT_STRIDE * 3), gl.STATIC_DRAW);
    this.view = new Float32Array(16);
    this.proj = new Float32Array(16);
    this.vp = new Float32Array(16);
    this.inv = new Float32Array(16);
    this.ident = model(new Float32Array(16), 0, 0, 0, 0);
    this.m = new Float32Array(16);
    this.level = null;
    this.size = [0, 0];
    this.target = null;
    this.lightTarget = null;
    this.rect = new Float32Array(4);
    this.fxCount = 0;
    this.dynAt = 0;
    this.slot = 0;
    this.cache = [];
    for (let i = 0; i < LIGHT_CACHE; i++) this.cache.push({ x: NaN, z: 0, kind: "", scale: 0, level: null, len: 0, data: new Float32Array(LIGHT_ONE) });
  }

  async ready() {
    const gl = this.gl;
    while (this.parallel && performance.now() < this.linkUntil && this.programs.some(({ p }) => !gl.getProgramParameter(p, this.parallel.COMPLETION_STATUS_KHR))) {
      await new Promise(requestAnimationFrame);
    }
    for (const program of this.programs) reflect(gl, program);
    this.programs = null;
  }

  async textures() {
    const image = await surfacePixels();
    const gl = this.gl;
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, this.tex);
    gl.texImage3D(gl.TEXTURE_2D_ARRAY, 0, gl.RGBA8, TEX, TEX, LAYERS, 0, gl.RGBA, gl.UNSIGNED_BYTE, image);
    image.close?.();
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_S, gl.REPEAT);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_T, gl.REPEAT);
    gl.generateMipmap(gl.TEXTURE_2D_ARRAY);
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, null);
  }

  setLevel(level) {
    const gl = this.gl;
    this.level = level;
    if (this.static) {
      gl.deleteBuffer(this.static.buf);
      gl.deleteVertexArray(this.static.vao);
      for (const d of this.doors) {
        gl.deleteBuffer(d.mesh.buf);
        gl.deleteVertexArray(d.mesh.vao);
      }
    }
    this.static = sceneVao(gl, buildLevel(level));
    this.doors = level.doors.map((d) => ({ n: d.n, x: d.x, z: d.z, lift: 0, mesh: sceneVao(gl, buildDoor(d)) }));
    this.shadows = new Shadows(level);
    const b = level.bounds;
    this.rect[0] = b.x0;
    this.rect[1] = b.z0;
    this.rect[2] = b.x1 - b.x0;
    this.rect[3] = b.z1 - b.z0;
    const lw = Math.ceil(this.rect[2] * 4);
    const lh = Math.ceil(this.rect[3] * 4);
    if (this.lightTarget) {
      gl.deleteTexture(this.lightTarget.tex);
      gl.deleteFramebuffer(this.lightTarget.fb);
    }
    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, lw, lh, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    const fb = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    this.lightTarget = { tex, fb, w: lw, h: lh };
    this.lit = null;
  }

  setLit(lit, caged) {
    const key = `${lit.join("")}${caged ? 1 : 0}`;
    if (key === this.lit) return;
    this.lit = key;
    const level = this.level;
    const out = new Float32Array(LIGHT_STRIDE * 3 * 520 * (level.torches.length + level.beacons.length + 3));
    let at = 0;
    const L = LIGHTS;
    level.torches.forEach((t, i) => {
      at = this.shadows.cast(t.x + t.nx * 0.6, t.z + t.nz * 0.6, L.torch.r, out, at, L.torch.color[0] * L.torch.k, L.torch.color[1] * L.torch.k, L.torch.color[2] * L.torch.k, 1, (i * 1.37) % 7.9);
    });
    level.beacons.forEach((b, i) => {
      if (!lit[i]) {
        at = this.shadows.cast(b.x, b.z, 4.5, out, at, .19, .42, .8, 2, i);
        return;
      }
      at = this.shadows.cast(b.x, b.z, L.beacon.r, out, at, L.beacon.color[0], L.beacon.color[1], L.beacon.color[2], 2, (i * 2.1) % 7.9);
    });
    const c = level.cage;
    const ck = caged ? L.cage.k * 1.6 : L.cage.k;
    at = this.shadows.cast(c.x, c.z, L.cage.r, out, at, L.cage.color[0] * ck, L.cage.color[1] * ck, L.cage.color[2] * ck, 3, 0);
    const ct = level.court;
    at = this.shadows.cast((ct.x0 + ct.x1) / 2, (ct.z0 + ct.z1) / 2 + 1, L.moon.r, out, at, L.moon.color[0] * L.moon.k, L.moon.color[1] * L.moon.k, L.moon.color[2] * L.moon.k, 3, 0);
    const gl = this.gl;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.stat.buf);
    gl.bufferData(gl.ARRAY_BUFFER, out.subarray(0, at), gl.STATIC_DRAW);
    gl.bindBuffer(gl.ARRAY_BUFFER, null);
    this.stat.count = at / LIGHT_STRIDE;
  }

  beginLights() {
    this.dynAt = 0;
    this.slot = 0;
  }

  addLight(x, z, kind, scale = 1) {
    if (!this.shadows) return;
    if (this.dynAt + LIGHT_ONE > this.dynData.length) return;
    const L = LIGHTS[kind];
    const k = L.k * scale;
    if (k <= 0.001) return;
    const slot = this.slot++;
    const c = slot < this.cache.length ? this.cache[slot] : null;
    if (c && c.x === x && c.z === z && c.kind === kind && c.scale === scale && c.level === this.shadows) {
      const out = this.dynData;
      const src = c.data;
      const n = c.len;
      if (this.dynAt + n > out.length) return;
      for (let i = 0, o = this.dynAt; i < n; i++, o++) out[o] = src[i];
      this.dynAt += n;
      return;
    }
    const from = this.dynAt;
    this.dynAt = this.shadows.cast(x, z, L.r * Math.min(1.2, 0.6 + 0.4 * scale), this.dynData, this.dynAt, L.color[0] * k, L.color[1] * k, L.color[2] * k, 0, 0);
    if (!c) return;
    c.x = x;
    c.z = z;
    c.kind = kind;
    c.scale = scale;
    c.level = this.shadows;
    c.len = this.dynAt - from;
    const out = c.data;
    const src = this.dynData;
    for (let i = from, o = 0; i < this.dynAt; i++, o++) out[o] = src[i];
  }

  beginFx() {
    this.fxCount = 0;
  }

  fxMesh(src, x, y, z, sx, sy, sz, r, g, b, emit = 1, spin = 0) {
    const out = this.fxData;
    const n = src.length / STRIDE;
    if ((this.fxCount + n) > FX_MAX) return;
    const c = Math.cos(spin);
    const s = Math.sin(spin);
    let o = this.fxCount * STRIDE;
    for (let i = 0; i < n; i++) {
      const k = i * STRIDE;
      const px = src[k] * sx;
      const pz = src[k + 2] * sz;
      out[o] = x + px * c - pz * s;
      out[o + 1] = y + src[k + 1] * sy;
      out[o + 2] = z + px * s + pz * c;
      out[o + 3] = src[k + 3];
      out[o + 4] = src[k + 4];
      out[o + 5] = src[k + 5];
      out[o + 6] = src[k + 6];
      out[o + 7] = src[k + 7];
      out[o + 8] = src[k + 8] * r;
      out[o + 9] = src[k + 9] * g;
      out[o + 10] = src[k + 10] * b;
      out[o + 11] = src[k + 11];
      out[o + 12] = emit;
      out[o + 13] = 0;
      out[o + 14] = 0;
      out[o + 15] = 0;
      o += STRIDE;
    }
    this.fxCount += n;
  }

  fxQuad(x0, z0, x1, z1, x2, z2, x3, z3, y, r, g, b, emit = 1) {
    if (this.fxCount + 6 > FX_MAX) return;
    const out = this.fxData;
    let o = this.fxCount * STRIDE;
    const put = (x, z) => {
      out[o] = x;
      out[o + 1] = y;
      out[o + 2] = z;
      out[o + 3] = 0;
      out[o + 4] = 1;
      out[o + 5] = 0;
      out[o + 6] = 0;
      out[o + 7] = 0;
      out[o + 8] = r;
      out[o + 9] = g;
      out[o + 10] = b;
      out[o + 11] = 5;
      out[o + 12] = emit;
      out[o + 13] = 0;
      out[o + 14] = 0;
      out[o + 15] = 0;
      o += STRIDE;
    };
    put(x0, z0);
    put(x1, z1);
    put(x2, z2);
    put(x0, z0);
    put(x2, z2);
    put(x3, z3);
    this.fxCount += 6;
  }

  ensureTarget(w, h) {
    const gl = this.gl;
    if (this.target && this.size[0] === w && this.size[1] === h) return;
    if (this.target) {
      gl.deleteTexture(this.target.color);
      gl.deleteTexture(this.target.depth);
      gl.deleteFramebuffer(this.target.fb);
    }
    const color = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, color);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    const depth = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, depth);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.DEPTH_COMPONENT24, w, h, 0, gl.DEPTH_COMPONENT, gl.UNSIGNED_INT, null);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    const fb = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, color, 0);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, depth, 0);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.bindTexture(gl.TEXTURE_2D, null);
    this.target = { color, depth, fb };
    this.size[0] = w;
    this.size[1] = h;
  }

  camera(ex, ey, ez, tx, ty, tz, fov, aspect) {
    lookAt(this.view, ex, ey, ez, tx, ty, tz);
    perspective(this.proj, fov, aspect, 0.5, 120);
    multiply(this.vp, this.proj, this.view);
    invert(this.inv, this.vp);
  }

  project(x, y, z, out) {
    const m = this.vp;
    const cx = m[0] * x + m[4] * y + m[8] * z + m[12];
    const cy = m[1] * x + m[5] * y + m[9] * z + m[13];
    const cw = m[3] * x + m[7] * y + m[11] * z + m[15];
    out[0] = (cx / cw) * 0.5 + 0.5;
    out[1] = 0.5 - (cy / cw) * 0.5;
    out[2] = cw;
    return out;
  }

  draw(f) {
    const gl = this.gl;
    const [w, h] = this.size;
    const lt = this.lightTarget;
    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.CULL_FACE);
    gl.bindFramebuffer(gl.FRAMEBUFFER, lt.fb);
    gl.viewport(0, 0, lt.w, lt.h);
    gl.clearColor(0, 0, 0, 1);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE);
    gl.useProgram(this.light.p);
    gl.uniform4fv(this.light.u.uRect, this.rect);
    gl.uniform1f(this.light.u.uTime, f.time);
    gl.uniform1f(this.light.u.uTorch, f.torch);
    if (this.stat.count) {
      gl.bindVertexArray(this.stat.vao);
      gl.drawArrays(gl.TRIANGLES, 0, this.stat.count);
    }
    if (this.dynAt) {
      gl.bindVertexArray(this.dyn.vao);
      gl.bindBuffer(gl.ARRAY_BUFFER, this.dyn.buf);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.dynData, 0, this.dynAt);
      gl.drawArrays(gl.TRIANGLES, 0, this.dynAt / LIGHT_STRIDE);
    }
    gl.disable(gl.BLEND);

    gl.bindFramebuffer(gl.FRAMEBUFFER, this.target.fb);
    gl.viewport(0, 0, w, h);
    gl.clearColor(0, 0, 0, 1);
    gl.clearDepth(1);
    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LEQUAL);
    gl.depthMask(true);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    const s = this.scene;
    gl.useProgram(s.p);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, this.tex);
    gl.uniform1i(s.u.uTex, 0);
    gl.uniformMatrix4fv(s.u.uVP, false, this.vp);
    gl.uniform1f(s.u.uTime, f.time);
    gl.uniform3f(s.u.uCut, f.cutX, f.cutZ, f.cut ? 1 : 0);
    gl.uniformMatrix4fv(s.u.uModel, false, this.ident);
    gl.bindVertexArray(this.static.vao);
    gl.drawArrays(gl.TRIANGLES, 0, this.static.count);
    for (const d of this.doors) {
      gl.uniform1f(s.u.uOpen, d.lift > 0.05 ? 1 : 0);
      gl.uniformMatrix4fv(s.u.uModel, false, model(this.m, d.x, d.lift, d.z, 0));
      gl.bindVertexArray(d.mesh.vao);
      gl.drawArrays(gl.TRIANGLES, 0, d.mesh.count);
    }
    gl.uniform1f(s.u.uOpen, 0);
    gl.uniform3f(s.u.uCut, 0, 0, 0);
    if (this.fxCount) {
      gl.uniformMatrix4fv(s.u.uModel, false, this.ident);
      gl.bindVertexArray(this.fx.vao);
      gl.bindBuffer(gl.ARRAY_BUFFER, this.fx.buf);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.fxData, 0, this.fxCount * STRIDE);
      gl.drawArrays(gl.TRIANGLES, 0, this.fxCount);
    }
    gl.bindVertexArray(null);
    gl.bindBuffer(gl.ARRAY_BUFFER, null);
    if (f.avatars) f.avatars.draw(this.view, this.proj);

    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, w, h);
    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.BLEND);
    const p = this.post;
    gl.useProgram(p.p);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.target.color);
    gl.uniform1i(p.u.uColor, 0);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, this.target.depth);
    gl.uniform1i(p.u.uDepth, 1);
    gl.activeTexture(gl.TEXTURE2);
    gl.bindTexture(gl.TEXTURE_2D, lt.tex);
    gl.uniform1i(p.u.uLight, 2);
    gl.uniformMatrix4fv(p.u.uInv, false, this.inv);
    gl.uniform4fv(p.u.uRect, this.rect);
    gl.uniform1f(p.u.uTime, f.time);
    gl.uniform1f(p.u.uDanger, f.danger);
    gl.uniform1f(p.u.uFlash, f.flash);
    gl.uniform1f(p.u.uAmbient, f.ambient);
    gl.uniform1f(p.u.uFade, f.fade);
    gl.uniform3fv(p.u.uMoon, f.moon);
    gl.bindVertexArray(this.emptyVao);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.bindVertexArray(null);
    for (let i = 2; i >= 0; i--) {
      gl.activeTexture(gl.TEXTURE0 + i);
      gl.bindTexture(gl.TEXTURE_2D, null);
    }
  }
}
