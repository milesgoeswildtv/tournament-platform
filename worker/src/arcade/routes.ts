import { formats, gameCatalog, isCategory, seatsFor, type ArcadeGameId, type CategoryId, type Matchmaking } from '../../../shared/src/arcade/catalog';
import type { ArcadeGameRecord, ArcadePlayer, ArcadeRank, ArcadeRecord, IncomingCallout, LobbyPhase, LobbySummary } from '../../../shared/src/arcade/protocol';
import { requireUser, userFromToken, type UserRow } from '../auth';
import { HttpError, corsHeaders, json, readJson, type RouteCtx, type Router } from '../http';
import { newInviteCode, rateLimit } from '../security';
import { validateConfig } from './lobby';

interface IndexRow {
  id: string;
  invite_code: string;
  category: CategoryId;
  pool: string;
  mode: Matchmaking;
  phase: LobbyPhase;
  occupied: number;
}

const identity = (u: UserRow): ArcadePlayer => ({ id: u.id, name: u.display_name, tag: u.tag });
function room(c: RouteCtx, id = c.params.id) {
  if (!/^a_[0-9a-f]{32}$/.test(id)) throw new HttpError(404, 'room_missing', 'Lobby not found.');
  return c.env.ARCADE.get(c.env.ARCADE.idFromName(id));
}
const internal = (path: string) => `https://arcade.internal${path}`;
const body = (payload: unknown) => ({ method: 'POST', body: JSON.stringify(payload), headers: { 'content-type': 'application/json' } });
const projection = (r: IndexRow): LobbySummary => ({
  id: r.id, category: r.category, mode: r.mode, pool: JSON.parse(r.pool) as ArcadeGameId[],
  phase: r.phase, occupied: r.occupied, capacity: formats[r.category].competitors + formats[r.category].saboteurs,
});

async function create(c: RouteCtx) {
  const user = await requireUser(c);
  await rateLimit(c.env, `arcade:create:${user.id}`, 12, 3600);
  const config = validateConfig(await readJson(c.req, 4096));
  const id = 'a_' + crypto.randomUUID().replaceAll('-', '');
  for (let attempt = 0; attempt < 4; attempt++) {
    const code = newInviteCode();
    const inserted = await c.env.DB.prepare(`INSERT OR IGNORE INTO arcade_lobbies
      (id,invite_code,category,pool,mode,phase,occupied,updated_at) VALUES (?,?,?,?,?,'created',0,?)`)
      .bind(id, code, config.category, JSON.stringify(config.pool), config.mode, Date.now()).run();
    if (!inserted.meta.changes) continue;
    const init = await room(c, id).fetch(internal('/init'), body({ id, code, config, player: identity(user) }));
    if (init.ok) return json({ id }, 201);
    // The created index entry is never publicly selectable. Retry the same durable initialization once.
    const retry = await room(c, id).fetch(internal('/init'), body({ id, code, config, player: identity(user) }));
    if (retry.ok) return json({ id }, 201);
    await c.env.DB.prepare("DELETE FROM arcade_lobbies WHERE id = ? AND phase = 'created'").bind(id).run();
    throw new HttpError(503, 'room_initialization_failed', 'The lobby could not open. Try again.');
  }
  throw new HttpError(503, 'invite_unavailable', 'Could not allocate an invite code. Try again.');
}

async function list(c: RouteCtx) {
  const user = await requireUser(c);
  const category = c.url.searchParams.get('category') || null;
  if (category && !isCategory(category)) throw new HttpError(400, 'invalid_category', 'Invalid game category.');
  const open = await c.env.DB.prepare(`SELECT * FROM arcade_lobbies
    WHERE mode = 'public' AND phase IN ('waiting','ready') AND (? IS NULL OR category = ?) ORDER BY updated_at DESC LIMIT 40`)
    .bind(category, category).all<IndexRow>();
  const mine = await c.env.DB.prepare(`SELECT a.* FROM arcade_lobbies a JOIN arcade_members m ON a.id=m.room_id
    WHERE m.player_id=? ORDER BY a.updated_at DESC LIMIT 20`).bind(user.id).all<IndexRow>();
  const invitations = await c.env.DB.prepare(`SELECT a.*, u.display_name AS sender FROM arcade_callouts i
    JOIN arcade_lobbies a ON a.id=i.room_id JOIN users u ON u.id=i.sender_id
    WHERE i.player_id=? AND a.phase IN ('waiting','ready')
      AND NOT EXISTS (SELECT 1 FROM arcade_members m WHERE m.room_id=a.id AND m.player_id=i.player_id)
    ORDER BY i.created_at DESC LIMIT 30`).bind(user.id).all<IndexRow & { sender: string }>();
  const callouts: IncomingCallout[] = invitations.results.map(invite => ({
    roomId: invite.id, host: invite.sender, category: invite.category, pool: JSON.parse(invite.pool),
  }));
  return json({ public: open.results.map(projection), mine: mine.results.map(projection), callouts });
}

async function join(c: RouteCtx) {
  const user = await requireUser(c);
  await rateLimit(c.env, `arcade:join:${user.id}`, 50, 600);
  const request = await readJson<Record<string, unknown>>(c.req, 2048);
  let row: IndexRow | null;
  let via: 'code' | 'callout' | 'public';
  if (typeof request.code === 'string') {
    via = 'code';
    const code = request.code.trim().toUpperCase().replace(/\s/g, '');
    row = await c.env.DB.prepare('SELECT * FROM arcade_lobbies WHERE invite_code = ?').bind(code).first<IndexRow>();
  } else if (typeof request.callout === 'string') {
    via = 'callout';
    row = await c.env.DB.prepare(`SELECT a.* FROM arcade_lobbies a JOIN arcade_callouts i ON a.id=i.room_id
      WHERE a.id=? AND i.player_id=?`).bind(request.callout, user.id).first<IndexRow>();
  } else {
    via = 'public';
    row = typeof request.id === 'string' ? await c.env.DB.prepare('SELECT * FROM arcade_lobbies WHERE id = ?').bind(request.id).first<IndexRow>() : null;
  }
  if (!row || row.phase === 'created') throw new HttpError(404, 'invite_missing', 'This lobby or invitation is unavailable.');
  if (request.seat !== undefined && !seatsFor(row.category).some(seat => seat.id === request.seat)) {
    throw new HttpError(400, 'invalid_seat', 'Invalid lobby seat.');
  }
  return room(c, row.id).fetch(internal('/join'), body({ player: identity(user), via, seat: request.seat }));
}

async function memberView(c: RouteCtx) {
  const user = await requireUser(c);
  return room(c).fetch(internal('/view'), { headers: { 'x-arcade-member': user.id } });
}

async function command(c: RouteCtx) {
  const user = await requireUser(c);
  const action = await readJson<Record<string, unknown>>(c.req, 4096);
  if (action.type === 'callout') await rateLimit(c.env, `arcade:callout:${user.id}`, 12, 3600);
  return room(c).fetch(internal('/command'), {
    method: 'POST', body: JSON.stringify(action),
    headers: { 'content-type': 'application/json', 'x-arcade-member': user.id },
  });
}

async function socket(c: RouteCtx) {
  if (c.req.headers.get('upgrade')?.toLowerCase() !== 'websocket') throw new HttpError(426, 'websocket_required');
  if (c.env.ENVIRONMENT === 'production' && !corsHeaders(c.req, c.env)['access-control-allow-origin']) {
    throw new HttpError(403, 'origin_not_allowed');
  }
  const [scheme, token] = (c.req.headers.get('sec-websocket-protocol') ?? '').split(',').map(p => p.trim());
  const user = scheme === 'bearer' ? await userFromToken(c.env, token ?? null) : null;
  if (!user) throw new HttpError(401, 'unauthorized');
  return room(c).fetch(internal('/socket'), { headers: { upgrade: 'websocket', 'x-arcade-member': user.id } });
}

async function records(c: RouteCtx) {
  const user = await requireUser(c);
  const rows = await c.env.DB.prepare(`SELECT r.game AS gameId, r.category, p.role, COUNT(*) AS played, SUM(p.outcome='win') AS wins
    FROM arcade_result_players p JOIN arcade_results r ON r.id=p.match_id
    WHERE p.player_id=? AND r.practice=0 AND p.outcome!='left' GROUP BY r.game,r.category,p.role`)
    .bind(user.id).all<ArcadeGameRecord>();
  const records = new Map<string, ArcadeRecord>();
  for (const { category, role, played, wins } of rows.results) {
    const key = category + ':' + role;
    const total = records.get(key) ?? { category, role, played: 0, wins: 0 };
    total.played += played;
    total.wins += wins;
    records.set(key, total);
  }
  return json({ records: Array.from(records.values()), games: rows.results });
}

async function rankings(c: RouteCtx) {
  await requireUser(c);
  const category = c.url.searchParams.get('category');
  const role = c.url.searchParams.get('role');
  if (!isCategory(category) || (role !== 'competitor' && role !== 'saboteur')) {
    throw new HttpError(400, 'invalid_ranking', 'Choose a category and role.');
  }
  const rows = await c.env.DB.prepare(`SELECT u.display_name AS name,u.tag,COUNT(*) AS played,SUM(p.outcome='win') AS wins
    FROM arcade_result_players p JOIN arcade_results r ON p.match_id=r.id JOIN users u ON u.id=p.player_id
    WHERE r.category=? AND r.practice=0 AND p.outcome!='left' AND u.merged_into IS NULL
      AND (CASE WHEN p.role='saboteur' THEN 'saboteur' ELSE 'competitor' END)=?
    GROUP BY u.id ORDER BY wins DESC,played ASC,u.tag ASC LIMIT 40`).bind(category, role).all<ArcadeRank>();
  return json({ rows: rows.results });
}

export function registerArcade(router: Router) {
  router.get('/api/play/games', () => json({ games: Object.values(gameCatalog).filter(game => game.status === 'released') }))
    .get('/api/play/lobbies', list)
    .post('/api/play/lobbies', create)
    .post('/api/play/join', join)
    .get('/api/play/lobbies/:id', memberView)
    .post('/api/play/lobbies/:id', command)
    .get('/api/play/lobbies/:id/ws', socket)
    .get('/api/play/records', records)
    .get('/api/play/rankings', rankings);
}
