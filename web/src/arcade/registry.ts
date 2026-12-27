import type { ArcadeGameId } from '@shared/arcade/catalog';
import { GAME_IDS, type GameId } from '@shared/client';
import { MeltdownClient, MeltdownScore } from './Meltdown';
import { RoundClient, RoundScore } from './RoundClient';

const roundClient = { Game: RoundClient, Score: RoundScore };
const roundClients = Object.fromEntries(GAME_IDS.map(id => [id, roundClient])) as Record<GameId, typeof roundClient>;

export const arcadeClients = {
  ...roundClients,
  meltdown: { Game: MeltdownClient, Score: MeltdownScore },
} satisfies Record<ArcadeGameId, unknown>;
