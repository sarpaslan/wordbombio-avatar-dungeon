import type { WorldDef } from "@wordbombio/sdk/world";
import type { Level, LevelKey } from "./level.js";

export type { Level, LevelKey };

export declare const DASH_SPEED: number;
export declare const DASH_TICKS: number;
export declare const DASH_COOLDOWN: number;
export declare const FREE: 0;
export declare const CAGED: 1;
export declare const ESCAPED: 2;
export declare const ASLEEP: 0;
export declare const PATROL: 1;
export declare const HUNT: 2;
export declare const CHASE: 3;
export declare const STUNNED: 4;
export declare const FEAST: 5;

declare const def: WorldDef<LevelKey>;
export default def;
