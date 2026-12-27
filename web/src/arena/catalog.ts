export const categories = [
  { id: 'duel', title: '1V1', players: '2 competitors', description: 'Head to head.', competitorSeats: 2, saboteurSeats: 0 },
  { id: 'ffa', title: 'FREE 4 ALL', players: '4 competitors', description: 'Every player for themselves.', competitorSeats: 4, saboteurSeats: 0 },
  { id: 'sabotage', title: 'SABØTAGE', players: '6 competitors + 4 saboteurs', description: 'Two teams. Hidden allegiances.', competitorSeats: 6, saboteurSeats: 4 },
] as const;

export type Category = (typeof categories)[number];

export const accessPaths = [
  { id: 'quick', title: 'Quick Play', description: 'Find opponents' },
  { id: 'ranked', title: 'Ranked', description: 'Play for your record' },
  { id: 'private', title: 'Private', description: 'Invite your crew' },
  { id: 'practice', title: 'Practice', description: 'Learn the game' },
] as const;

export const teamNames = { carmine: 'Carmine', ice: 'Ice' } as const;
export type Team = keyof typeof teamNames;
