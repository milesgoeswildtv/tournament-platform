import { gameCatalog } from '../../../shared/src/arcade/catalog';
import type { RoundGameResult, RoundGameView } from '../../../shared/src/arcade/protocol';
import { asRecord, getGame, type BaseState, type GameCtx, type RoundResult } from '../../../shared/src/games';
import { COLORS, SUITS } from '../../../shared/src/games/meta';
import { ERROR_TEXT } from '../../../shared/src/protocol';
import { pick, secureRng } from '../../../shared/src/rng';
import type { GameId } from '../../../shared/src/types';
import type { Initialization, ServerGame } from './registry';

interface RoundMatch {
  board: BaseState;
  roundMs: number;
  revealMs: number;
  phase: 'round' | 'reveal';
  revealUntil: number;
  reveal: RoundResult | null;
  submissions: string[];
  bots: string[];
  botTimes: Record<string, number>;
}

const context = (now: number): GameCtx => ({ now, rng: secureRng, settings: { zeroHourPercent: 67 } });
const routes = ['left', 'up', 'right', 'down', 'through'];

function botInput(view: RoundGameView): unknown {
  const board = asRecord(view.stage.public);
  const hand = asRecord(view.me.private);
  switch (view.gameId) {
    case 'guess-color': return { color: pick(secureRng, COLORS) };
    case 'zero-hour': return { value: secureRng.int(18, 44) };
    case 'high-low': return { type: 'call', side: Number(hand?.number) >= 50 ? 'high' : 'low' };
    case 'suited-up': return { suit: pick(secureRng, SUITS) };
    case 'pressure-cooker': return { type: 'cashout' };
    case 'flood': return { platform: secureRng.int(0, Number(board?.platforms) - 1) };
    case 'wrong-way': return { route: pick(secureRng, routes.slice(0, Number(board?.routes))) };
  }
}

/** Use the same pure game engines and projections as the tournament floor. */
export function roundGame(id: GameId): ServerGame {
  const game = getGame(id);
  const { roundSeconds = 20, revealSeconds = 4 } = gameCatalog[id].configuration;

  function open(s: RoundMatch, now: number) {
    s.board = game.startRound(s.board, { startedAt: now, endsAt: now + s.roundMs }, context(now));
    s.phase = 'round';
    s.reveal = null;
    s.submissions = [];
    // Schedule independently of the game's private state, including hidden break points.
    s.botTimes = Object.fromEntries(s.bots.filter(seat => s.board.alive.includes(seat)).map(seat => [
      seat, now + Math.max(1, Math.floor(s.roundMs * secureRng.int(8, 29) / 100)),
    ]));
  }

  function resolve(s: RoundMatch, now: number) {
    const round = game.resolveRound(s.board, context(now));
    s.board = round.state;
    s.reveal = round.result;
    s.revealUntil = now + s.revealMs;
    s.phase = 'reveal';
  }

  function submit(s: RoundMatch, seat: string, input: unknown, now: number) {
    if (s.phase !== 'round' || now >= s.board.endsAt) return ERROR_TEXT.round_closed;
    if (!s.board.alive.includes(seat)) return 'You are out for this match.';
    const action = game.act(s.board, seat, input, context(now));
    if (!action.ok) return ERROR_TEXT[action.error] ?? 'That action is not available.';
    s.board = action.state;
    if (!action.partial && !s.submissions.includes(seat)) s.submissions.push(seat);
    if (game.roundReady(s.board)) resolve(s, now);
    return null;
  }

  function view(s: RoundMatch, seat: string, now: number): RoundGameView {
    const board = s.board;
    const active = s.phase === 'round';
    const alive = board.alive.includes(seat);
    const submitted = active && s.submissions.includes(seat);
    const revealed = s.reveal;
    return {
      gameId: id, phase: s.phase, serverNow: now,
      phaseEndsAt: active ? board.endsAt : s.revealUntil,
      stage: {
        index: 1, gameId: id, durationMs: s.roundMs, round: board.round, maxRounds: board.maxRounds,
        roundStartedAt: board.startedAt, roundEndsAt: board.endsAt, participantCount: board.players.length,
        aliveCount: board.alive.length, submittedCount: s.submissions.length, done: board.done,
        public: active ? game.publicView(board) : null,
        reveal: revealed?.reveal ?? null,
        lastRound: revealed ? { round: board.round, voided: revealed.voided, eliminated: revealed.eliminated, survivors: revealed.survivors } : null,
      },
      me: {
        id: seat, isSponsor: false, competes: true, left: false, eligibleFrom: 1,
        status: alive ? 'alive' : 'out', submitted, outReason: board.out[seat]?.reason ?? null,
        private: active && alive ? game.playerView(board, seat) : null,
      },
    };
  }

  function next(s: RoundMatch) {
    if (s.phase === 'reveal') return s.revealUntil;
    return Math.min(s.board.endsAt, game.internalDeadline?.(s.board) ?? Infinity, ...Object.values(s.botTimes));
  }

  return {
    initialize({ startedAt, scale, roster, bots }: Initialization) {
      const s: RoundMatch = {
        board: game.init(roster.map(seat => seat.seat), context(startedAt)),
        roundMs: Math.max(20, Math.round(roundSeconds * 1000 * scale)),
        revealMs: Math.max(20, Math.round(revealSeconds * 1000 * scale)),
        phase: 'round', revealUntil: 0, reveal: null, submissions: [], bots, botTimes: {},
      };
      open(s, startedAt);
      return s;
    },
    nextDeadline: state => next(state as RoundMatch),
    view: (state, participant, now) => view(state as RoundMatch, participant.seat, now),
    act(state, participant, input, now) {
      const s = state as RoundMatch;
      const action = asRecord(input);
      if (action?.round !== s.board.round) return ERROR_TEXT.stale_round;
      return submit(s, participant.seat, action.input, now);
    },
    advance(state, _roster, now) {
      const s = state as RoundMatch;
      for (let at = next(s); at <= now; at = next(s)) {
        if (s.phase === 'reveal') {
          if (s.board.done) {
            const outcome = game.outcome(s.board);
            const result: RoundGameResult = { gameId: id, schema: 'arcade.rounds.result.v1', rounds: s.board.round, ...outcome };
            return { result, winners: outcome.winners };
          }
          open(s, at);
          continue;
        }
        const internal = game.internalDeadline?.(s.board);
        if (internal != null && internal <= at && game.onInternalDeadline) {
          s.board = game.onInternalDeadline(s.board, context(internal));
        }
        if (s.board.endsAt <= at || game.roundReady(s.board)) {
          resolve(s, at);
          continue;
        }
        for (const [seat, due] of Object.entries(s.botTimes)) {
          if (due > at || s.phase !== 'round') continue;
          delete s.botTimes[seat];
          const input = botInput(view(s, seat, at));
          if (input !== undefined) submit(s, seat, input, at);
        }
      }
      return null;
    },
  };
}
