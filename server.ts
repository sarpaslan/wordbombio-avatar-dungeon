import { clientFiles } from "@wordbombio/avatar-toolkit/files";
import { WordBomb } from "@wordbombio/sdk";
import def from "./client/world.js";
import { dungeon, options, type Game } from "./src/dungeon.js";

const bot = await WordBomb.connect();

const pools = {
  easy: bot.words.pool({ difficulty: [0.02, 0.35], length: [2, 3] }),
  normal: bot.words.pool({ difficulty: [0.3, 0.6] }),
  hard: bot.words.pool({ difficulty: [0.55, 0.82] }),
};

const play = dungeon(pools);

bot.mode({ client: new URL("./client", import.meta.url), watch: process.argv.includes("--watch"), world: def, avatars: true, files: clientFiles(), options }, (game: Game) => {
  console.log(`[avatar-dungeon] hosting room ${game.key}`);
  play(game);
});

bot.on("error", (e) => console.error("[avatar-dungeon]", e));
console.log(`[avatar-dungeon] ${bot.me.name} is hosting Avatar Dungeon`);
