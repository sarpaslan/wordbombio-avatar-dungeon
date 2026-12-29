const FILES = [
  "amb_dungeon",
  "torch_loop",
  "beacon_word",
  "beacon_lit",
  "gate_open",
  "cage_slam",
  "cage_open",
  "ward_flash",
  "word_wrong",
  "lights_out",
  "escape",
  "drip_a",
  "drip_b",
  "drip_c",
  "step_a",
  "step_b",
  "warden_step_a",
  "warden_step_b",
  "rescue",
];

const MIX = {
  amb_dungeon: 0.16,
  torch_loop: 0.15,
  music_hunt: 0.15,
  beacon_word: 0.17,
  beacon_lit: 0.2,
  gate_open: 0.28,
  cage_slam: 0.24,
  cage_open: 0.19,
  ward_flash: 0.21,
  word_wrong: 0.5,
  lights_out: 0.21,
  escape: 0.21,
  drip_a: 0.11,
  drip_b: 0.07,
  drip_c: 0.22,
  step_a: 0.06,
  step_b: 0.06,
  warden_step_a: 0.22,
  warden_step_b: 0.26,
  rescue: 0.21,
};

const TUNE = "music_hunt";
const LOOPS = ["amb_dungeon", "torch_loop", TUNE];
const PERIOD = { amb_dungeon: 30, torch_loop: 10, music_hunt: 40 };
const DRONE = "dungeon_drone";
const PAD = 0.25;
const FULL = 3;
const SILENT = 20;

export class Sound {
  constructor(wb) {
    this.wb = wb;
    this.ctx = null;
    this.master = null;
    this.songs = null;
    this.own = null;
    this.due = false;
    this.asked = new Set();
    this.buffers = new Map();
    this.loops = new Map();
    this.awake = false;
    this.listener = { x: 0, z: 0 };
    this.wbLoops = new Set();
    this.levels = new Map();
    this.want = "";
    this.mode = "";
    wb.on("start", () => this.music(this.want));
    wb.on("stop", () => this.music(this.want));
    const A = window.AudioContext || window.webkitAudioContext;
    if (!A) return;
    this.ctx = new A();
    this.master = this.bus(this.volume());
    this.songs = this.bus(this.tune());
    this.ctx.addEventListener("statechange", () => {
      if (this.ctx.state === "running") for (const name of this.wbLoops) this.wb.playLoop(name);
    });
    const wake = () => {
      if (this.ctx.state !== "running") this.ctx.resume().catch(() => {});
      if (!this.awake) {
        this.awake = true;
        this.preload();
        for (const name of LOOPS) this.startLoop(name);
      }
    };
    for (const type of ["pointerdown", "keydown", "touchend", "mousedown"]) addEventListener(type, wake, { capture: true, passive: true });
    wb.on("volume", () => {
      if (this.due && wb.masterVolume > 0) this.sing(true);
      else this.level();
    });
    document.addEventListener("visibilitychange", () => {
      if (!this.ctx) return;
      if (document.hidden) this.ctx.suspend().catch(() => {});
      else if (this.awake) this.ctx.resume().catch(() => {});
    });
  }

  bus(level) {
    const gain = this.ctx.createGain();
    gain.gain.value = level;
    gain.connect(this.ctx.destination);
    return gain;
  }

  preload() {
    if (this.volume()) for (const name of FILES) this.load(name);
    if (this.tune()) this.load(TUNE);
  }

  load(name) {
    if (this.asked.has(name)) return;
    this.asked.add(name);
    fetch(`sounds/${name}.mp3`, { priority: "low" })
      .then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error(String(r.status)))))
      .then((b) => this.ctx.decodeAudioData(b))
      .then((buf) => {
        this.buffers.set(name, buf);
        if (LOOPS.includes(name)) this.startLoop(name);
      })
      .catch(() => {});
  }

  level() {
    if (!this.ctx) return;
    if (this.awake) this.preload();
    this.master.gain.setTargetAtTime(this.volume(), this.ctx.currentTime, 0.05);
    this.songs.gain.setTargetAtTime(this.tune(), this.ctx.currentTime, 0.05);
  }

  volume() {
    const v = this.wb.volume;
    return typeof v === "number" && v >= 0 ? v : 1;
  }

  tune() {
    return this.own === null ? this.wb.musicVolume : this.wb.masterVolume * this.own;
  }

  get singing() {
    return this.due || (this.own ?? this.wb.musicVolume) > 0;
  }

  sing(on) {
    const { musicVolume, masterVolume } = this.wb;
    this.due = on && masterVolume === 0;
    if (this.due) this.own = null;
    else this.own = on ? musicVolume / masterVolume || 1 : 0;
    this.level();
    this.drone();
  }

  drone() {
    this.wbLoop(DRONE, this.mode !== "" && this.own !== 0);
  }

  startLoop(name) {
    if (!this.ctx || this.loops.has(name)) return;
    const buf = this.buffers.get(name);
    if (!buf) return;
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    src.loop = true;
    const period = Math.min(PERIOD[name], buf.duration - PAD);
    src.loopStart = PAD;
    src.loopEnd = PAD + period;
    const gain = this.ctx.createGain();
    gain.gain.value = 0;
    src.connect(gain).connect(name === TUNE ? this.songs : this.master);
    src.start(0, PAD + Math.random() * period);
    this.loops.set(name, { src, gain, level: 0 });
    this.loop(name, this.levels.get(name) ?? 0);
  }

  loop(name, level) {
    this.levels.set(name, level);
    const l = this.loops.get(name);
    if (!l) return;
    const v = Math.max(0, Math.min(1, level)) * (MIX[name] ?? 0.5);
    if (Math.abs(v - l.level) < 0.004) return;
    l.level = v;
    l.gain.gain.setTargetAtTime(v, this.ctx.currentTime, 0.35);
  }

  music(mode) {
    this.want = mode;
    const next = this.wb.started === false ? "" : mode;
    if (next === this.mode) return;
    this.mode = next;
    this.drone();
    this.loop(TUNE, next === "hunt" ? 1 : 0);
  }

  hear(x, z) {
    this.listener.x = x;
    this.listener.z = z;
  }

  play(name, opts = {}) {
    if (!this.ctx || !this.awake) return;
    const buf = this.buffers.get(name);
    if (!buf) return;
    let vol = (MIX[name] ?? 0.5) * (opts.volume ?? 1);
    let pan = 0;
    if (opts.x !== undefined) {
      const dx = opts.x - this.listener.x;
      const dz = opts.z - this.listener.z;
      const d = Math.hypot(dx, dz);
      const far = opts.far ?? SILENT;
      vol *= d <= FULL ? 1 : Math.max(0, 1 - (d - FULL) / (far - FULL)) ** 1.6;
      pan = Math.max(-0.8, Math.min(0.8, dx / 8));
    }
    if (vol < 0.005) return;
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    src.playbackRate.value = opts.rate ?? 1 + (Math.random() - 0.5) * (opts.spread ?? 0.06);
    const gain = this.ctx.createGain();
    gain.gain.value = vol;
    let node = src.connect(gain);
    if (pan && this.ctx.createStereoPanner) {
      const p = this.ctx.createStereoPanner();
      p.pan.value = pan;
      node = node.connect(p);
    }
    node.connect(this.master);
    src.start();
  }

  has(name) {
    return this.buffers.has(name);
  }

  wbSound(name, opts) {
    if (opts) this.wb.playSound(name, opts);
    else this.wb.playSound(name);
  }

  wbLoop(name, on) {
    if (on === this.wbLoops.has(name)) return;
    if (on) {
      this.wbLoops.add(name);
      this.wb.playLoop(name);
    } else {
      this.wbLoops.delete(name);
      this.wb.stopLoop(name);
    }
  }
}
