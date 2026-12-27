import { gameCatalog, type ArcadeGameId } from '../../../shared/src/arcade/catalog';
import type { ArcadeGameResult, ArcadeGameView, MatchParticipant } from '../../../shared/src/arcade/protocol';
import * as meltdown from './meltdown';

interface Module<State, View extends ArcadeGameView, Result extends ArcadeGameResult> {
  initialize(): State;
  step(state: State): Result | null;
  view(state: State, participant: MatchParticipant): View;
  act(state: State, participant: MatchParticipant, action: string): string | null;
  botAction(view: View, participant: MatchParticipant): string | undefined;
  winners(result: Result, roster: MatchParticipant[]): string[];
}

interface ServerGame {
  initialize(): unknown;
  advance(state: unknown, roster: MatchParticipant[]): { result: ArcadeGameResult; winners: string[] } | null;
  view(state: unknown, participant: MatchParticipant): ArcadeGameView;
  act(state: unknown, participant: MatchParticipant, action: string): string | null;
  playBot(state: unknown, participant: MatchParticipant): void;
}

// The registry selects the module that created the checkpoint. Game-specific state
// stays opaque to the room itself, including when it wakes from durable storage.
function register<State, View extends ArcadeGameView, Result extends ArcadeGameResult>(
  module: Module<State, View, Result>,
): ServerGame {
  return {
    initialize: () => module.initialize(),
    view: (state, participant) => module.view(state as State, participant),
    act: (state, participant, action) => module.act(state as State, participant, action),
    playBot(state, participant) {
      const intent = module.botAction(module.view(state as State, participant), participant);
      if (intent) module.act(state as State, participant, intent);
    },
    advance(state, roster) {
      const result = module.step(state as State);
      return result ? { result, winners: module.winners(result, roster) } : null;
    },
  };
}

export const serverGames = {
  [gameCatalog.meltdown.id]: register(meltdown),
} satisfies Record<ArcadeGameId, ServerGame>;
