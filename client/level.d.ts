import type { Bounds } from "@wordbombio/avatar-toolkit/move";

export interface Rect {
  x: number;
  z: number;
  w: number;
  h: number;
}

export interface Round {
  x: number;
  z: number;
  r: number;
}

export interface Door extends Rect {
  n: number;
  kind: "gate" | "cage";
}

export interface Torch {
  x: number;
  z: number;
  nx: number;
  nz: number;
}

export interface Prop {
  t: "crate" | "barrel" | "cart" | "barricade" | "coffin";
  x: number;
  z: number;
  a?: number;
  f?: number;
}

export interface LevelKey {
  floor?: number;
  seed: number;
  players: number;
  id: number;
}

export interface Level {
  floor: number;
  v: number;
  seed: number;
  players: number;
  cols: number;
  rows: number;
  cell: number;
  x0: number;
  z0: number;
  bounds: Bounds;
  solids: (Rect | Round)[];
  occ: number;
  walls: number;
  bars: Rect[];
  doors: Door[];
  doorSolids: Rect[][];
  fence: Rect[];
  beacons: { x: number; z: number }[];
  torches: Torch[];
  props: Prop[];
  routes: number[][];
  kinds: string[];
  spawn: { x: number; z: number };
  lairs: { x: number; z: number }[];
  cage: { x: number; z: number; c: number; r: number; door: { x: number; z: number; ox: number; oz: number } };
  exit: { x: number; z: number; line: number };
  court: { x0: number; x1: number; z0: number; z1: number };
}

export declare const CELL: number;
export declare const WALL: number;
export declare const WALL_H: number;
export declare const DOOR: number;
export declare const BAR: number;
export declare const RADIUS: number;
export declare const SPEED: number;
export declare const WARDEN_R: number;
export declare const COURT_W: number;
export declare const COURT_D: number;
export declare const BEACON_REACH: number;
export declare const CAGE_REACH: number;
export declare const WARD_REACH: number;
export declare const BAR_GAP: number;
export declare const GATE: number;
export declare const CAGE_DOOR: number;

export declare function random(seed: number): () => number;
export declare function gridFor(players: number): { cols: number; rows: number };
export declare function beaconsFor(players: number): { count: number; need: number };
export declare function wardensFor(players: number): number;
export declare function makeLevel(options: { seed: number; players: number; id?: number; floor?: number }): Level;
export declare function levelOf(data: LevelKey | undefined): Level | undefined;
export declare function footprint(prop: Prop): { x0: number; x1: number; z0: number; z1: number };
export declare function cellOf(level: Level, x: number, z: number): number;
export declare function inCage(level: Level, x: number, z: number): boolean;
