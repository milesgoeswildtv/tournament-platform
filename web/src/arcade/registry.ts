import type { ArcadeGameId } from '@shared/arcade/catalog';
import { MeltdownClient, MeltdownScore } from './Meltdown';

export const arcadeClients = {
  meltdown: { Game: MeltdownClient, Score: MeltdownScore },
} satisfies Record<ArcadeGameId, unknown>;
