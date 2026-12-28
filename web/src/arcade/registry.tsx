import type { ReactNode } from 'react';
import { teamTitles, type ArcadeGameId, type TeamId } from '@shared/arcade/catalog';
import type { ArcadeGameView, ArcadeResult, LobbyView } from '@shared/arcade/protocol';
import { GAME_IDS, type GameId } from '@shared/client';
import { MeltdownClient, MeltdownScore } from './Meltdown';
import { RoundClient, RoundScore } from './RoundClient';

interface GameplayProps {
  game: ArcadeGameView;
  room: LobbyView;
  disabled: boolean;
  act(action: unknown): void;
  chat(text: string): Promise<boolean>;
}

interface ClientGame {
  Game(props: GameplayProps): ReactNode;
  Score(props: { result: ArcadeResult }): ReactNode;
  describe(result: ArcadeResult): { title: string; summary: string; team?: TeamId };
}

const roundClient: ClientGame = {
  Game({ game, ...room }) { return game.gameId !== 'meltdown' && <RoundClient game={game} {...room} />; },
  Score({ result: { game, players } }) { return game.gameId !== 'meltdown' && <RoundScore score={game} players={players} />; },
  describe({ game, players }) {
    if (game.gameId === 'meltdown') return { title: 'Match results', summary: '' };
    const name = players.find(player => player.seat === game.winners[0])?.name;
    const title = game.winners.length > 1 ? 'SHARED VICTORY' : name ? name + ' WINS' : 'DRAW';
    return { title, summary: game.summary };
  },
};

const ending = {
  meltdown: 'One reactor failed',
  'double-meltdown': 'Both reactors failed · Energy tiebreak',
  energy: 'Decided by generated energy',
  integrity: 'Decided by remaining integrity',
  draw: 'Equal finish',
};

const reactorClient: ClientGame = {
  Game({ game, ...room }) { return game.gameId === 'meltdown' && <MeltdownClient game={game} {...room} />; },
  Score({ result: { game } }) { return game.gameId === 'meltdown' && <MeltdownScore score={game} />; },
  describe({ game }) {
    if (game.gameId !== 'meltdown') return { title: 'Match results', summary: '' };
    return {
      title: game.winner ? teamTitles[game.winner] + ' WINS' : 'DRAW',
      summary: ending[game.reason],
      team: game.winner ?? undefined,
    };
  },
};

const roundClients = Object.fromEntries(GAME_IDS.map(id => [id, roundClient])) as Record<GameId, ClientGame>;

export const arcadeClients = {
  ...roundClients,
  meltdown: reactorClient,
} satisfies Record<ArcadeGameId, ClientGame>;
