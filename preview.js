import { dungeon, options } from "./.preview/dungeon.js";

export default (world, wb) => {
  const listeners = new Map();
  const events = new Set();
  const views = new Map();
  const timers = [];
  const me = wb.me;
  const prompts = ["an", "ar", "st", "on", "in", "at", "ea", "en", "or", "er", "re", "it", "ou", "le"];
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
  };
  const on = wb.on;
  wb.on = (name, fn) => {
    if (name !== "event") return on(name, fn);
    events.add(fn);
    return () => events.delete(fn);
  };
  Object.defineProperty(wb, "state", { get: () => game.state });
  wb.view = game.view(me.sid);
  wb.submit = (word) => listeners.get("submit")({ player: me, word: word.toLowerCase(), valid: /^[a-z]{3,}$/i.test(word) });
  wb.send = (name, data) => listeners.get("input")({ player: me, name, data });
  dungeon({ easy: pool, normal: pool, hard: pool })(game);
  for (const player of wb.players) listeners.get("join")({ player });
  document.body.classList.add("preview");
  const start = document.createElement("button");
  start.id = "start";
  start.textContent = "Start expedition";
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
