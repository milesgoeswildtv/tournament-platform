import type { RoomView } from '../room';
import type { GameId } from '../types';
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
export interface RoundGameView {
  gameId: GameId;
  phase: 'round' | 'reveal';
  stage: NonNullable<RoomView['stage']>;
  me: NonNullable<RoomView['me']>;
  phaseEndsAt: number;
  serverNow: number;
}
export interface RoundGameResult {
  gameId: GameId;
  schema: 'arcade.rounds.result.v1';
  rounds: number;
  ranking: string[];
  winners: string[];
  metrics: Record<string, Record<string, number>>;
  summary: string;
}
export type ArcadeGameView = MeltdownView | RoundGameView;
export type ArcadeGameResult = MeltdownResult | RoundGameResult;
export interface MatchParticipant extends SeatDefinition { seat: string; allegiance?: TeamId }
export interface ArcadeRank { name: string; tag: string; played: number; wins: number }
export interface ArcadeRecord { category: CategoryId; role: SeatDefinition['role']; played: number; wins: number }

export interface ArcadeGameRecord extends ArcadeRecord { gameId: ArcadeGameId }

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
  preparation?: { loaded: number; required: number; me: boolean };
  game?: ArcadeGameView;
  matchId?: string;
  selectedGame?: ArcadeGameId;
  result?: ArcadeResult;
  reason?: string;
  chat: { id: number; name: string; text: string; team: TeamId }[];
}
export interface IncomingCallout { roomId: string; host: string; category: CategoryId; pool: ArcadeGameId[] }

export type LobbyCommand =
  | { type: 'seat'; seat: string }
  | { type: 'ready'; ready: boolean }
  | { type: 'pool'; pool: string[] }
  | { type: 'start'; synchronize?: boolean }
  | { type: 'rematch' | 'leave' | 'cancel' }
  | { type: 'prepared'; matchId: string }
  | { type: 'action'; action: unknown; matchId: string }
  | { type: 'chat'; text: string }
  | { type: 'callout'; playerTag: string };
