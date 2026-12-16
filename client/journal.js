import { BEACON_REACH, CAGE_REACH, cellOf } from "./level.js";
import { CAGED, ESCAPED, FREE, ASLEEP } from "./world.js";
import { FLOORS, RANKS, rank, unspent } from "./progression.js";

const el = (id) => document.getElementById(id);
const put = (id, text) => {
  const node = el(id);
  if (node.textContent !== text) node.textContent = text;
};
const secs = (ms) => Math.max(0, Math.ceil(ms / 1000));
const distance = (a,b) => Math.hypot(a.x-b.x,a.z-b.z);

export function route(level, start, state, pinned = -1) {
  if (start < 0) return [];
  const queue = [start], prev = new Map([[start,-1]]);
  const targets = pinned >= 0 ? [pinned] : state.gate ? [level.kinds.indexOf("exit")] :
    level.beacons.map((b,i) => state.beacons[i]?.lit ? -1 : cellOf(level,b.x,b.z));
  for (const room of queue) {
    if (targets.includes(room)) {
      const path = [];
      for (let i=room; i!==-1; i=prev.get(i)) path.push(i);
      return path.reverse();
    }
    for (const next of level.routes[room]) {
      if (prev.has(next)) continue;
      prev.set(next,room);
      queue.push(next);
    }
  }
  return [];
}

export class Journal {
  constructor(wb, world) {
    this.wb = wb;
    this.world = world;
    this.perks = el("perks");
    this.map = el("map");
    this.ctx = this.map.querySelector("canvas").getContext("2d");
    const toggleMap = () => {
      if (this.map.hidden) return;
      this.showPerks(false);
      this.map.setAttribute("aria-expanded",String(this.map.classList.toggle("expanded")));
      this.map.blur();
    };
    const togglePerks = () => {
      if (el("rank").hidden) return;
      this.showPerks(this.perks.hidden);
      el("rank").blur();
    };
    this.pin = -1;
    this.map.onclick = (e) => {
      if (this.map.classList.contains("expanded") && e.target === this.ctx.canvas && this.level) {
        const bounds = this.ctx.canvas.getBoundingClientRect();
        const lv = this.level, scale = 236 / lv.cols;
        const col = Math.floor(((e.clientX-bounds.left)*264/bounds.width - 14) / scale);
        const row = Math.floor(((e.clientY-bounds.top)*292/bounds.height - 12) / (scale*.9));
        const index = col + row * lv.cols;
        this.pin = (col >= 0 && col < lv.cols && index !== this.pin) ? index : -1;
      }
      toggleMap();
    };
    el("rank").onclick = togglePerks;
    el("close").onclick = () => this.showPerks(false);
    this.choices = [...this.perks.querySelectorAll("[data-perk]")];
    for (const btn of this.choices) btn.onclick = () => {
      wb.send("upgrade",btn.dataset.perk);
      this.showPerks(false);
    };
    addEventListener("keydown", (e) => {
      if (e.target === el("word") || e.repeat || e.ctrlKey || e.altKey || e.metaKey) return;
      if (e.code === "KeyM") toggleMap();
      if (e.code === "KeyU") togglePerks();
      if (e.key === "Escape" || e.key === "Enter") this.close();
      if (!this.perks.hidden && /^[123]$/.test(e.key)) this.choices[Number(e.key)-1].click();
    });
    el("view").addEventListener("pointerdown", () => this.close());
  }

  showPerks(on) {
    this.perks.hidden = !on;
    el("rank").setAttribute("aria-expanded",String(on));
    if (on) {
      this.map.classList.remove("expanded");
      this.map.setAttribute("aria-expanded","false");
    }
  }

  close() {
    this.showPerks(false);
    this.map.classList.remove("expanded");
    this.map.setAttribute("aria-expanded","false");
  }

  drawMap(lv, s, focus, caged) {
    const c = this.ctx;
    const scale = 236 / lv.cols;
    const x = i => 14 + (i % lv.cols + .5) * scale;
    const y = i => 12 + (Math.floor(i/lv.cols) + .5) * scale * .9;
    const dot = (px,py,r,color) => {
      c.fillStyle = color;
      c.beginPath();
      c.arc(px,py,r,0,Math.PI*2);
      c.fill();
      c.strokeStyle = "#100e26";
      c.lineWidth = 3;
      c.stroke();
    };
    c.clearRect(0,0,264,292);
    c.lineCap = "round";
    const line = (i,j,w,color) => {
      c.strokeStyle = color;
      c.lineWidth = w;
      c.beginPath();
      c.moveTo(x(i),y(i));
      c.lineTo(x(j),y(j));
      c.stroke();
    };
    lv.routes.forEach((list,i) => {
      for (const j of list) if (j>i) line(i,j,scale*.34,"#73678b");
      c.fillStyle = lv.kinds[i] === "cage" ? "#c67188" : "#73678b";
      c.fillRect(x(i)-scale*.38,y(i)-scale*.32,scale*.76,scale*.64);
    });
    const cage = lv.kinds.indexOf("cage");
    const d = lv.cage.door;
    line(cage,cage+d.ox+d.oz*lv.cols,7,caged ? "#ff7c84" : "#a66a89");
    for (let j=-1; j<2; j++) lineBar(x(cage)+j*7,y(cage),3,20,"#311d36");
    function lineBar(px,py,w,h,color) {
      c.fillStyle = color;
      c.fillRect(px-w/2,py-h/2,w,h);
    }
    this.path = [];
    if (focus) {
      if (this.level !== lv) this.pin = -1;
      this.level = lv;
      const rescue = this.pin === cage && caged;
      const target = lv.beacons.findIndex((b) => cellOf(lv,b.x,b.z) === this.pin);
      if (!rescue && (target < 0 || s.beacons[target]?.lit)) this.pin = -1;
      const goal = rescue ? cage+d.ox+d.oz*lv.cols : this.pin;
      const path = route(lv,cellOf(lv,focus.x,focus.z),s,goal);
      if (rescue && path.length) path.push(cage);
      this.path = path;
      for (let i=1;i<path.length;i++) line(path[i-1],path[i],5,"#ffe19a");
    }
    lv.beacons.forEach((b,i) => {
      const k = cellOf(lv,b.x,b.z);
      c.save();
      c.translate(x(k),y(k));
      c.rotate(Math.PI/4);
      lineBar(0,0,19,19,"#17152f");
      lineBar(0,0,13,13,s.beacons[i]?.lit ? "#746c8a" : "#77fff4");
      c.restore();
    });
    const exit = lv.kinds.indexOf("exit");
    lineBar(x(exit),12,24,9,s.gate ? "#fff0a2" : "#d4c7b1");
    const marker = (e,r,color) => dot(14+(e.x-lv.x0)*scale/lv.cell,12+(e.z-lv.z0)*scale*.9/lv.cell,r,color);
    for (const e of this.world.entities) {
      if (e.kind === "explorer" && e.fields.mode !== ESCAPED && e !== focus) marker(e,6,"#e7dcff");
      if (e.kind === "warden" && e.fields.mode !== ASLEEP && focus && distance(e,focus)<9) marker(e,9,"#ff5264");
    }
    if (focus && focus.fields.mode !== ESCAPED) marker(focus,10,"#ffda6f");
  }

  update(lv, s, mine, focus, caged, typing, chased, over) {
    const live = s?.phase === "dark" || s?.phase === "escape";
    const wb = this.wb, now = wb.now();
    const p = s?.people?.[wb.me?.sid];
    const play = live && !over && mine && p && p.s === FREE;
    el("rank").hidden = !play;
    this.map.hidden = !live || typing || over;
    el("lobby").hidden = live;
    el("controls").hidden = live;
    if ((!play && !live) || typing || over) this.close();
    else if (!play && !this.perks.hidden) this.showPerks(false);
    const medals = wb.view?.medals || 0;
    const stamps = ["Chain of 3","Rescuer","Untouched","Expedition"].filter((_,i)=>medals & (1<<i));
    if (medals !== this.medals) {
      this.medals = medals;
      put("stamps",stamps.length ? "★ " + stamps.join("  ·  ") : "Earn stars for chains, rescues and escapes");
    }
    if (!live) {
      el("hint").hidden = true;
      const best = wb.view?.best;
      put("records",best == null ? "" : "Room best " + best + "  ·  " + (wb.view.wins || 0) + " escapes  ·  " + stamps.length + "/4 stars");
      if (document.body.classList.contains("touch")) put("controls","Drag to move · Tap to dash");
      return;
    }
    if (over) {
      put("goal","Floor " + s.floor + " of " + s.floors);
      put("hint",p ? p.score + " pts  ·  " + p.words + " beacon words  ·  " + p.caught + " catches" : "");
      el("hint").hidden = !p;
      return;
    }
    if (!typing && s.level === lv.v) this.drawMap(lv,s,focus,caged);
    put("floor", (s.floors > 1 ? s.floor + "/" + s.floors + "  ·  " : "") + FLOORS[s.floor-1]);
    const lit = s.beacons.filter(b=>b.lit).length;
    let goal = s.gate ? "Escape north" : "Light beacons  " + lit + "/" + s.beacons.length;
    if (s.descendAt) goal = "Next floor in " + secs(s.descendAt-now) + "s";
    else if (now < s.wakeAt) goal = "Warden wakes in " + secs(s.wakeAt-now) + "s";
    else if (s.darkUntil > now) goal = "Lights out  " + secs(s.darkUntil-now) + "s";
    else if (s.nextDark > now && s.nextDark-now < 5000 && !s.gate) goal = "Darkness in " + secs(s.nextDark-now) + "s";
    else if (play && chased) goal = "Run or cast a ward!";
    put("goal",goal);
    el("goal").classList.toggle("danger",!!(play && chased));
    let hint = "";
    const previous = this.last;
    this.last = p && { score:p.score, xp:p.xp, floor:s.level };
    if (play && previous?.floor === s.level && p.xp > previous.xp) {
      const feedback = el("gain");
      put("gain",(p.score>previous.score ? "+"+(p.score-previous.score)+" pts   " : "") + "+"+(p.xp-previous.xp)+" XP");
      feedback.hidden = false;
      clearTimeout(this.hideGain);
      this.hideGain = setTimeout(()=>feedback.hidden=true,1550);
    }
    const prompt = (m) => (m[wb.language] || Object.values(m).find(Boolean) || "").toUpperCase();
    if (play) {
      const n = rank(p.xp), spare = unspent(p);
      const pct = RANKS[n] ? (p.xp-RANKS[n-1])/(RANKS[n]-RANKS[n-1]) : 1;
      el("meter").firstElementChild.style.width = pct*100 + "%";
      put("rank-text",spare ? "Upgrade +" + spare : "Lv. " + n + (p.shields ? "  ◈ " + p.shields : ""));
      put("points",p.score + " pts" + (p.chainUntil>now && p.chain>1 ? "  ×" + p.chain : ""));
      el("rank").classList.toggle("available",spare>0);
      put("perk-title",spare ? "Choose an upgrade" : "Wisp level " + n);
      put("xp",RANKS[n] ? p.xp + " / " + RANKS[n] + " XP · Chain words or use 6+ letters for extra XP" : "All upgrades mastered");
      for (const btn of this.choices) {
        const count = p[btn.dataset.perk];
        btn.disabled = !spare || count>=2;
        const text = count + "/2";
        if (btn.firstElementChild.textContent !== text) btn.firstElementChild.textContent = text;
      }
      const idx = lv.beacons.findIndex((b,i)=>!s.beacons[i]?.lit && distance(mine,b)<=BEACON_REACH);
      const door = lv.cage.door;
      const echo = s.beacons.find(b=>b.echo && distance(mine,b.echo)<1.45)?.echo;
      if (idx >= 0 && s.beacons[idx]) {
        const b = s.beacons[idx];
        hint = "Light with " + prompt(b.p) + (b.fadesAt ? " · " + secs(b.fadesAt-now) + "s left" : b.volatile ? " · Timed" : "");
        if (echo && echo.at > now) hint += " · Move in " + secs(echo.at-now) + "s!";
      } else if (caged && distance(mine,door)<CAGE_REACH) hint = "Free friends with " + prompt(s.cage.p);
      else if (p.slowedUntil>now) hint = "Snared! Dash away";
      else if (p.safeUntil>now) hint = "Shell saved you!";
      else if (this.pin === lv.kinds.indexOf("cage")) hint = "Follow the trail to the cage";
      else if (now < s.wakeAt) hint = ["Follow the gold path to a ◆ beacon","Step out of echo rings or finish the beacon","Beacons trigger darkness for 5 seconds"][s.floor-1];
      else if (s.gate) hint = "Go through the north gate";
      const cool = secs((wb.view?.wardAt || 0)-now);
      put("ward-name",cool ? cool+"s" : "Ward");
    } else if (mine && p?.s === CAGED) {
      hint = s.cage.openUntil > now ? "Get out! " + secs(s.cage.openUntil-now) + "s" :
        s.cage.locks ? "Unlock with " + prompt(s.cage.p) + " · " + s.cage.locks + " left" : "Wait for a rescue";
    } else if (focus && focus !== mine) hint = "Watching " + (wb.player(focus.owner)?.name || "a teammate");
    put("hint",hint);
    el("hint").hidden = !hint;
  }
}
