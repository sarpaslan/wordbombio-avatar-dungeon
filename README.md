# Avatar Dungeon

A horror party game for Word Bomb. Everyone walks a dark dungeon as their own Word Bomb avatar. Light the beacons with words, open the gate and get out before the Warden (Word Bomb's Haunted House monster) catches you.

Every match makes a new dungeon. Torches light parts of it; the rest is dark. You carry a small light, and other players show as small lights.

The screen shows only a few things. At the top: the clock, one socket per beacon (lit sockets turn blue) and the gate (its bars lift when it opens). Beacon and cage letters float over the beacon and the cage door, and glow brighter when you're close enough for your word to count. At the bottom: the ward letters next to a blue ring, and the dash button. A word you say shows as tiles for a moment: blue if it counted, red if it didn't. Short messages show in the middle for your own events (Run, Caught, Escaped, Gate open) and under the clock for others (Mara caught).

<img src="docs/gate.webp" width="480" alt="The cage gate in torchlight">

*All five beacons lit: the gate is open. Get out.*

<img src="docs/phone.webp" width="240" alt="Six players in the first room on a phone">

*Six players start together in the torch-lit first room.*

## How it plays

1. **Spread out.** The match starts in the first room. The Warden sleeps for 12 seconds. From 9 players there are two Wardens, from 19 three, each starting in its own room.
2. **Light the beacons.** Stand next to a beacon and say words that contain its letters (`TR` takes `TRAP`, `STRONG`, `ASTRAY`...). Each beacon needs a few words, from anyone. The Warden hears every word and comes to check.
3. **Run.** The Warden sees you from far in torch or beacon light, from close in the dark, and from further while you type a word. Hide behind a pillar or a corner, or say the **ward** word to stun it for 4 seconds (once every 20 seconds).
4. **The cage.** Caught players go to the cage. A player at the cage door who says a word with the cage letters opens it for a few seconds. If you're inside when it shuts, you're locked in too.
5. **Escape.** When every beacon is lit, the gate in the north wall opens and the Warden speeds up. Walk out through the gate.
6. **Lights out.** Sometimes the torches go dark for a few seconds.
7. **Watch.** Once you're out, or while you spectate, the camera follows a player still inside. Tab or the eye button in the bar picks the next one.

The match ends when nobody is free inside (everyone escaped or caged) or time runs out. After two and a half seconds Word Bomb shows the results: players who escaped rank first, then by points. If nobody escaped, everyone loses.

Points: a beacon word 10 plus its letters, lighting a beacon 20, opening the cage 30 per prisoner, stunning the Warden 15, escaping 60, getting caught -15.

## Controls

- WASD or the arrow keys walk. Enter opens the word box, Enter again says the word and closes the box, Escape closes it. Space dashes a few steps (once every 8 seconds; an orange ring fills around the dash button while it recharges). Tab watches the next player once you're out.
- On a phone: drag anywhere to walk, tap **Say a word** to type. The view moves up so you stay visible over the keyboard. The dash button is in the bottom right corner.
- The bar under the game has How to play, and the eye button while you watch.

## Host options

| Option | Values |
|---|---|
| Match length | 3 to 10 minutes (6) |
| Warden | Calm, Normal, Relentless |
| Prompts | Easy, Normal, Hard |

The dungeon grows with the room: 4 by 5 rooms and 3 beacons for up to 3 players, 5 by 6 and 4 to 5 beacons up to 8, 6 by 7 and 6 beacons for more.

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

`npm run dev` uploads `client/` again on every save. `npm run preview` opens the client on http://127.0.0.1:8790/ with a stand-in room (no avatars and no match there, so you walk the lobby alone).

## Test it

```sh
npm test
npm run typecheck
```

The tests run whole matches on `@wordbombio/sdk/testing` with a manual clock: words light every beacon and the gate opens, the Warden catches a player and a friend's word frees them, a ward stuns it, refused words, losing to the Warden or the clock, a new dungeon each match, big rooms getting two and three Wardens that split up, and shut doors holding on the process and on a lagged player's own screen. Every generated dungeon is checked for a way from the spawn to each beacon, each lair and the gate, and a shut cage. The Warden is soaked in 40 dungeons and has to find and cage players hiding in rooms in each.

## How it's built

- **The world** (`client/world.js`) has three kinds: `explorer` (your avatar, moved on your screen at once), `warden` (no owner; its `tick` walks toward a target the process picks) and `door` (the gate and the cage door, open or shut, drawn sliding up and down). Doors are solids only while shut: the process keeps a `shut` mask in every walker's own fields, so shared code never looks other entities up.
- **The Wardens' brains** (`src/dungeon.ts`, `src/nav.ts`) run in the process ten times a second, one per Warden: what it sees (line of sight on a grid, light and distance), what it heard (a noise goes to the nearest Warden that isn't chasing), where to patrol (away from the other Wardens' beats), and a grid path to its target. When the target stands where the grid can't reach, it walks to the closest reachable cell and then straight at them; if it still can't get closer for 2.5 seconds it ignores that player for 6. It catches whoever it touches while chasing, and leaves players inside the cage cell alone.
- **The cage** shuts by the door line: whoever is on the inside is caught, whoever is in the doorway is moved clear to their side, and a Warden inside is put out past the door. A player who leaves to spectate comes back where their status says (in the cage, in the courtyard, or where they left), and a match with nobody playing ends after 5 seconds. Spawn spots sit on a clear grid in the first room, a body width apart.
- **The dungeon** (`client/level.js`) is generated from a seed: a maze of rooms with loops, wide halls with pillars, a cage room behind bars, a lair, beacons spread far apart, torches, carts, crates, barrels, barricades and coffins. It goes to every player once as `world.data`.
- **Drawing** (`client/render.js`) takes four passes and about ten draw calls: a light map in world space, where each torch, beacon and lantern is a shadow-casting polygon (`client/light.js`, rebuilt only when a beacon lights for the fixed lights); the scene and the avatars into an offscreen target; and one full-screen pass that reads depth, finds each pixel's place in the world and lights it from the light map, so avatars sink into the same darkness. Each Warden is a Word Bomb avatar in the `monster` costume (`avatars.add(id, "", "", { costume: "monster" })`), slumped while it sleeps, lurching on patrol and in the chase, dazed when stunned, lunging and laughing as it catches; a small red light at it keeps its eyes readable in the dark. The surface textures come from one image, `client/textures.webp`, loaded once into a texture array; the screen pieces use the same stone (`client/stone.webp`). Walls, pillars, bars and closed doors between the camera and you drop low so you never lose your avatar. Each piece (a 1.2 m wall block, a pillar, one bar) carries its own center as a vertex attribute and drops as a whole, so nothing ends up slanted, and a torch sinks out of sight with the block it hangs on. Every torch hangs from an iron bracket on a wall face the camera sees, and carts point their handles into the room (`test/placement.test.ts` checks both across 900 dungeons).
- **Sound** (`client/audio.js`) plays the files in `client/sounds/` through Web Audio, scaled by `wb.volume` and started by the first key or tap in the frame, and Word Bomb's own Haunted House sounds (roar, growl, heartbeat, laugh, scream) through `wb.playSound`. Exploring plays Word Bomb's own Dungeon mode drone through `wb.playLoop`; a chase or the open gate lays the game's sparse string-and-drum `music_hunt` over it, and both stop with the match. Each loop file holds one period with a quarter second of its own wrap-around on both ends, and plays between `loopStart` and `loopEnd`, so an mp3's edges never click. `client/sounds/SOURCES.json` lists every file's recordings, loudness and loop check.

## Files

| File | What it does |
|---|---|
| `client/world.js` | The world definition both halves load |
| `client/level.js` | Builds a dungeon from a seed |
| `client/main.js` | Joins the world, draws the avatars, the HUD, the word box and the sound |
| `client/render.js`, `client/light.js`, `client/mesh.js`, `client/layers.js` | The WebGL2 renderer, shadows, geometry and the texture layer numbers |
| `client/textures.webp` | The eight 256 x 256 surface textures (floor, brick, wood, iron, wall top, cloth, stone, cobble) stacked in one 256 x 2048 image, loaded once into a texture array |
| `client/stone.webp` | The 128 x 128 stone tile behind the clock slab, the ward tile, the word box and the dash button |
| `client/audio.js`, `client/sounds/` | The sound player and the sound set |
| `src/dungeon.ts` | The rules, words, the Warden's brain, scoring and the ending |
| `src/nav.ts` | Grid paths and line of sight |
| `preview.js` | The host file for `npm run preview` |
| `server.ts` | Connects, makes the prompt pools and hosts the mode |
