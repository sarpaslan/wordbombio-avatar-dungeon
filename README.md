# Avatar Dungeon

A co-op Word Bomb dungeon crawler for 1 to 32 players. Explore a seeded maze as your room avatar, speak words to power beacons and get through the north gate before the Warden catches everyone.

## Choose a journey

**Sprint** is the default one-floor match. **Expedition** sends the party through three new mazes on one shared clock. Select it under Journey in the host settings. Six minutes is the default. Try eight to ten for a first expedition.

| Floor | What changes |
|---|---|
| Mosslight Keep | The Warden wakes in 12 seconds. Learn the gold route, word prompts and warning circles. |
| Amethyst Hollow | The Warden wakes in 10 seconds. Unfinished beacon words leave an echo where you stood. Move out within 2.4 seconds or finish the beacon to cancel it. |
| Ember Crown | The Warden wakes in 8 seconds. Each beacon needs one extra word. Lighting a beacon before the last plunges the room into darkness for at least 5 seconds. Echoes still apply. |

On the first two floors, the first escape starts a 12-second regroup countdown. If everyone still inside is locked up, the party descends immediately. Everyone returns to play on the new floor. Only players who walked out earn the escape bonus. On the last floor, at least one person must escape to win. Losing all free players to a shut cage or running out of time before the final escape ends the run.

## How to play

1. **Find a beacon.** Follow the gold arrows at the screen edge and the chevrons at doorways.
2. **Use its letters.** Stand within 2.4 m. For TR, try TRAP, STRONG or ASTRAY. Words must pass Word Bomb's dictionary and cannot be reused during the run. An hourglass marks a timed beacon. Keep answering within 14, 12 or 10 seconds per charge as you descend. Missing the deadline costs one charge. Restoring a lost charge earns no extra XP or points. Calm removes these timers.
3. **Stay moving.** Wardens investigate noise and see farther in lit areas. Break line of sight or type a word containing the Ward letters to stun nearby Wardens for 4 seconds. A missed ward still makes noise and spends the cooldown. Every lit beacon increases patrol and chase speed. The gate opening adds another burst.
4. **Watch the floor.** A gold ring warns for 1.6 seconds before turning red for 1.4 seconds. Step around it or dash through. Getting snared slows you for 1.8 seconds and alerts a Warden. Torches also go out periodically.
5. **Rescue friends.** Solve the cage letters at the outside of its door. Prisoners can instead solve three changing prompts together while another player is free, once per floor. Get out within 4.5 seconds or the cage locks again.
6. **Escape north** when all beacons glow. Players who escape the final floor rank first, then by score. Tab or the eye button cycles teammates while watching.

## Progression

A new beacon charge gives 2 XP, plus 1 for six or more letters and 1 for continuing a chain within nine seconds. Every lit beacon gives each seated player 1 XP. A rescue gives 3 XP and a successful ward gives 2 XP.

Each level at 4, 10, 18, 28, 40 and 54 XP grants one upgrade. Tap your level or press U to spend it. Each upgrade has two ranks.

| Upgrade | Effect per rank |
|---|---|
| Fleet | Dash recharges 35% faster after the dash ends. |
| Frost | Ward reaches 1 m farther and its 20-second cooldown drops by 4 seconds. |
| Shell | Block one catch per floor. A block briefly stuns the Warden and protects you against other Wardens. |

XP, upgrades and score carry between floors and reset on a new match. Your private room view keeps your best score, escape count and four stars across rematches until you leave. Earn stars by chaining three words, rescuing a teammate, escaping without a catch and escaping the last floor of Expedition.

Score a new charge for 10 plus word length, plus 4 per chain step up to 16 extra. Lighting a beacon adds 20, or 35 for a timed beacon. Earn 30 per rescued prisoner, 15 per successful ward and 60 per floor escaped. A Warden capture costs 15.

## Leaderboard

The application's Word Bomb profile ranks players by **Total escapes**, one list for Sprint and one for Expedition. Everyone who got out of the last floor and is still in the room when the results show gets one escape, whatever the other host settings. Lost and stopped matches count for nobody, and guests aren't listed.

## Controls

| Action | Keyboard | Touch |
|---|---|---|
| Walk | WASD or arrows | Drag in the dungeon |
| Dash | Space | Double chevron |
| Speak | Enter to open and submit, Escape to close | Say a word, then Say |
| Upgrades | U, then 1 to 3 | Tap your level and an upgrade |

## Host options

| Option | Values |
|---|---|
| Journey | Sprint (default) or Expedition |
| Match length | 3 to 10 minutes, default 6 |
| Warden | Calm, Normal, Relentless |
| Prompts | Easy, Normal, Hard |

The dungeon ranges from 4 × 5 to 6 × 7 rooms, with 3 to 6 beacons. A second Warden joins at 9 players and a third at 19.

## Run it

You need Node 22.12 or newer.

1. Make an application at https://wordbomb.io/bots and turn on **Game mode** in its settings.
2. Copy `.env.example` to `.env` and paste the application's key in:

   ```
   WORDBOMB_KEY=wbb_...
   ```

3. Install and start it:

   ```sh
   npm install
   npm start
   ```

4. In Word Bomb, open a room, pick **App** mode and your application in the room settings, and start the game.

`npm run dev` uploads `client/` again on every save. For local play, run `npm run preview` and open http://127.0.0.1:8790/. Press Start expedition. The SDK preview uses the real movement, rules, timers and Warden hunting with a small English prompt list and hooded stand-in characters. It accepts alphabetic words of three or more letters without dictionary checks. Restart the command after editing the host TypeScript. Preview files stay outside the uploaded client.

## Test it

```sh
npm test
npm run typecheck
```

Tests cover three-floor runs, regroup and timeout, upgrades, echo snares, rematches, cage locks and timed charges. They run whole matches on `@wordbombio/sdk/testing` with a manual clock: words light every beacon and the gate opens, the Warden catches a player and a friend's word frees them, a ward stuns it, refused words, losing to the Warden or the clock, a new dungeon each match, big rooms getting two and three Wardens that split up, shut doors holding on the process and on a lagged player's own screen, and escapes counting once and only in won matches. Every generated dungeon is checked for a way from the spawn to each beacon, each lair and the gate, and a shut cage. The Warden is soaked in 40 dungeons and has to find and cage players hiding in rooms in each.

## How it's built

- **Progression** lives on the host. The client shares thresholds, trap positions and pulse timing via `client/progression.js`. The route graph comes from the same generator that creates walls and doorways. `client/journal.js` plans the doorway route and handles upgrades. `client/charms.js` batches the light motes and effects into the existing draw pass.
- **Picture quality** comes from the SDK's `_sdk/pace.js`. Full quality caps the canvas at about 1.85M pixels. When frames stay slow the resolution drops step by step to 70% at the least, so name plates stay readable. When that isn't enough, light quality caps the canvas at about 650k pixels, skips drifting embers and limits other explorers' dynamic lights to six. Modest devices start and stay there, on others it all comes back once frames were fast for a while. A steady 30 a second, like a battery saver's, lowers nothing. A phone with a fast screen draws every frame while somebody plays, and any phone about 30 times a second once nobody has touched it for 10 seconds between matches or 45 during one, never while its player watches others. Danger signals, the route and shadow-casting lights stay at every quality.
- **Audio contributions** must use real recordings or sampled instruments rendered through REAPER. Document the source, license and mix in `client/sounds/SOURCES.json`. The new interactions reuse the existing REAPER renders.

- **The world** (`client/world.js`) has three kinds: `explorer` (your avatar, moved on your screen at once), `warden` (no owner; its `tick` walks toward a target the process picks) and `door` (the gate and the cage door, open or shut, drawn sliding up and down). Doors are solids only while shut: the process keeps a `shut` mask in every walker's own fields, so shared code never looks other entities up.
- **The Wardens' brains** (`src/dungeon.ts`, `src/nav.ts`) run in the process ten times a second, one per Warden: what it sees (line of sight on a grid, light and distance), what it heard (a noise goes to the nearest Warden that isn't chasing), where to patrol (away from the other Wardens' beats), and a grid path to its target. When the target stands where the grid can't reach, it walks to the closest reachable cell and then straight at them; if it still can't get closer for 2.5 seconds it ignores that player for 6. It catches whoever it touches while chasing, and leaves players inside the cage cell alone.
- **The cage** shuts by the door line: whoever is on the inside is caught, whoever is in the doorway is moved clear to their side, and a Warden inside is put out past the door. A player who leaves to spectate, or leaves the room and joins the same match again, keeps their score, XP and upgrades and comes back where their status says (in the cage, in the courtyard, or where they left), and a match with nobody playing ends after 5 seconds. Spawn spots sit on a clear grid in the first room, a body width apart.
- **The dungeon** (`client/level.js`) is generated from a seed: a maze of rooms with loops, wide halls with pillars, a cage room behind bars, a lair, beacons spread far apart, torches, carts, crates, barrels, barricades and coffins. It goes to every player once as `world.data`.
- **Drawing** (`client/render.js`) takes four passes and about ten draw calls: a light map in world space, where each torch, beacon and lantern is a shadow-casting polygon (`client/light.js`, rebuilt only when a beacon lights for the fixed lights); the scene and the avatars into an offscreen target; and one full-screen pass that reads depth, finds each pixel's place in the world and lights it from the light map, so avatars sink into the same darkness. Each Warden is a Word Bomb avatar in the `monster` costume (`avatars.add(id, "", "", { costume: "monster" })`), slumped while it sleeps, lurching on patrol and in the chase, dazed when stunned, lunging and laughing as it catches; a small red light at it keeps its eyes readable in the dark. A worker generates the eight surface textures while the maze starts. If it fails or stalls, the renderer loads the original atlas. The screen pieces use the same stone (`client/stone.webp`). Walls, pillars, bars and closed doors between the camera and you drop low so you never lose your avatar. Each piece (a 1.2 m wall block, a pillar, one bar) carries its own center as a vertex attribute and drops as a whole, so nothing ends up slanted, and a torch sinks out of sight with the block it hangs on. Every torch hangs from an iron bracket on a wall face the camera sees, and carts point their handles into the room (`test/placement.test.ts` checks both across 900 dungeons).
- **Sound** (`client/audio.js`) plays the files in `client/sounds/` through Web Audio, the effects scaled by `wb.volume` and the music by `wb.musicVolume`, started by the first key or tap in the frame, and Word Bomb's own Haunted House sounds (roar, growl, heartbeat, laugh, scream) through `wb.playSound`. Exploring plays Word Bomb's own Dungeon mode drone through `wb.playLoop`; a chase or the open gate lays the game's sparse string-and-drum `music_hunt` over it, and both stop with the match. The Music button in the bar turns both off and on, and from its first use the hunt music follows `wb.masterVolume` only, so it plays with Word Bomb's Music at 0 too. The drone is Word Bomb's own sound and stays silent then. Each loop file holds one period with a quarter second of its own wrap-around on both ends, and plays between `loopStart` and `loopEnd`, so an mp3's edges never click. `client/sounds/SOURCES.json` lists every file's recordings, loudness and loop check.

## Files

| File | What it does |
|---|---|
| `client/world.js` | The world definition both halves load |
| `client/level.js` | Builds a dungeon from a seed |
| `client/main.js` | Joins the world, draws the avatars, the HUD, the word box and the sound |
| `client/render.js`, `client/light.js`, `client/mesh.js`, `client/layers.js` | The WebGL2 renderer, shadows, geometry and the texture layer numbers |
| `client/textures.js` | Generates the eight 256 x 256 surface textures for the texture array in a worker |
| `client/textures.webp` | Fallback atlas with the same eight surfaces stacked in a 256 x 2048 image |
| `client/stone.webp` | The 128 x 128 stone tile behind the clock slab, the ward tile, the word box and the dash button |
| `client/audio.js`, `client/sounds/` | The sound player and the sound set |
| `src/dungeon.ts` | The rules, words, the Warden's brain, scoring and the ending |
| `src/nav.ts` | Grid paths and line of sight |
| `src/boards.ts` | The leaderboard and what a won match adds to it |
| `run-preview.js`, `preview.js`, `preview-sdk.js` | Compiler and local host adapter for `npm run preview` |
| `server.ts` | Connects, makes the prompt pools, hosts the mode and sets up the leaderboard |
