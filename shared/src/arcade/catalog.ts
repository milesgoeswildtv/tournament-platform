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

interface GameDefinition {
  id: string;
  title: string;
  category: CategoryId;
  description: string;
  participants: { min: number; max: number; competitors: number; saboteurs: number };
  matchmaking: readonly Matchmaking[];
  bots: boolean;
  configuration: {
    id: string;
    durationSeconds: number;
    schema: { type: 'object'; additionalProperties: boolean; properties: Record<string, unknown> };
  };
  resultSchema: { id: string; required: readonly string[]; properties: Record<string, unknown> };
  status: 'released' | 'development';
}

export const gameCatalog = {
  meltdown: {
    id: 'meltdown',
    title: 'MELTDØWN',
    category: 'sabotage',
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
export const gamesFor = (category: CategoryId) =>
  Object.values(gameCatalog).filter((game: GameDefinition) => game.category === category && game.status === 'released');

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
