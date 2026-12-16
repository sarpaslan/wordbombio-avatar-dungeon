import type { Level } from "./level.js";
export declare const FLOORS: string[];
export declare const RANKS: number[];
export declare const TRAP_RADIUS: number;
export declare const LOCK_WORDS: number;
export interface Site { x: number; z: number; offset: number }
export declare function rank(xp: number): number;
export declare function unspent(p: { xp: number; fleet: number; frost: number; shell: number }): number;
export declare function trapsFor(level: Level, floor: number): Site[];
export declare function pulse(t: number, site: Site, floor: number): number;
