import type { BoardDef, Boards, HostedPlayer } from "@wordbombio/sdk";

export type Journey = "sprint" | "expedition";

const ESCAPES = "escapes";

export const boards: BoardDef[] = [
  {
    id: ESCAPES,
    name: "Total escapes",
    format: "number",
    order: "desc",
    keep: "sum",
    period: "all",
    variants: [
      { id: "sprint", name: "Sprint" },
      { id: "expedition", name: "Expedition" },
    ],
  },
];

export const countEscapes = (api: Pick<Boards, "submit">) => (players: HostedPlayer[], journey: Journey): void => {
  for (const player of players) void api.submit(ESCAPES, player, 1, { variant: journey });
};
