import { dungeon, options } from "./preview-build/dungeon.js";

export default (world, wb) => {
  const listeners = new Map();
  const events = new Set();
  const views = new Map();
  const timers = [];
  const me = wb.me;
  const prompts = ["AN", "AR", "ST", "ON", "IN", "AT", "EA", "EN", "OR", "ER", "RE", "IT", "OU", "LE"];
  let index = 0;
  const pool = {
    ready: async () => {},
    take(_, avoid) {
      for (let i = 0; i < prompts.length; i++) {
        const syllable = prompts[index++ % prompts.length];
        if (!avoid.includes(syllable)) return { syllable };
      }
    },
  };
  const stop = async () => {
    timers.forEach(clearInterval);
    game.started = false;
    listeners.get("stop")();
    start.hidden = false;
    start.textContent = "Play again";
  };
  const game = {
    world, players: new Map(wb.players.map((p) => [p.sid, p])), languages: [wb.language],
    started: false, match: 0, used: new Set(), now: wb.now,
    options: { ...Object.fromEntries(Object.entries(options).map(([k, v]) => [k, v.default])), journey: "expedition" },
    on: (name, handler) => listeners.set(name, handler),
    every: (ms, fn) => timers.push(setInterval(fn, ms)),
    after: (ms, fn) => timers.push(setTimeout(fn, ms)),
    emit: (name, data, opts) => {
      if (!opts?.to || opts.to === me.sid) events.forEach((fn) => fn(name, data));
    },
    view: (sid) => {
      if (!views.has(sid)) views.set(sid, {});
      return views.get(sid);
    },
    end: stop, abort: stop,
    get seated() { return [...game.players.values()]; },
  };
  const on = wb.on;
  wb.on = (name, fn) => {
    if (name !== "event") return on(name, fn);
    events.add(fn);
    return () => events.delete(fn);
  };
  Object.defineProperty(wb, "state", { get: () => game.state });
  wb.view = game.view(me.sid);
  wb.submit = (typed) => {
    const word = wb.spell(typed);
    listeners.get("submit")({ player: me, word, valid: /^[A-Z]{3,}$/.test(word) });
  };
  wb.send = (name, data) => listeners.get("input")({ player: me, name, data });
  dungeon({ easy: pool, normal: pool, hard: pool })(game);
  for (const player of wb.players) listeners.get("join")({ player });
  document.body.classList.add("preview");
  const start = document.createElement("button");
  start.id = "start";
  start.textContent = "Start expedition";
  start.style.cssText = "position:fixed;left:50%;bottom:calc(var(--base) + 64px);transform:translateX(-50%);height:48px;padding:0 34px;border:0;border-radius:5px;background:#f3e6cf;color:#1b1410;font:inherit;font-size:18px;font-weight:900;white-space:nowrap;box-shadow:0 4px 0 #8f7656,0 8px 18px rgba(0,0,0,.6);cursor:pointer";
  start.onclick = () => {
    start.hidden = true;
    start.blur();
    game.used.clear();
    game.started = true;
    game.match++;
    listeners.get("start")();
  };
  document.body.append(start);
};
