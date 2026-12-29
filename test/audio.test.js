import { test } from "node:test";
import assert from "node:assert/strict";
import { Sound } from "../client/audio.js";

function page({ volume, musicVolume, masterVolume }) {
  const heard = new Map();
  const loaded = [];
  const drone = new Set();
  const levels = [];
  const param = () => ({ value: 0, setTargetAtTime(v) { this.value = v; } });
  class Context {
    state = "running";
    currentTime = 0;
    destination = { levels };
    addEventListener() {}
    createGain() {
      const node = { gain: param(), connect: (to) => (to.levels?.push(node.gain), to) };
      return node;
    }
    decodeAudioData = async () => ({ duration: 50 });
    createBufferSource() {
      return { connect: (to) => to, start() {} };
    }
  }
  const on = (name, fn) => heard.set(name, fn);
  globalThis.window = { AudioContext: Context };
  globalThis.document = { hidden: false, addEventListener() {} };
  globalThis.addEventListener = on;
  globalThis.fetch = async (url) => (loaded.push(url), { ok: true, arrayBuffer: async () => new ArrayBuffer(0) });
  const wb = { volume, musicVolume, masterVolume, started: true, on, playLoop: (name) => drone.add(name), stopLoop: (name) => drone.delete(name) };
  const sound = new Sound(wb);
  const [effects, music] = levels;
  return { wb, sound, loaded, drone, tap: () => heard.get("pointerdown")(), change: (to) => { Object.assign(wb, to); heard.get("volume")(); }, now: () => [effects.value, music.value] };
}

test("the music starts at Word Bomb's Music level, and the Music button decides from its first use", () => {
  const t = page({ volume: 0.4, musicVolume: 0, masterVolume: 0.8 });
  t.tap();
  t.sound.music("hunt");
  assert.equal(t.sound.singing, false);
  assert.ok(t.loaded.length && !t.loaded.includes("sounds/music_hunt.mp3"));
  t.sound.sing(true);
  assert.equal(t.sound.singing, true);
  assert.deepEqual(t.now(), [0.4, 0.8]);
  assert.equal(t.loaded.filter((url) => url === "sounds/music_hunt.mp3").length, 1);
  t.change({ musicVolume: 0.2, masterVolume: 0.5 });
  assert.deepEqual(t.now(), [0.4, 0.5]);
  t.sound.sing(false);
  assert.deepEqual(t.now(), [0.4, 0]);
  assert.equal(t.drone.size, 0);
  t.sound.sing(true);
  assert.deepEqual(t.now(), [0.4, 0.2]);
  assert.equal(t.drone.size, 1);
});

test("the Music button pressed while Word Bomb is muted starts the music at its Music level when the sound is back", () => {
  const t = page({ volume: 0, musicVolume: 0, masterVolume: 0 });
  t.tap();
  t.sound.music("hunt");
  t.sound.sing(true);
  assert.equal(t.sound.singing, true);
  t.change({ volume: 0.4, musicVolume: 0.2, masterVolume: 0.8 });
  assert.deepEqual(t.now(), [0.4, 0.2]);
  t.change({ musicVolume: 0, masterVolume: 0.4 });
  assert.deepEqual(t.now(), [0.4, 0.1]);
  t.change({ volume: 0, masterVolume: 0 });
  t.sound.sing(false);
  t.change({ volume: 0.4, musicVolume: 0.2, masterVolume: 0.8 });
  assert.equal(t.sound.singing, false);
  assert.deepEqual(t.now(), [0.4, 0]);
});

test("with the effects at 0 only the music loads and plays", () => {
  const t = page({ volume: 0, musicVolume: 0.6, masterVolume: 1 });
  t.tap();
  assert.deepEqual(t.loaded, ["sounds/music_hunt.mp3"]);
  assert.deepEqual(t.now(), [0, 0.6]);
  t.change({ volume: 0.3 });
  assert.equal(new Set(t.loaded).size, t.loaded.length);
  assert.ok(t.loaded.length > 15);
});
