import { formats, gamesFor, gameCatalog, isCategory, isMatchmaking, seatsFor, type GameDefinition, type ArcadeGameId, type CategoryId, type Matchmaking, type TeamId } from '../../../shared/src/arcade/catalog';
import type { ArcadeGameResult, ArcadePlayer, ArcadeResult, LobbyPhase, LobbySummary, LobbyView, MatchParticipant } from '../../../shared/src/arcade/protocol';
import { pick, secureRng, shuffle } from '../../../shared/src/rng';
import { HttpError } from '../http';
import { serverGames } from './registry';

const MINUTE = 60_000;
export const emptyLifetime = 10 * MINUTE;
const lobbyLifetime = 90 * MINUTE;
const resultsLifetime = 30 * MINUTE;
const hostGrace = 30_000;
const loadMs = 4000;
const loadTimeoutMs = 20_000;
const revealMs = 1500;

export interface Configuration {
  category: CategoryId;
  mode: Matchmaking;
  pool: ArcadeGameId[];
  seat?: string;
}

interface Occupant extends ArcadePlayer {
  bot: boolean;
  ready: boolean;
  left: boolean;
  awaySince: number | null;
  lastChat?: number;
}

interface Match {
  id: string;
  game: ArcadeGameId;
  readyAt: number;
  startedAt: number;
  alliances: Record<string, TeamId>;
  runtime: unknown;
  tick: number;
  preparation?: { ready: string[]; expiresAt: number };
}

export interface LobbyState {
  id: string;
  code: string;
  config: Configuration;
  phase: LobbyPhase;
  host: string;
  players: Record<string, Occupant>;
  deadline: number;
  match?: Match;
  result?: ArcadeResult;
  reason?: string;
  chat: LobbyView['chat'];
  chatSequence: number;
}

function validation(message: string): never { throw new HttpError(400, 'invalid_lobby', message); }

export function validatePool(category: CategoryId, mode: Matchmaking, input: unknown): ArcadeGameId[] {
  const pool = input === 'all' ? gamesFor(category, mode).map(game => game.id) : input;
  if (!Array.isArray(pool) || !pool.length || pool.length > 30 || new Set(pool).size !== pool.length) validation('Choose at least one approved game.');
  const format = formats[category];
  for (const key of pool) {
    if (typeof key !== 'string' || !Object.hasOwn(gameCatalog, key)) validation('This game is unavailable.');
    const game: GameDefinition = gameCatalog[key as ArcadeGameId];
    const capacity = format.competitors + format.saboteurs;
    if (game.status !== 'released' || !game.categories.includes(category) || !game.matchmaking.some(option => option === mode)
      || (game.participants.competitors !== undefined && game.participants.competitors !== format.competitors) || game.participants.saboteurs !== format.saboteurs
      || capacity < game.participants.min || capacity > game.participants.max || (mode === 'practice' && !game.bots)) {
      validation('This game is unavailable for that category or matchmaking option.');
    }
  }
  return pool as ArcadeGameId[];
}

export function validateConfig(body: Record<string, unknown>): Configuration {
  if (!isCategory(body.category) || !isMatchmaking(body.mode)) validation('Choose a valid category and matchmaking option.');
  const { category, mode } = body;
  const pool = validatePool(category, mode, body.pool);
  const seat = body.seat;
  if (seat !== undefined && !seatsFor(category).some(role => role.id === seat)) validation('Choose a valid seat.');
  return { category, mode, pool, seat: seat as string | undefined };
}

export function createLobby(id: string, code: string, config: Configuration, user: ArcadePlayer, now: number): LobbyState {
  const s: LobbyState = {
    id, code, config, phase: 'created', host: user.id, players: {}, deadline: now + lobbyLifetime, chat: [], chatSequence: 0,
  };
  seatPlayer(s, user, now, config.seat);
  s.phase = 'waiting';
  setReadiness(s);
  return s;
}

export function isWaiting(s: LobbyState) { return s.phase === 'waiting' || s.phase === 'ready'; }
export const present = (s: LobbyState) => Object.values(s.players).filter(p => !p.left);
export const member = (s: LobbyState, id: string) => Object.entries(s.players).find(([, p]) => p.id === id && !p.left);

function fail(message: string): never { throw new HttpError(409, 'lobby_conflict', message); }

export function seatPlayer(s: LobbyState, user: ArcadePlayer, now: number, seatId?: string) {
  if (member(s, user.id)) return;
  if (!isWaiting(s) && s.phase !== 'created') fail('This lobby is already in a match.');
  const seats = seatsFor(s.config.category);
  const seat = seatId ? seats.find(p => p.id === seatId) : seats.find(p => !s.players[p.id]);
  if (!seat || s.players[seat.id]) fail('That seat is no longer available.');
  s.players[seat.id] = { ...user, bot: false, ready: false, left: false, awaySince: now };
  if (s.config.mode === 'practice') fillBots(s);
  resetReady(s, now);
}

function fillBots(s: LobbyState) {
  for (const [index, seat] of seatsFor(s.config.category).entries()) {
    s.players[seat.id] ??= { id: 'bot-' + seat.id, name: `Bot ${index + 1}`, tag: '', bot: true, ready: true, left: false, awaySince: null };
  }
}

function resetReady(s: LobbyState, now: number) {
  for (const player of present(s)) player.ready = player.bot;
  setReadiness(s);
  s.deadline = now + lobbyLifetime;
}

function setReadiness(s: LobbyState) {
  if (s.phase === 'created') return;
  s.phase = present(s).length === seatsFor(s.config.category).length ? 'ready' : 'waiting';
}

export function canStart(s: LobbyState) {
  return s.phase === 'ready' && present(s).length === seatsFor(s.config.category).length
    && present(s).every(p => p.ready && (p.bot || p.awaySince === null));
}

export function moveSeat(s: LobbyState, actor: string, seat: string, now: number) {
  const mine = member(s, actor);
  if (!isWaiting(s) || !mine || !seatsFor(s.config.category).some(role => role.id === seat)) fail('You cannot move to this seat.');
  if (mine[0] === seat) return;
  if (s.players[seat] && !s.players[seat].bot) fail('That seat is occupied.');
  delete s.players[mine[0]];
  s.players[seat] = mine[1];
  if (s.config.mode === 'practice') fillBots(s);
  resetReady(s, now);
}

export function readyPlayer(s: LobbyState, actor: string, ready: boolean) {
  const mine = member(s, actor);
  if (!isWaiting(s) || !mine || mine[1].awaySince !== null) fail('Connect to the lobby before marking ready.');
  mine[1].ready = ready;
}

export function changePool(s: LobbyState, pool: unknown, now: number) {
  if (!isWaiting(s)) fail('The game pool is locked during a match.');
  const next = validatePool(s.config.category, s.config.mode, pool);
  if (next.length === s.config.pool.length && next.every(id => s.config.pool.includes(id))) return;
  s.config.pool = next;
  resetReady(s, now);
}

function matchRoster(s: LobbyState, alliances: Match['alliances']): MatchParticipant[] {
  return seatsFor(s.config.category).map(seat => ({ ...seat, seat: seat.id, allegiance: alliances[seat.id] }));
}

function initialize(s: LobbyState, match: Match, scale: number) {
  const roster = matchRoster(s, match.alliances);
  const bots = roster.filter(seat => s.players[seat.seat].bot).map(seat => seat.seat);
  return serverGames[match.game].initialize({ startedAt: match.startedAt, scale, roster, bots });
}

export function launch(s: LobbyState, now: number, scale: number, synchronize = false) {
  if (!canStart(s)) fail('Every required seat must be filled, connected and ready.');
  const game = pick(secureRng, s.config.pool);
  validatePool(s.config.category, s.config.mode, [game]);
  const saboteurs = seatsFor(s.config.category).filter(seat => seat.role === 'saboteur');
  const alliances: Match['alliances'] = {};
  shuffle(secureRng, saboteurs).forEach((seat, index) => { alliances[seat.id] = index < saboteurs.length / 2 ? 'carmine' : 'ice'; });
  const readyAt = now + Math.max(200, Math.round(loadMs * scale));
  const match: Match = { id: crypto.randomUUID(), game, readyAt, startedAt: readyAt, alliances, tick: 0, runtime: undefined };
  if (synchronize) match.preparation = { ready: [], expiresAt: now + Math.max(3500, Math.round(loadTimeoutMs * scale)) };
  else match.runtime = initialize(s, match, scale);
  s.reason = undefined;
  s.match = match;
  s.phase = 'loading';
  s.chat = [];
}

export function prepared(s: LobbyState, id: string, matchId: unknown) {
  const mine = member(s, id);
  const match = s.match;
  if (s.phase !== 'loading' || !match?.preparation || match.id !== matchId || !mine || mine[1].awaySince !== null) {
    fail('This client is not loading the current match.');
  }
  if (!match.preparation.ready.includes(id)) match.preparation.ready.push(id);
}

function clientsReady(s: LobbyState, match: Match) {
  const preparation = match.preparation;
  return !preparation || present(s).every(p => p.bot || preparation.ready.includes(p.id));
}

function abortMatch(s: LobbyState, now: number, reason: string) {
  s.match = undefined;
  s.phase = 'waiting';
  resetReady(s, now);
  s.reason = reason;
}

export function rematch(s: LobbyState, now: number) {
  if (s.phase !== 'results') fail('The current match has not finished.');
  for (const [seat, occupant] of Object.entries(s.players)) if (occupant.left) delete s.players[seat];
  s.match = undefined;
  s.result = undefined;
  s.chat = [];
  s.phase = 'waiting';
  resetReady(s, now);
}

export function connection(s: LobbyState, actor: string, connected: boolean, now: number) {
  const seat = member(s, actor);
  if (!seat) return;
  const player = seat[1];
  player.awaySince = connected ? null : player.awaySince ?? now;
  if (!connected && s.phase === 'loading') abortMatch(s, now, 'A player disconnected during loading. Confirm readiness to try again.');
  if (!connected && isWaiting(s)) player.ready = false;
}

function makeHost(s: LobbyState, except?: string) {
  const humans = present(s).filter(p => !p.bot && p.id !== except);
  const next = humans.find(p => p.awaySince === null) ?? (!except ? humans[0] : undefined);
  if (next) s.host = next.id;
}

export function leave(s: LobbyState, actor: string, now: number) {
  const mine = member(s, actor);
  if (!mine) return;
  if (s.phase === 'loading') abortMatch(s, now, 'A player left during loading.');
  if (isWaiting(s)) {
    delete s.players[mine[0]];
    resetReady(s, now);
  } else {
    mine[1].left = true;
    mine[1].ready = false;
  }
  if (!present(s).some(p => !p.bot)) {
    close(s, 'Everyone left the room.');
  } else if (s.host === actor) {
    makeHost(s);
  }
}

export function close(s: LobbyState, reason: string) {
  s.phase = 'closed';
  s.reason = reason;
}

function finish(s: LobbyState, game: ArcadeGameResult, winningSeats: string[], now: number, scale: number) {
  const match = s.match!;
  if (game.gameId !== match.game || game.schema !== gameCatalog[match.game].resultSchema.id
      || new Set(winningSeats).size !== winningSeats.length || winningSeats.some(seat => !Object.hasOwn(s.players, seat))) {
    abortMatch(s, now, 'The result could not be validated. Confirm readiness to try again.');
    return;
  }
  const players = seatsFor(s.config.category).map(seat => {
    const p = s.players[seat.id];
    const allegiance = match.alliances[seat.id];
    return {
      id: p.id, name: p.name, seat: seat.id, role: seat.role, team: seat.team, allegiance,
      bot: p.bot, left: p.left, won: winningSeats.includes(seat.id) && !p.left,
    };
  });
  s.result = { id: match.id, endedAt: now, game, players, outcome: winningSeats.length ? 'decisive' : 'draw', practice: s.config.mode === 'practice' };
  s.phase = 'completed';
  s.deadline = now + Math.max(100, Math.round(revealMs * scale));
  s.match = undefined;
}

export function advance(s: LobbyState, now: number, scale: number) {
  const host = member(s, s.host)?.[1];
  if (host?.awaySince != null && now >= host.awaySince + hostGrace) makeHost(s, s.host);
  if (isWaiting(s)) {
    for (const player of present(s)) {
      if (!player.bot && player.awaySince !== null && now >= player.awaySince + emptyLifetime) leave(s, player.id, now);
    }
    if (now >= s.deadline) close(s, 'The lobby expired.');
  }
  if (s.phase === 'completed' && now >= s.deadline) {
    s.phase = 'results';
    s.deadline = now + resultsLifetime;
  }
  if (s.phase === 'results' && now >= s.deadline) close(s, 'The rematch window ended.');
  const match = s.match;
  if (!match) return;
  if (s.phase === 'loading') {
    if (!clientsReady(s, match)) {
      if (now >= match.preparation!.expiresAt) abortMatch(s, now, 'Game clients did not finish loading. Confirm readiness to try again.');
      return;
    }
    if (now < match.readyAt) return;
    if (match.preparation) {
      match.startedAt = now;
      try { match.runtime = initialize(s, match, scale); }
      catch {
        abortMatch(s, now, 'Game initialization failed. Confirm readiness to try again.');
        return;
      }
      match.preparation = undefined;
    }
    s.phase = 'playing';
  }
  if (s.phase !== 'playing') return;
  const module = serverGames[match.game];
  const roster = matchRoster(s, match.alliances);
  if (module.nextDeadline) {
    const final = module.advance(match.runtime, roster, now);
    if (final) finish(s, final.result, final.winners, now, scale);
    return;
  }
  const tickLength = Math.max(1, Math.round(scale * 1000));
  const tick = Math.floor((now - match.startedAt) / tickLength);
  const bots = roster.filter(seat => s.players[seat.id].bot && !s.players[seat.id].left);
  while (match.tick < tick) {
    for (const bot of bots) module.playBot?.(match.runtime, bot);
    match.tick++;
    const final = module.advance(match.runtime, roster, match.startedAt + match.tick * tickLength);
    if (final) {
      finish(s, final.result, final.winners, match.startedAt + match.tick * tickLength, scale);
      break;
    }
  }
}

export function action(s: LobbyState, id: string, matchId: unknown, intent: unknown, now: number) {
  const match = s.match;
  const mine = member(s, id);
  if (!match || s.phase !== 'playing' || matchId !== match.id || !mine) fail('That action does not belong to the active match.');
  if (mine[1].awaySince !== null) fail('Reconnect to your station to act.');
  const seat = seatsFor(s.config.category).find(seat => seat.id === mine[0])!;
  const error = serverGames[match.game].act(match.runtime, { ...seat, seat: seat.id, allegiance: match.alliances[seat.id] }, intent, now);
  if (error) throw new HttpError(422, 'action_rejected', error);
}

export function sendChat(s: LobbyState, id: string, value: unknown, now: number) {
  const mine = member(s, id);
  const team = seatsFor(s.config.category).find(seat => seat.id === mine?.[0])?.team;
  if (!mine || !team || s.phase !== 'playing') fail('Team chat is available at a competitor station during play.');
  const text = typeof value === 'string' ? value.trim() : '';
  if (!text || text.length > 140) validation('Enter a message of up to 140 characters.');
  if (now - (mine[1].lastChat ?? 0) < 750) fail('Wait a moment before sending another message.');
  mine[1].lastChat = now;
  s.chat.push({ id: ++s.chatSequence, team, text, name: mine[1].name });
  if (s.chat.length > 40) s.chat.shift();
}

export function summary(s: LobbyState): LobbySummary {
  return { id: s.id, category: s.config.category, mode: s.config.mode, pool: s.config.pool,
    phase: s.phase, occupied: present(s).length, capacity: seatsFor(s.config.category).length };
}

export function view(s: LobbyState, id: string, now: number): LobbyView | undefined {
  const mine = member(s, id);
  if (!mine) return;
  const definitions = seatsFor(s.config.category);
  const own = definitions.find(seat => seat.id === mine[0])!;
  const match = s.match;
  return {
    ...summary(s), host: s.host, me: id,
    seats: definitions.map(seat => {
      const p = s.players[seat.id];
      return { ...seat, player: p ? {
        id: p.id, name: p.name, tag: p.tag, bot: p.bot, ready: p.ready, connected: p.awaySince === null && !p.left, left: p.left,
      } : null };
    }),
    code: s.host === id && s.config.mode !== 'practice' ? s.code : undefined,
    loadingSeconds: s.phase === 'loading' && match ? Math.max(0, Math.ceil((match.readyAt - now) / 1000)) : undefined,
    preparation: s.phase === 'loading' && match?.preparation ? {
      loaded: match.preparation.ready.length,
      required: present(s).filter(player => !player.bot).length,
      me: match.preparation.ready.includes(id),
    } : undefined,
    matchId: match?.id,
    selectedGame: match?.game ?? (s.phase === 'completed' || s.phase === 'results' ? s.result?.game.gameId : undefined),
    game: s.phase === 'playing' && match ? serverGames[match.game].view(match.runtime, { ...own, seat: own.id, allegiance: match.alliances[own.id] }, now) : undefined,
    result: s.phase === 'results' ? s.result : undefined,
    reason: s.reason,
    chat: s.chat.filter(message => message.team === own.team),
  };
}

export function deadline(s: LobbyState, now: number, scale: number) {
  if (s.phase === 'loading') {
    const match = s.match!;
    return clientsReady(s, match) ? match.readyAt : match.preparation!.expiresAt;
  }
  if (s.phase === 'playing') {
    const match = s.match!;
    return serverGames[match.game].nextDeadline?.(match.runtime)
      ?? match.startedAt + (match.tick + 1) * Math.max(1, Math.round(scale * 1000));
  }
  if (!isWaiting(s)) return s.deadline;
  const humanDeadlines = present(s).flatMap(p => p.awaySince === null || p.bot ? [] : [p.awaySince + emptyLifetime]);
  const host = member(s, s.host)?.[1];
  const transfer = host?.awaySince != null && present(s).some(p => !p.bot && p.awaySince === null)
    ? Math.max(now + 1, host.awaySince + hostGrace) : Infinity;
  return Math.min(s.deadline, transfer, ...humanDeadlines);
}
