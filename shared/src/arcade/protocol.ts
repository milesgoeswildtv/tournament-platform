import type { ArcadeGameId, CategoryId, Matchmaking, SeatDefinition, TeamId } from './catalog';
import type { MeltdownResult, MeltdownView, ResultPlayer } from './meltdown';

export type LobbyPhase = 'created' | 'waiting' | 'ready' | 'loading' | 'playing' | 'completed' | 'results' | 'closed';
export interface ArcadePlayer { id: string; name: string; tag: string }
export interface LobbySeat extends SeatDefinition {
  player: (ArcadePlayer & { bot: boolean; ready: boolean; connected: boolean; left: boolean }) | null;
}
export interface LobbySummary {
  id: string;
  category: CategoryId;
  pool: ArcadeGameId[];
  mode: Matchmaking;
  phase: LobbyPhase;
  occupied: number;
  capacity: number;
}
// Game modules contribute their own discriminated view/result types here.
export type ArcadeGameView = MeltdownView;
export type ArcadeGameResult = MeltdownResult;
export interface MatchParticipant extends SeatDefinition { seat: string; allegiance?: TeamId }
export interface ArcadeRank { name: string; tag: string; played: number; wins: number }
export interface ArcadeRecord { category: CategoryId; role: SeatDefinition['role']; played: number; wins: number }

export interface ArcadeResult {
  id: string;
  endedAt: number;
  practice: boolean;
  game: ArcadeGameResult;
  outcome: 'decisive' | 'draw';
  players: ResultPlayer[];
}
export interface LobbyView extends LobbySummary {
  host: string;
  me: string;
  seats: LobbySeat[];
  code?: string;
  loadingSeconds?: number;
  game?: ArcadeGameView;
  matchId?: string;
  result?: ArcadeResult;
  reason?: string;
  chat: { id: number; name: string; text: string; team: TeamId }[];
}
export interface IncomingCallout { roomId: string; host: string; category: CategoryId; pool: ArcadeGameId[] }

export type LobbyCommand =
  | { type: 'seat'; seat: string }
  | { type: 'ready'; ready: boolean }
  | { type: 'pool'; pool: string[] }
  | { type: 'start' | 'rematch' | 'leave' | 'cancel' }
  | { type: 'action'; action: string; matchId: string }
  | { type: 'chat'; text: string }
  | { type: 'callout'; playerTag: string };
