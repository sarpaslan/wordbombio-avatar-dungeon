import def, { ASLEEP, CAGED, CHASE, DASH_COOLDOWN, ESCAPED, FEAST, FREE, STUNNED } from "./world.js";
import { BEACON_REACH, CAGE_REACH, CAGE_DOOR, GATE, levelOf } from "./level.js";
import { buildFlameBall } from "./mesh.js";
import { Renderer } from "./render.js";
import { Journal } from "./journal.js";
import { Charms } from "./charms.js";
import { FLOORS } from "./progression.js";
import { Sound } from "./audio.js";
import { createPace } from "./_sdk/pace.js";

const wb = window.wb;
const $ = (id) => document.getElementById(id);
const canvas = $("view");
const stickEl = $("stick");
const knob = $("knob");
const entry = $("entry");
const input = $("word");
const speak = $("speak");
const dashEl = $("dash");
const dashArc = $("dash-arc");
const touch = matchMedia("(pointer: coarse)").matches;
if (touch) document.body.classList.add("touch");

const PITCH = (56 * Math.PI) / 180;
const FOV = (40 * Math.PI) / 180;
const MAX_FOV = (64 * Math.PI) / 180;
const DIST = 12.5;
const MIN_HALF_WIDTH = 5.2;
const MOON = [[.73,.86,1.45],[1.12,.67,1.52],[1.42,.71,.65]];
const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
const modest = navigator.hardwareConcurrency <= 4 || navigator.deviceMemory <= 4;
const DASH_MS = (DASH_COOLDOWN * 1000) / def.tick;
const LUNGE_MS = 900;
const BOO_MS = 1100;
const WARDEN_EYES = [1.6, 0.16, 0.06];
const TOP_M = 72;
const BOTTOM_M = 132;
const HELP = "Walk with WASD, arrows or drag. Dash with Space. Near a beacon, press Enter or tap Say a word and use its letters. Gold circles turn red and snare you. A ward word stuns nearby Wardens. Solve the cage letters from outside to rescue friends. Leave north once all beacons glow. Press U for upgrades.";

const flame = buildFlameBall();
const pt = new Float32Array(3);

const lensOut = { fov: FOV, dist: DIST };
function lens(aspect) {
  const fov = aspect < 1 ? Math.min(MAX_FOV, 2 * Math.atan(Math.tan(FOV / 2) / Math.sqrt(aspect))) : FOV;
  lensOut.fov = fov;
  lensOut.dist = Math.max(DIST, MIN_HALF_WIDTH / (Math.tan(fov / 2) * aspect));
  return lensOut;
}

const stickShown = { on: false, x: NaN, y: NaN, kx: NaN, ky: NaN };
function drawStick(stick) {
  if (!stick) {
    if (stickShown.on) {
      stickEl.hidden = true;
      stickShown.on = false;
    }
    return;
  }
  if (!stickShown.on) {
    stickEl.hidden = false;
    stickShown.on = true;
  }
  const x = Math.round(stick.originX);
  const y = Math.round(stick.originY);
  if (x !== stickShown.x || y !== stickShown.y) {
    stickShown.x = x;
    stickShown.y = y;
    stickEl.style.left = `${x}px`;
    stickEl.style.top = `${y}px`;
  }
  const kx = Math.round(stick.x * stick.radius);
  const ky = Math.round(stick.y * stick.radius);
  if (kx !== stickShown.kx || ky !== stickShown.ky) {
    stickShown.kx = kx;
    stickShown.ky = ky;
    knob.style.transform = `translate(${kx}px, ${ky}px)`;
  }
}

function buttons(watchNext, sound) {
  let watching = false;
  let singing = sound.singing;
  const help = { id: "help", label: "How to play", icon: "?", onClick: () => wb.alert({ title: "How to play", text: HELP }) };
  const watch = { id: "watch", label: "Watch the next player", icon: "\u{1F441}", key: "Tab", onClick: () => watchNext() };
  const put = () => {
    const music = { id: "music", label: "Music", icon: "\u266A", on: singing, onClick: (on) => { sound.sing(on); tuned(); } };
    wb.setButtons(watching ? [watch, help, music] : [help, music]);
  };
  const tuned = () => {
    if (singing === sound.singing) return;
    singing = sound.singing;
    put();
  };
  wb.on("volume", tuned);
  put();
  return (on) => {
    if (on === watching) return;
    watching = on;
    put();
  };
}

function dashButton(world) {
  const press = () => {
    window.focus();
    world.input.tap("dash");
  };
  dashEl.addEventListener("pointerdown", (e) => {
    e.preventDefault();
    e.stopPropagation();
    press();
  });
  dashEl.addEventListener("click", (e) => {
    if (e.detail === 0) press();
  });
  dashEl.addEventListener("contextmenu", (e) => e.preventDefault());
  addEventListener("pointerdown", (e) => {
    if (e.pointerType !== "mouse") document.body.classList.add("touch");
  }, { capture: true });
}

function coolDash(ms) {
  dashEl.classList.remove("cool", "ready");
  if (ms <= 0) return;
  dashArc.style.animationDuration = `${Math.round(ms)}ms`;
  void dashArc.getBoundingClientRect();
  dashEl.classList.add("cool");
}

dashArc.addEventListener("animationend", () => {
  dashEl.classList.remove("cool");
  dashEl.classList.add("ready");
});

const promptOf = (p, lang) => (p ? p[lang] || Object.values(p).find(Boolean) || "" : "");

function tilesOf(prompt, cls = "") {
  const box = document.createElement("div");
  box.className = "tiles";
  box.dir = "auto";
  for (const letter of wb.letters(prompt)) {
    const t = document.createElement("div");
    t.className = `tile ${cls}`;
    t.textContent = letter;
    box.append(t);
  }
  return box;
}

class Hud {
  constructor() {
    this.lintel = $("lintel");
    this.clock = $("clock");
    this.beacons = $("beacons");
    this.gate = $("gate");
    this.whispers = $("whispers");
    this.center = $("center");
    this.big = this.center.firstElementChild;
    this.labels = $("labels");
    this.ward = $("ward");
    this.wardTiles = $("ward-tiles");
    this.wardFill = $("ward-fill");
    this.wardFill.addEventListener("animationend", () => {
      this.ward.classList.remove("spent");
      this.ward.classList.add("ready");
    });
    this.said = $("said");
    this.centerTimer = 0;
    this.saidTimer = 0;
    this.saidState = "";
    this.keys = { beacons: "", clock: "", low: false, live: false, gate: false, ward: "", wardTiles: "", wardOn: false, wardAt: 0 };
    this.sockets = [];
    this.tags = [];
  }

  say(text, cls = "", ms = 2200) {
    this.big.textContent = text;
    this.center.className = `on ${cls}`;
    clearTimeout(this.centerTimer);
    this.centerTimer = setTimeout(() => {
      this.center.className = cls;
    }, ms);
  }

  whisper(text, cls = "") {
    const t = document.createElement("div");
    t.className = `whisper ${cls}`;
    t.textContent = text;
    t.addEventListener("animationend", () => t.remove());
    this.whispers.append(t);
    while (this.whispers.children.length > 2) this.whispers.firstChild.remove();
  }

  setLive(live) {
    if (this.keys.live === live) return;
    this.keys.live = live;
    this.lintel.hidden = !live;
  }

  setClock(text, low) {
    if (this.keys.clock !== text) {
      this.keys.clock = text;
      this.clock.textContent = text;
    }
    if (this.keys.low !== low) {
      this.keys.low = low;
      this.clock.classList.toggle("low", low);
    }
  }

  setBeacons(beacons, gate) {
    if (this.sockets.length !== beacons.length) {
      this.sockets = beacons.map(() => {
        const el = document.createElement("div");
        el.className = "socket";
        return { el, lit: false };
      });
      this.beacons.replaceChildren(...this.sockets.map((k) => k.el));
    }
    for (let i = 0; i < beacons.length; i++) {
      const k = this.sockets[i];
      const lit = !!beacons[i].lit;
      if (k.lit === lit) continue;
      k.lit = lit;
      k.el.className = lit ? "socket lit" : "socket";
    }
    if (this.keys.gate !== gate) {
      this.keys.gate = gate;
      this.gate.classList.toggle("open", gate);
    }
  }

  setWard(on, prompt, wardAt, now) {
    if (this.keys.wardOn !== on) {
      this.keys.wardOn = on;
      this.ward.hidden = !on;
    }
    if (!on) return;
    if (this.keys.wardAt !== wardAt) {
      this.keys.wardAt = wardAt;
      const ms = wardAt - now;
      this.ward.classList.remove("spent", "ready");
      if (ms > 0) {
        this.wardFill.style.animationDuration = `${Math.round(ms)}ms`;
        void this.wardFill.offsetWidth;
        this.ward.classList.add("spent");
      }
    }
    if (this.keys.wardTiles !== prompt) {
      this.keys.wardTiles = prompt;
      this.wardTiles.replaceChildren(...tilesOf(prompt).children);
    }
  }

  showSaid(word) {
    this.saidState = "wait";
    this.said.replaceChildren(tilesOf(wb.spell(word) || word, "said"));
    this.said.className = "on";
    clearTimeout(this.saidTimer);
    this.saidTimer = setTimeout(() => this.hideSaid(), 1800);
  }

  markSaid(good) {
    if (this.saidState !== "wait") return;
    this.saidState = good ? "good" : "bad";
    this.said.className = `on ${this.saidState}`;
    clearTimeout(this.saidTimer);
    this.saidTimer = setTimeout(() => this.hideSaid(), 650);
  }

  hideSaid() {
    this.saidState = "";
    this.said.classList.remove("on");
  }

  tag(i) {
    let t = this.tags[i];
    if (!t) {
      const el = document.createElement("div");
      el.className = "label small";
      el.style.display = "none";
      this.labels.append(el);
      t = { el, key: null, lang: "", x: -1, y: -1, shown: false, alpha: -1, near: false };
      this.tags[i] = t;
    }
    return t;
  }

  placeTag(i, x, y, alpha, src, lang, fill, near) {
    const t = this.tag(i);
    if (!t.shown) {
      t.el.style.display = "";
      t.shown = true;
    }
    const signature = promptOf(src.p, lang) + "/" + src.have;
    if (t.key !== signature || t.lang !== lang) {
      t.key = signature;
      t.lang = lang;
      t.el.replaceChildren(...fill(src, lang));
    }
    if (t.near !== near) {
      t.near = near;
      t.el.classList.toggle("near", near);
    }
    if (Math.abs(t.x - x) > 0.4 || Math.abs(t.y - y) > 0.4) {
      t.x = x;
      t.y = y;
      t.el.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) translate(-50%, -100%)`;
    }
    if (Math.abs(t.alpha - alpha) > 0.05) {
      t.alpha = alpha;
      t.el.style.opacity = alpha.toFixed(2);
    }
  }

  arrow(i, x, y, angle, cls) {
    let a = this.arrows?.[i];
    if (!this.arrows) this.arrows = [];
    if (!a) {
      const el = document.createElement("div");
      el.className = "arrow";
      this.labels.append(el);
      a = { el, cls: "", x: -1, y: -1, angle: 99, shown: true };
      this.arrows[i] = a;
    }
    if (!a.shown) {
      a.el.style.display = "";
      a.shown = true;
    }
    if (a.cls !== cls) {
      a.cls = cls;
      a.el.className = `arrow ${cls}`;
    }
    if (Math.abs(a.x - x) > 0.5 || Math.abs(a.y - y) > 0.5 || Math.abs(a.angle - angle) > 0.02) {
      a.x = x;
      a.y = y;
      a.angle = angle;
      a.el.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) rotate(${angle.toFixed(3)}rad)`;
    }
  }

  hideArrow(i) {
    const a = this.arrows?.[i];
    if (a && a.shown) {
      a.el.style.display = "none";
      a.shown = false;
    }
  }

  hideTag(i) {
    const t = this.tags[i];
    if (t && t.shown) {
      t.el.style.display = "none";
      t.shown = false;
    }
  }
}

async function main() {
  const gl = canvas.getContext("webgl2", { antialias: false, alpha: false, depth: true, stencil: false, powerPreference: "default" });
  const hud = new Hud();
  if (!gl) {
    hud.say("Avatar Dungeon needs WebGL2", "red", 1e9);
    return;
  }
  let renderer = new Renderer(gl);
  void renderer.textures().catch((e) => console.warn(e));
  const sound = new Sound(wb);
  const charms = new Charms(renderer);

  await wb.ready;
  const worldReady = wb.world(def);
  let avatars = null;
  let monsters = false;
  let lost = false;
  const dress = () => {
    if (wb.app?.id === "preview") return;
    void import("@wordbombio/avatar-toolkit").then(({ createAvatars }) => createAvatars(gl)).then((kit) => {
      kit.plates(true);
      const steps = ["step_a", "step_b"];
      kit.footsteps(wb.me?.sid ?? null, (s) => {
        if (sound.has(steps[s.foot])) sound.play(steps[s.foot], { volume: s.volume * 1.6, rate: s.rate });
        else sound.wbSound("study_step", { volume: s.volume, rate: s.rate });
      });
      avatars = kit;
      if (kit.costumes.includes("monster")) {
        return kit.preload("monster").then(() => { monsters = avatars === kit; });
      }
    }).catch((e) => console.warn(e));
  };
  dress();
  const world = await worldReady;
  const journal = new Journal(wb);
  world.input.bind(canvas, { keys: { talk: [], dash: ["Space"] } });
  let watch = "";
  let watching = false;
  const watchable = (e) => e.kind === "explorer" && !!e.owner && e.fields.mode === FREE && e.owner !== wb.me?.sid;
  const watchNext = () => {
    let first = "";
    let next = "";
    let past = watch === "";
    for (const e of world.entities) {
      if (!watchable(e)) continue;
      if (!first) first = e.owner;
      if (past && !next && e.owner !== watch) next = e.owner;
      if (e.owner === watch) past = true;
    }
    watch = next || first;
  };
  const showWatch = buttons(watchNext, sound);
  dashButton(world);
  world.on("cue", ({ entity, name, mine }) => {
    if (name !== "dash") return;
    if (mine) {
      const fleet = wb.state?.people?.[wb.me?.sid]?.fleet || 0;
      coolDash(200 + (DASH_MS - 200) / (1 + fleet * .35));
      sound.wbSound("valley_dash", { volume: 0.7 });
      return;
    }
    const me = world.mine;
    const d = me ? Math.hypot(entity.x - me.x, entity.z - me.z) : 99;
    if (d < 11) sound.wbSound("valley_dash", { volume: 0.35 * (1 - d / 11) });
  });
  world.on("undo", ({ name }) => {
    if (name === "dash") coolDash(0);
  });

  let typing = false;
  const meMode = () => world.mine?.fields.mode ?? FREE;
  const playing = () => wb.state?.phase === "dark" || wb.state?.phase === "escape";
  let over = false;
  const canSpeak = () => !over && !!world.mine && playing() && (meMode() === FREE ||
    (meMode() === CAGED && wb.state.cage.locks > 0 && wb.state.cage.openUntil <= wb.now()));
  const openEntry = () => {
    if (!canSpeak()) return;
    journal.close();
    input.placeholder = meMode() === CAGED ? "Unlock the cage" : "Type a word";
    input.lang = wb.language;
    entry.classList.add("on");
    input.focus();
    typing = true;
    world.input.set("talk", true);
  };
  const closeEntry = () => {
    entry.classList.remove("on");
    input.value = "";
    if (document.activeElement === input) {
      input.blur();
      window.focus();
    }
    typing = false;
    world.input.set("talk", false);
  };
  addEventListener("keydown", (e) => {
    if (typing || document.activeElement === input) return;
    if (e.key !== "Enter" || e.repeat || e.target instanceof HTMLButtonElement) return;
    e.preventDefault();
    openEntry();
  });
  input.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      e.preventDefault();
      closeEntry();
    }
  });
  input.addEventListener("blur", () => {
    if (typing) closeEntry();
  });
  entry.addEventListener("submit", (e) => {
    e.preventDefault();
    const w = input.value.trim();
    if (!w) {
      closeEntry();
      return;
    }
    closeEntry();
    hud.showSaid(w);
    try {
      wb.submit(w);
    } catch {
      flagWord(false);
    }
  });
  speak.addEventListener("click", openEntry);
  entry.addEventListener("pointerdown", e => {
    if (e.target !== input) e.preventDefault();
  });
  let wrongAt = 0;
  const flagWord = (good) => {
    hud.markSaid(good);
    if (good) return;
    const now = performance.now();
    if (now - wrongAt > 400) sound.play("word_wrong");
    wrongAt = now;
  };
  wb.on("verdict", (v) => {
    if (!v.valid) flagWord(false);
  });

  const name = (sid) => (sid === wb.me?.sid ? "You" : wb.player(sid)?.name ?? "Someone");
  const level = () => levelOf(world.data);
  const flashes = [];
  const reactions = new Map();
  let flash = 0;
  const react = (sid, clip, ms) => reactions.set(sid, { clip, until: performance.now() + ms });
  const entityOf = (sid) => {
    for (const e of world.entities) if (e.kind === "explorer" && e.owner === sid) return e;
    return null;
  };

  wb.on("event", (n, data) => {
    const d = data ?? {};
    const lv = level();
    const mine = d.sid && d.sid === wb.me?.sid;
    if (n === "begin") {
      over = false;
      pace.wake();
      closeEntry();
      coolDash(0);
      journal.close();
      hud.say(d.floor > 1 ? FLOORS[d.floor-1] : "Light the beacons", "blue", 1800);
    } else if (n === "unlock" && mine) {
      sound.play("beacon_word");
      flagWord(true);
    } else if (n === "upgrade" && mine) {
      sound.play("rescue", { volume: .6 });
      hud.whisper(({fleet:"Fleet",frost:"Frost",shell:"Shell"})[d.perk] + " upgraded");
    } else if (n === "block" || n === "snare") {
      sound.play(n === "block" ? "ward_flash" : "cage_slam", { x:d.x, z:d.z, far:14, volume:.65 });
      if (n === "block") flashes.push({ x:d.x, z:d.z, t:performance.now() });
    } else if (n === "faded") {
      const b = lv?.beacons[d.i];
      const e = world.mine;
      if (b && e && Math.hypot(e.x-b.x,e.z-b.z)<8) hud.whisper("Beacon lost one charge");
    } else if (n === "wake") {
      sound.wbSound("haunt_monster_roar");
      hud.say(d.n > 1 ? "Wardens awake" : "Warden awake", "red", 2000);
    } else if (n === "spotted") {
      if (mine) {
        sound.wbSound("haunt_monster_growl");
        hud.say("Run", "red", 1400);
      }
    } else if (n === "beacon") {
      const b = lv?.beacons[d.i];
      if (b) sound.play("beacon_word", { x: b.x, z: b.z, far: 24 });
      if (mine) flagWord(true);
    } else if (n === "lit") {
      const b = lv?.beacons[d.i];
      if (b) sound.play("beacon_lit", { x: b.x, z: b.z, far: 60 });
      if (mine) flagWord(true);
    } else if (n === "gate") {
      sound.play("gate_open");
      sound.wbSound("haunt_monster_roar");
      hud.say("Gate open", "blue", 2400);
    } else if (n === "caught") {
      const e = entityOf(d.sid);
      sound.play("cage_slam", e ? { x: lv?.cage.x ?? e.x, z: lv?.cage.z ?? e.z, far: 40 } : {});
      react(d.sid, "shock", 1400);
      if (mine) {
        sound.wbSound("haunt_monster_scream");
        hud.say("Caught", "red", 2400);
        closeEntry();
      } else {
        sound.wbSound("haunt_monster_laugh");
        hud.whisper(`${name(d.sid)} caught`);
      }
    } else if (n === "freed") {
      if (lv) sound.play("cage_open", { x: lv.cage.door.x, z: lv.cage.door.z, far: 40 });
      sound.play("rescue");
      if (mine) flagWord(true);
    } else if (n === "escaped") {
      sound.play("escape", { volume: mine ? 1 : 0.5 });
      react(d.sid, "cheer", 1800);
      if (mine) {
        hud.say("Escaped", "blue", 2400);
        closeEntry();
      }
    } else if (n === "ward") {
      flashes.push({ x: d.x, z: d.z, t: performance.now() });
      sound.play("ward_flash", { x: d.x, z: d.z, far: 30 });
      if (mine) {
        flash = 0.25;
        flagWord(true);
        if (d.hit) hud.say("Stunned", "blue", 1300);
      }
    } else if (n === "dark") {
      sound.play("lights_out");
      hud.say("Lights out", "red", 1800);
    } else if (n === "over") {
      over = true;
      journal.close();
      if (d.out) hud.say(`${d.out} of ${d.of} escaped`, "blue", 4000);
      else if (d.why === "time" || d.why === "caught") hud.say(d.why === "time" ? "Time's up" : "All caught", "red", 4000);
      closeEntry();
      if (!d.out) sound.wbSound("haunt_monster_laugh");
    } else if (n === "nope" && d.why) {
      flagWord(false);
      const reason = {used:"Already used",fit:"No matching letters here",invalid:"Unknown word",caged:"Wait for a rescue"}[d.why];
      if (reason) hud.whisper(reason);
    }
  });

  const shown = new Map();
  const modes = new Map();
  let cagedCount = 0;
  const here = new Set();
  const syncAvatars = (now) => {
    here.clear();
    cagedCount = 0;
    for (const e of world.entities) {
      if (e.kind !== "explorer" || !e.owner || here.has(e.owner)) continue;
      const id = e.owner;
      here.add(id);
      const mode = e.fields.mode ?? FREE;
      if (mode === CAGED) cagedCount++;
      const was = modes.get(id);
      if (was === CAGED && mode === FREE) react(id, "cheer", 1400);
      modes.set(id, mode);
      if (!avatars) continue;
      const player = wb.player(id);
      const look = player?.look ?? "";
      const nm = player?.name ?? "";
      let rec = shown.get(id);
      if (!rec || rec.look !== look || rec.name !== nm) {
        if (rec) avatars.remove(id);
        avatars.add(id, look, nm);
        if (rec) {
          rec.look = look;
          rec.name = nm;
        } else shown.set(id, (rec = { look, name: nm }));
      }
      const r = reactions.get(id);
      let clip;
      if (r && r.until > now) clip = r.clip;
      else if (e.fields.talk) clip = "read";
      avatars.set(id, { x: e.x, y: e.y, z: e.z, yaw: e.yaw, speed: e.speed, clip });
    }
    for (const id of shown.keys()) {
      if (here.has(id)) continue;
      if (avatars) avatars.remove(id);
      shown.delete(id);
      modes.delete(id);
    }
  };

  const fillBeacon = (st, lang) => {
    const pips = document.createElement("div");
    pips.className = "pips";
    for (let j = 0; j < st.need; j++) {
      const p = document.createElement("div");
      p.className = `pip${j < st.have ? " on" : ""}`;
      pips.append(p);
    }
    if (st.volatile) pips.classList.add("timed");
    return [tilesOf(promptOf(st.p, lang), "ghost"), pips];
  };
  const fillCage = (cage, lang) => [tilesOf(promptOf(cage.p, lang), "blood")];

  const cam = { x: 0, z: 0, placed: false };
  let last = 0;
  let levelRef = null;
  let fade = 0;
  let torch = 1;
  let danger = 0;
  let hudAt = 0;
  let dripAt = 0;
  let arrows = 0;
  let vw = 1;
  let vh = 1;
  const lits = [];
  const opens = [0, 0];
  const wardens = new Map();
  const wardensHere = new Set();
  const fr = { time: 0, torch: 1, cut: false, cutX: 0, cutZ: 0, avatars: null, danger: 0, flash: 0, ambient: 0.05, fade: 1 };
  const pace = createPace({
    tier: modest ? 0 : 1,
    pixels: [650000, 1850000],
    sharp: [1.15, touch ? 1.6 : 2],
    least: 0.7,
    idle: () => (!playing() ? 10000 : watching ? Infinity : 45000),
  });
  canvas.addEventListener("webglcontextlost", (e) => {
    e.preventDefault();
    lost = true;
  });
  canvas.addEventListener("webglcontextrestored", async () => {
    avatars?.dispose();
    avatars = null;
    monsters = false;
    shown.clear();
    for (const v of wardens.values()) v.dressed = false;
    renderer = new Renderer(gl);
    charms.renderer = renderer;
    void renderer.textures().catch((e) => console.warn(e));
    dress();
    await renderer.ready();
    levelRef = null;
    lost = false;
    pace.rest(2500);
  });
  const DRIPS = ["drip_a", "drip_b", "drip_c"];

  const edge = (x, z, cls) => {
    renderer.project(x, 0.5, z, pt);
    const sx = pt[0] * vw;
    const sy = pt[1] * vh;
    const m = 28;
    if (sx > m && sx < vw - m && sy > TOP_M && sy < vh - BOTTOM_M) return;
    const cx = vw / 2;
    const cy = vh / 2;
    const dx = sx - cx;
    const dy = sy - cy;
    const k = Math.min((vw / 2 - m) / Math.max(1e-3, Math.abs(dx)), (vh / 2 - (dy < 0 ? TOP_M : BOTTOM_M)) / Math.max(1e-3, Math.abs(dy)));
    hud.arrow(arrows++, cx + dx * k, cy + dy * k, Math.atan2(dy, dx), cls);
  };

  const onScreen = (p) => p[2] > 0 && p[0] * vw > 20 && p[0] * vw < vw - 20 && p[1] * vh > 112 && p[1] * vh < vh - 40;

  const pickFocus = (mine) => {
    if (mine && mine.fields.mode !== ESCAPED) return mine;
    let first = null;
    let found = null;
    for (const e of world.entities) {
      if (!watchable(e)) continue;
      first ??= e;
      if (e.owner === watch) found = e;
    }
    if (!found && first) {
      found = first;
      watch = first.owner;
    }
    return found ?? mine;
  };

  const wardenStep = (v, e) => {
    v.foot ^= 1;
    if (!v.foot) return;
    const n = v.step ? "warden_step_b" : "warden_step_a";
    v.step ^= 1;
    if (sound.has(n)) sound.play(n, { x: e.x, z: e.z, far: 18 });
    else sound.wbSound("haunt_monster_step");
  };

  const wardenClip = (v, e, asleep, now) => {
    const m = e.fields.mode;
    if (asleep) return "sad";
    if (m === STUNNED) return "dazed";
    if (m === FEAST) return now - v.since < LUNGE_MS ? "lunge" : "laugh";
    if (now - v.woke < BOO_MS && e.speed < 1) return "boo";
    return e.speed > 0.3 ? "lurch" : "idle";
  };

  const wardenLook = (e, phase, now) => {
    const id = `warden:${e.id}`;
    wardensHere.add(id);
    const m = e.fields.mode;
    const asleep = m === ASLEEP || phase === "wait";
    let v = wardens.get(id);
    if (!v) {
      v = { mode: m, asleep, since: now, woke: -1e9, steps: -1, walked: 0, foot: 0, step: 0, lx: e.x, lz: e.z };
      wardens.set(id, v);
    }
    if (monsters && !v.dressed) {
      avatars.add(id, "", "", { costume: "monster" });
      v.dressed = true;
    }
    if (m !== v.mode) {
      v.mode = m;
      v.since = now;
    }
    if (v.asleep && !asleep) v.woke = now;
    v.asleep = asleep;
    if (monsters) {
      avatars.set(id, { x: e.x, y: e.y, z: e.z, yaw: e.yaw, speed: e.speed, clip: wardenClip(v, e, asleep, now) });
      const steps = avatars.steps(id);
      if (v.steps >= 0 && steps !== v.steps && !asleep) wardenStep(v, e);
      v.steps = steps;
    } else if (!asleep && e.speed > 0.3) {
      v.walked += Math.hypot(e.x - v.lx, e.z - v.lz);
      if (v.walked > 0.7) {
        v.walked = 0;
        wardenStep(v, e);
      }
    }
    v.lx = e.x;
    v.lz = e.z;
  };

  const wardenEyes = (e, phase, time) => {
    const asleep = e.fields.mode === ASLEEP || phase === "wait";
    const bob = Math.sin(time * 2.2 + e.id) * 0.05;
    const fx = Math.sin(e.yaw) * 0.3;
    const fz = Math.cos(e.yaw) * 0.3;
    const k = asleep ? 0.25 : 1;
    for (const side of [-1, 1]) {
      renderer.fxMesh(flame, e.x + fx + Math.cos(e.yaw) * side * 0.14, (asleep ? 0.5 : 1.75) + bob, e.z + fz - Math.sin(e.yaw) * side * 0.14, 0.07, 0.05, 0.07, WARDEN_EYES[0] * k, WARDEN_EYES[1] * k, WARDEN_EYES[2] * k, 1, time);
    }
  };

  const dropWardens = () => {
    for (const id of wardens.keys()) {
      if (wardensHere.has(id)) continue;
      wardens.delete(id);
      if (monsters) avatars.remove(id);
    }
    wardensHere.clear();
  };

  const frame = (now) => {
    requestAnimationFrame(frame);
    if (lost || pace.skip(now)) return;
    const dt = last ? Math.min(100, now - last) / 1000 : 0.016;
    last = now;
    const time = now / 1000;
    pace.frame(now);
    if (pace.wants !== pace.tier) pace.grade(pace.wants, 1200);
    const lite = pace.tier === 0;
    const [w, h] = pace.size(canvas.clientWidth, canvas.clientHeight);
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }
    world.update(now);
    drawStick(world.input.stick);
    const lv = levelOf(world.data);
    if (!lv) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.viewport(0, 0, w, h);
      gl.clearColor(0, 0, 0, 1);
      gl.clear(gl.COLOR_BUFFER_BIT);
      return;
    }
    if (lv !== levelRef) {
      const fresh = !levelRef || lv.v !== levelRef.v;
      levelRef = lv;
      for (let i=0; i<hud.tags.length; i++) hud.hideTag(i);
      renderer.setLevel(lv);
      if (fresh) {
        fade = 0;
        cam.placed = false;
      }
    }
    renderer.ensureTarget(w, h);
    const s = wb.state;
    const phase = s?.phase ?? "wait";
    if (phase === "wait" && over) {
      over = false;
      hud.center.className = "";
    }
    const mine = world.mine;
    const myMode = mine?.fields.mode ?? FREE;
    syncAvatars(now);

    let doorOpen0 = 0;
    let doorOpen1 = 0;
    let wardenDist = 99;
    let chased = false;
    for (const e of world.entities) {
      if (e.kind === "warden") {
        wardenLook(e, phase, now);
        if (phase === "wait" || e.fields.mode === ASLEEP) {
          renderer.addLight(e.x, e.z, "eyes", 0.45);
          continue;
        }
        renderer.addLight(e.x, e.z, "eyes", 1);
        if (e.fields.mode === STUNNED) renderer.addLight(e.x, e.z, "ward", 0.3);
        if (e.fields.mode === CHASE) renderer.addLight(e.x, e.z, "warden", 1);
        else if (e.fields.mode === FEAST) renderer.addLight(e.x, e.z, "warden", 0.7);
        if (mine) {
          const d = Math.hypot(e.x - mine.x, e.z - mine.z);
          if (d < wardenDist) {
            wardenDist = d;
            chased = e.fields.mode === CHASE;
          }
        }
      } else if (e.kind === "door") {
        if (e.fields.n === GATE) doorOpen0 = e.fields.open;
        else if (e.fields.n === CAGE_DOOR) doorOpen1 = e.fields.open;
      }
    }
    dropWardens();
    const caged = cagedCount > 0;
    lits.length = lv.beacons.length;
    for (let i = 0; i < lv.beacons.length; i++) lits[i] = s?.beacons?.[i]?.lit ? 1 : 0;
    renderer.setLit(lits, caged);

    const focus = pickFocus(mine);
    const nowWatching = !!focus && focus !== mine;
    const canWatch = (!mine || myMode === ESCAPED) && playing();
    if (canWatch !== watching) {
      watching = canWatch;
      showWatch(watching);
    }
    const tx = focus ? focus.x : lv.spawn.x;
    const tz = focus ? focus.z : lv.spawn.z;
    if (!cam.placed) {
      cam.x = tx;
      cam.z = tz;
      cam.placed = true;
    }
    const lift = typing && touch ? 2.6 : 0;
    const k = 1 - Math.exp(-dt / (nowWatching ? 0.3 : 0.14));
    cam.x += (tx - cam.x) * k;
    cam.z += (tz + lift - cam.z) * k;
    const aspect = w / h;
    const { fov, dist } = lens(aspect);
    renderer.camera(cam.x, Math.sin(PITCH) * dist, cam.z - 0.6 + Math.cos(PITCH) * dist, cam.x, 0.5, cam.z - 0.6, fov, aspect);

    const dark = s && s.darkUntil > wb.now();
    torch += ((dark ? 0.12 : 1) - torch) * Math.min(1, dt * (dark ? 6 : 1.5));
    renderer.beginFx();
    charms.draw(lv, s, wb.now(), cam, reduced ? 0 : time, lite);
    if (playing() && !typing && myMode === FREE && journal.level === lv)
      charms.trail(lv, journal.path, s?.gate, reduced ? 0 : time);
    let nearbyLights = 0;
    for (const e of world.entities) {
      if (e.kind !== "explorer" || !e.owner) continue;
      const mode = e.fields.mode ?? FREE;
      if (mode === ESCAPED && !e.mine) continue;
      const lead = e === focus;
      if (!lead && (Math.abs(e.x - cam.x) > 16 || Math.abs(e.z - cam.z) > 18)) continue;
      if (lead || !lite || nearbyLights++ < 6) renderer.addLight(e.x, e.z, lead ? "mine" : "other", mode === CAGED ? 0.6 : 1);
      charms.avatar(e, lead, !avatars, reduced ? 0 : time, playing() && s?.people?.[e.owner]?.shields);
    }
    if (!monsters) for (const e of world.entities) if (e.kind === "warden" && Math.abs(e.x-cam.x)<18 && Math.abs(e.z-cam.z)<18) {
      charms.monster(e, e.fields.mode === ASLEEP || phase === "wait", reduced ? 0 : time);
      wardenEyes(e, phase, time);
    }
    for (let i = flashes.length - 1; i >= 0; i--) {
      const f = flashes[i];
      const age = (now - f.t) / 1000;
      if (age > 1.2) {
        flashes.splice(i, 1);
        continue;
      }
      renderer.addLight(f.x, f.z, "ward", 1 - age / 1.2);
      const r = 0.5 + age * 7;
      const seg = 20;
      const c = 1.4 * (1 - age / 1.2);
      for (let j = 0; j < seg; j++) {
        const a0 = (j / seg) * Math.PI * 2;
        const a1 = ((j + 1) / seg) * Math.PI * 2;
        renderer.fxQuad(f.x + Math.cos(a0) * r, f.z + Math.sin(a0) * r, f.x + Math.cos(a1) * r, f.z + Math.sin(a1) * r, f.x + Math.cos(a1) * (r - 0.25), f.z + Math.sin(a1) * (r - 0.25), f.x + Math.cos(a0) * (r - 0.25), f.z + Math.sin(a0) * (r - 0.25), 0.06, 0.6 * c, 0.85 * c, 1.0 * c);
      }
    }

    for (let i = 0; i < lv.beacons.length; i++) {
      const b = lv.beacons[i];
      const st = s?.beacons?.[i];
      if (Math.abs(b.x-cam.x)>18 || Math.abs(b.z-cam.z)>18) continue;
      if (st?.lit) {
        const p = 1 + Math.sin(time * 3 + i) * 0.06;
        renderer.fxMesh(flame, b.x, 1.0, b.z, 0.5 * p, 0.85 * p, 0.5 * p, 0.55, 1.0, 1.25, 1, time * 0.7);
        renderer.fxMesh(flame, b.x, 1.0, b.z, 0.3, 1.2, 0.3, 0.9, 1.2, 1.3, 1, -time);
      } else {
        renderer.fxMesh(flame, b.x, 1.04, b.z, .41, .35 + Math.sin(time * 5 + i) * .04, .41, 1, .54, .18, 1, time);
      }
      const need = st?.need ?? 0;
      const have = st?.lit ? need : st?.have ?? 0;
      const gap = 0.12;
      for (let j = 0; j < need; j++) {
        const a0 = (j / need) * Math.PI * 2 + gap - Math.PI / 2;
        const a1 = ((j + 1) / need) * Math.PI * 2 - gap - Math.PI / 2;
        const parts = 6;
        const on = j < have;
        for (let q = 0; q < parts; q++) {
          const u0 = a0 + ((a1 - a0) * q) / parts;
          const u1 = a0 + ((a1 - a0) * (q + 1)) / parts;
          const r0 = 1.05;
          const r1 = 1.3;
          renderer.fxQuad(b.x + Math.cos(u0) * r1, b.z + Math.sin(u0) * r1, b.x + Math.cos(u1) * r1, b.z + Math.sin(u1) * r1, b.x + Math.cos(u1) * r0, b.z + Math.sin(u1) * r0, b.x + Math.cos(u0) * r0, b.z + Math.sin(u0) * r0, 0.025, on ? 0.45 : 0.3, on ? 0.95 : 0.32, on ? 1.2 : 0.36, on ? 1 : 0);
        }
      }
    }

    opens[GATE] = doorOpen0;
    opens[CAGE_DOOR] = doorOpen1;
    for (const d of renderer.doors) {
      const target = opens[d.n] ? 1.95 : 0;
      d.lift += (target - d.lift) * Math.min(1, dt * 2.2);
    }

    const threat = mine && myMode === FREE && wardenDist < 99 ? Math.max(0, Math.min(1, (10 - wardenDist) / 7)) * (chased ? 1 : 0.55) : 0;
    danger += (threat - danger) * Math.min(1, dt * 3);
    flash = Math.max(0, flash - dt * 1.2);
    fade = Math.min(1, fade + dt * 2.6);

    fr.time = time;
    fr.torch = torch;
    fr.cut = !!focus;
    fr.cutX = cam.x;
    fr.cutZ = cam.z - lift;
    fr.avatars = avatars;
    fr.danger = danger;
    fr.flash = flash;
    fr.ambient = phase === "wait" ? .38 : dark ? .085 : .255;
    fr.moon = MOON[(s?.floor || 1)-1];
    if (reduced) { fr.flash = 0; fr.time = 0; }
    fr.fade = fade;
    renderer.draw(fr);
    renderer.beginLights();

    const listenX = focus ? focus.x : cam.x;
    const listenZ = focus ? focus.z : cam.z;
    sound.hear(listenX, listenZ);
    let nearTorch = 99;
    for (const t of lv.torches) nearTorch = Math.min(nearTorch, Math.hypot(t.x - listenX, t.z - listenZ));
    sound.loop("amb_dungeon", 1);
    sound.loop("torch_loop", Math.max(0, 1 - (nearTorch - 1) / 6) * torch);
    const hot = playing() && ((chased && wardenDist < 12) || s?.gate) ? 1 : 0;
    sound.music(playing() ? (hot ? "hunt" : "explore") : "");
    sound.wbLoop("haunt_monster_heart", !!(playing() && mine && myMode === FREE && wardenDist < 7));
    if (now > dripAt) {
      dripAt = now + 3500 + Math.random() * 6000;
      const a = Math.random() * Math.PI * 2;
      const r = 3 + Math.random() * 7;
      sound.play(DRIPS[Math.floor(Math.random() * 3)], { x: listenX + Math.cos(a) * r, z: listenZ + Math.sin(a) * r, far: 14, spread: 0.2 });
    }

    vw = canvas.clientWidth;
    vh = canvas.clientHeight;
    const lang = wb.language;
    for (let i = 0; i < lv.beacons.length; i++) {
      const b = lv.beacons[i];
      const st = s?.beacons?.[i];
      const d = Math.hypot(b.x - cam.x, b.z - cam.z);
      if (!playing() || !st || st.lit || d > 15) {
        hud.hideTag(i);
        continue;
      }
      renderer.project(b.x, 2.1, b.z, pt);
      if (!onScreen(pt)) hud.hideTag(i);
      else {
        const near = !!mine && myMode === FREE && Math.hypot(b.x - mine.x, b.z - mine.z) <= BEACON_REACH;
        hud.placeTag(i, pt[0] * vw, pt[1] * vh, Math.max(0.25, Math.min(1, (15 - d) / 6)), st, lang, fillBeacon, near);
      }
    }
    const cageTag = lv.beacons.length;
    if (playing() && caged && s?.cage) {
      const d = lv.cage.door;
      renderer.project(d.x + d.ox * 0.6, 2.4, d.z + d.oz * 0.6, pt);
      const near = !!mine && myMode === FREE && (mine.x - d.x) * d.ox + (mine.z - d.z) * d.oz > 0 && Math.hypot(mine.x - d.x, mine.z - d.z) < CAGE_REACH;
      if (onScreen(pt)) hud.placeTag(cageTag, pt[0] * vw, pt[1] * vh, 1, s.cage, lang, fillCage, near);
      else hud.hideTag(cageTag);
    } else hud.hideTag(cageTag);

    arrows = 0;
    if (playing() && mine && myMode === FREE && s) {
      let b1 = -1;
      let b2 = -1;
      let d1 = Infinity;
      let d2 = Infinity;
      for (let i = 0; i < lv.beacons.length; i++) {
        if (s.beacons?.[i]?.lit) continue;
        const d = (lv.beacons[i].x - mine.x) ** 2 + (lv.beacons[i].z - mine.z) ** 2;
        if (d < d1) {
          b2 = b1;
          d2 = d1;
          b1 = i;
          d1 = d;
        } else if (d < d2) {
          b2 = i;
          d2 = d;
        }
      }
      if (b1 >= 0) edge(lv.beacons[b1].x, lv.beacons[b1].z, "ghost");
      if (b2 >= 0) edge(lv.beacons[b2].x, lv.beacons[b2].z, "ghost");
      if (s.gate) edge(lv.exit.x, lv.exit.z, "gate");
      if (caged) edge(lv.cage.door.x, lv.cage.door.z, "blood");
    }
    for (let i = arrows; i < 10; i++) hud.hideArrow(i);

    if (now - hudAt > 100) {
      hudAt = now;
      updateHud(s, phase, mine, myMode, focus);
      journal.update(lv, s, mine, focus, typing, over);
    }
  };

  let watchedSid = "";
  let descendAt = 0;
  const updateHud = (s, phase, mine, myMode, focus) => {
    const live = phase === "dark" || phase === "escape";
    hud.setLive(live);
    if (live && s.descendAt && s.descendAt !== descendAt) hud.whisper(`Next floor in ${Math.ceil((s.descendAt - wb.now()) / 1000)}s`);
    descendAt = live ? s.descendAt || 0 : 0;
    if (live) {
      const left = Math.max(0, s.endsAt - wb.now());
      const secs = Math.ceil(left / 1000);
      hud.setClock(`${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, "0")}`, secs <= 30);
      hud.setBeacons(s.beacons ?? [], !!s.gate);
    }
    const watched = watching && focus ? focus.owner ?? "" : "";
    if (watched !== watchedSid) {
      watchedSid = watched;
      if (watched) hud.whisper(`Watching ${name(watched)}`);
    }
    const wardOn = live && !!mine && myMode === FREE && !over;
    hud.setWard(wardOn, wardOn ? promptOf(s.ward?.p, wb.language) : "", wb.view?.wardAt ?? 0, wb.now());
    speak.classList.toggle("on", canSpeak() && !typing);
    if (!canSpeak() && typing) closeEntry();
    const dashOn = !!mine && myMode === FREE && !over && !typing;
    if (dashEl.hidden === dashOn) dashEl.hidden = !dashOn;
  };

  await renderer.ready();
  requestAnimationFrame(frame);
}

main().catch((e) => console.error(e));
