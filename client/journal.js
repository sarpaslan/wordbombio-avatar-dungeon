import { cellOf } from "./level.js";
import { FREE } from "./world.js";
import { RANKS, rank, unspent } from "./progression.js";

const el = (id) => document.getElementById(id);
const put = (id, text) => {
  const node = el(id);
  if (node.textContent !== text) node.textContent = text;
};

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
  constructor(wb) {
    this.wb = wb;
    this.path = [];
    this.rank = el("rank");
    this.perks = el("perks");
    const toggle = () => {
      if (this.rank.hidden) return;
      this.showPerks(this.perks.hidden);
      this.rank.blur();
    };
    this.rank.onclick = toggle;
    el("close").onclick = () => this.showPerks(false);
    this.choices = [...this.perks.querySelectorAll("[data-perk]")];
    for (const btn of this.choices) btn.onclick = () => {
      wb.send("upgrade",btn.dataset.perk);
      this.showPerks(false);
    };
    addEventListener("keydown", (e) => {
      if (e.target === el("word") || e.repeat || e.ctrlKey || e.altKey || e.metaKey) return;
      if (e.code === "KeyU") toggle();
      if (e.key === "Escape" || e.key === "Enter") this.close();
      if (!this.perks.hidden && /^[123]$/.test(e.key)) this.choices[Number(e.key)-1].click();
    });
    el("view").addEventListener("pointerdown", () => this.close());
  }

  showPerks(on) {
    this.perks.hidden = !on;
    this.rank.setAttribute("aria-expanded",String(on));
  }

  close() {
    this.showPerks(false);
  }

  update(lv, s, mine, focus, typing, over) {
    const live = s?.phase === "dark" || s?.phase === "escape";
    const wb = this.wb;
    const p = s?.people?.[wb.me?.sid];
    const play = live && !over && mine && p && p.s === FREE;
    this.rank.hidden = !play;
    if (!play || typing) this.close();
    this.level = lv;
    this.path = live && !over && focus && s.level === lv.v ? route(lv,cellOf(lv,focus.x,focus.z),s) : [];
    if (!play) return;
    const n = rank(p.xp), spare = unspent(p);
    put("rank-text",spare ? "Upgrade +" + spare : "Lv. " + n + (p.shields ? "  ◈ " + p.shields : ""));
    this.rank.classList.toggle("available",spare>0);
    put("perk-title",spare ? "Choose an upgrade" : "Level " + n);
    put("xp",(RANKS[n] ? p.xp + " / " + RANKS[n] + " XP" : "All upgrades mastered") + "  ·  " + p.score + " pts");
    const medals = wb.view?.medals || 0;
    const stamps = ["Chain of 3","Rescuer","Untouched","Expedition"].filter((_,i)=>medals & (1<<i));
    put("stamps",stamps.length ? "★ " + stamps.join("  ·  ") : "Earn stars for chains, rescues and escapes");
    for (const btn of this.choices) {
      const count = p[btn.dataset.perk];
      btn.disabled = !spare || count>=2;
      const text = count + "/2";
      if (btn.firstElementChild.textContent !== text) btn.firstElementChild.textContent = text;
    }
  }
}
