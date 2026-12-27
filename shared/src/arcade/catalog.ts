import { GAME_META_DATA } from '../games/meta';
import { GAME_IDS, type GameId } from '../types';

export const formats = {
  duel: { title: '1V1', competitors: 2, saboteurs: 0 },
  ffa: { title: 'FREE 4 ALL', competitors: 4, saboteurs: 0 },
  sabotage: { title: 'SABØTAGE', competitors: 6, saboteurs: 4 },
} as const;

export type CategoryId = keyof typeof formats;

export const matchmaking = {
  public: 'Find players',
  private: 'Invite friends',
  practice: 'Play against bots',
  callout: 'CALLØUT',
} as const;

export type Matchmaking = keyof typeof matchmaking;

export interface GameDefinition {
  id: string;
  title: string;
  /** Retained for consumers of the original single-format MELTDØWN catalog entry. */
  category?: CategoryId;
  categories: readonly CategoryId[];
  description: string;
  tagline: string;
  artwork: GameId | 'reactor';
  assets: readonly string[];
  controls: readonly string[];
  objectives: string;
  tieRule: string;
  rules: readonly string[];
  progression: string;
  participants: { min: number; max: number; competitors?: number; saboteurs: number };
  matchmaking: readonly Matchmaking[];
  bots: boolean;
  configuration: {
    id: string;
    durationSeconds: number;
    roundSeconds?: number;
    revealSeconds?: number;
    schema: { type: 'object'; additionalProperties: boolean; properties: Record<string, unknown> };
  };
  resultSchema: { id: string; required: readonly string[]; properties: Record<string, unknown> };
  status: 'released' | 'development';
}

const arcadeControls: Record<GameId, readonly string[]> = {
  'guess-color': ['Select a color can.'],
  'zero-hour': ['Enter an integer from 0 to 100, then lock it in.'],
  'high-low': ['Keep your private number or reroll once. Select HIGH or LOW.'],
  decode: ['Type your phrase and submit one guess per round.'],
  'suited-up': ['Select one of the four suits.'],
  'pressure-cooker': ['Tap CASH OUT while the multiplier climbs.'],
  speedrun: ['Read the prompt, then type or select your answer and submit.'],
  flood: ['Select a platform before the tide turns.'],
  'wrong-way': ['Select an open route at the junction.'],
};

function competitiveGame(id: GameId): GameDefinition & { id: GameId } {
  const meta = GAME_META_DATA[id];
  const bots = id !== 'decode' && id !== 'speedrun';
  const roundSeconds = 20;
  const revealSeconds = 4;
  return {
    id, title: meta.name, tagline: meta.tagline, description: meta.description,
    categories: ['duel', 'ffa'], artwork: id, assets: [], controls: arcadeControls[id],
    objectives: meta.winRule, tieRule: meta.tieRule, rules: meta.instructions,
    progression: 'Completed competitive matches count toward your game record. Practice matches have separate results.',
    participants: { min: 2, max: 4, saboteurs: 0 },
    matchmaking: bots ? ['public', 'private', 'practice', 'callout'] : ['public', 'private', 'callout'],
    bots, status: 'released',
    configuration: {
      id: id + '.config.v1',
      durationSeconds: meta.maxRounds * (roundSeconds + revealSeconds),
      roundSeconds, revealSeconds,
      schema: { type: 'object', additionalProperties: false, properties: {} },
    },
    resultSchema: {
      id: 'arcade.rounds.result.v1',
      required: ['gameId', 'schema', 'ranking', 'winners', 'rounds', 'metrics', 'summary'],
      properties: {
        gameId: { const: id }, schema: { const: 'arcade.rounds.result.v1' },
        ranking: { type: 'array', items: { type: 'string' } },
        winners: { type: 'array', items: { type: 'string' } },
        rounds: { type: 'integer', minimum: 1, maximum: meta.maxRounds },
        metrics: { type: 'object' }, summary: { type: 'string' },
      },
    },
  };
}

const tournamentGames = Object.fromEntries(GAME_IDS.map(id => [id, competitiveGame(id)])) as Record<GameId, GameDefinition & { id: GameId }>;

export const gameCatalog = {
  ...tournamentGames,
  meltdown: {
    id: 'meltdown',
    title: 'MELTDØWN',
    category: 'sabotage',
    categories: ['sabotage'],
    tagline: 'Hold the reactor together.',
    artwork: 'reactor',
    assets: ['/art/arenas.webp'],
    controls: ['Power · Set reactor output.', 'Coolant · Set the cooling mode.', 'Systems · Repair integrity, clear faults, or purge interference.', 'Saboteurs · Drop coolant or interfere with the opposing reactor.'],
    objectives: 'Avoid reactor failure and generate more energy than the opposing team.',
    tieRule: 'At time, equal energy is broken by remaining integrity. If both reactors fail together, compare energy. An unresolved tie is a draw.',
    rules: ['Three competitors operate each reactor. Four saboteurs privately support one team, two per side.', 'Heat above 80 damages integrity. Coolant depletion disables emergency cooling.', 'Each saboteur has three interventions with a shared cooldown. Systems can purge an incoming interference.'],
    progression: 'Competitive matches count toward the records for your game and role. Practice matches have separate results.',
    description: 'Run an unstable reactor with your team. Generate the most energy and keep it intact.',
    participants: { min: 10, max: 10, competitors: 6, saboteurs: 4 },
    matchmaking: ['public', 'private', 'practice', 'callout'],
    bots: true,
    configuration: {
      id: 'meltdown.config.v1',
      durationSeconds: 300,
      schema: { type: 'object', additionalProperties: false, properties: {} },
    },
    resultSchema: {
      id: 'meltdown.result.v1',
      required: ['gameId', 'schema', 'winner', 'reason', 'reactors'],
      properties: {
        gameId: { const: 'meltdown' },
        schema: { const: 'meltdown.result.v1' },
        winner: { enum: ['carmine', 'ice', null] },
        reason: { enum: ['meltdown', 'double-meltdown', 'energy', 'integrity', 'draw'] },
        reactors: {
          type: 'object',
          required: ['carmine', 'ice'],
          additionalProperties: {
            type: 'object',
            required: ['energy', 'integrity'],
            properties: {
              energy: { type: 'integer', minimum: 0 },
              integrity: { type: 'number', minimum: 0, maximum: 100 },
            },
          },
        },
      },
    },
    status: 'released',
  },
} as const satisfies Record<string, GameDefinition>;

export type ArcadeGameId = keyof typeof gameCatalog;
export const gamesFor = (category: CategoryId, mode?: Matchmaking) =>
  Object.values(gameCatalog).filter((game: GameDefinition) =>
    game.status === 'released' && game.categories.includes(category)
    && (!mode || (game.matchmaking.includes(mode) && (mode !== 'practice' || game.bots))));

export function isArcadeGame(value: unknown): value is ArcadeGameId {
  return typeof value === 'string' && Object.hasOwn(gameCatalog, value);
}

export const teamTitles = { carmine: 'CARMINE', ice: 'ICE' } as const;
export type TeamId = keyof typeof teamTitles;
export const teams = ['carmine', 'ice'] as const;
export const stations = ['power', 'coolant', 'systems'] as const;
export type Station = typeof stations[number];
export type Role = Station | 'competitor' | 'saboteur';

export interface SeatDefinition { id: string; role: Role; team?: TeamId; label: string }

export function seatsFor(category: CategoryId): SeatDefinition[] {
  const format = formats[category];
  if (category !== 'sabotage') {
    return Array.from({ length: format.competitors }, (_, i) => ({ id: `competitor-${i + 1}`, role: 'competitor', label: `Competitor ${i + 1}` }));
  }
  return [
    ...teams.flatMap(team => stations.map(role => ({ id: `${team}-${role}`, role, team, label: role.toUpperCase() }))),
    ...Array.from({ length: format.saboteurs }, (_, i) => ({ id: `saboteur-${i + 1}`, role: 'saboteur' as const, label: `Saboteur ${i + 1}` })),
  ];
}

export function isCategory(value: unknown): value is CategoryId {
  return typeof value === 'string' && Object.hasOwn(formats, value);
}

export function isMatchmaking(value: unknown): value is Matchmaking {
  return typeof value === 'string' && Object.hasOwn(matchmaking, value);
}
