import { gameCatalog, type ArcadeGameId } from '../../../shared/src/arcade/catalog';
import type { ArcadeGameResult, ArcadeGameView, MatchParticipant } from '../../../shared/src/arcade/protocol';
import { GAME_IDS, type GameId } from '../../../shared/src/types';
import * as meltdown from './meltdown';
import { roundGame } from './roundGame';

export interface Initialization {
  startedAt: number;
  scale: number;
  roster: MatchParticipant[];
  bots: string[];
}

export interface FinishedGame { result: ArcadeGameResult; winners: string[] }

export interface ServerGame {
  initialize(context: Initialization): unknown;
  advance(state: unknown, roster: MatchParticipant[], now: number): FinishedGame | null;
  view(state: unknown, participant: MatchParticipant, now: number): ArcadeGameView;
  act(state: unknown, participant: MatchParticipant, action: unknown, now: number): string | null;
  // Fixed-step games use the room clock. Deadline-based games can also ask for
  // a wakeup between ticks, e.g. a cash-out cutoff measured in milliseconds.
  nextDeadline?(state: unknown): number;
  playBot?(state: unknown, participant: MatchParticipant): void;
}

const rounds = Object.fromEntries(GAME_IDS.map(id => [id, roundGame(id)])) as Record<GameId, ServerGame>;
type ReactorState = ReturnType<typeof meltdown.initialize>;

export const serverGames: Record<ArcadeGameId, ServerGame> = {
  ...rounds,
  [gameCatalog.meltdown.id]: {
    initialize: () => meltdown.initialize(),
    view: (state, participant) => meltdown.view(state as ReactorState, participant),
    act: (state, participant, action) => typeof action === 'string'
      ? meltdown.act(state as ReactorState, participant, action) : 'Choose an available reactor action.',
    playBot(state, participant) {
      const intent = meltdown.botAction(meltdown.view(state as ReactorState, participant), participant);
      if (intent) meltdown.act(state as ReactorState, participant, intent);
    },
    advance(state, roster) {
      const result = meltdown.step(state as ReactorState);
      return result ? { result, winners: meltdown.winners(result, roster) } : null;
    },
  },
};
