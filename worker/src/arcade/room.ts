import type { ArcadePlayer, ArcadeResult } from '../../../shared/src/arcade/protocol';
import { timeScale, type Env } from '../env';
import { deliverNetworkMatch } from './network-events';
import { HttpError, json, readJson } from '../http';
import {
  action, advance, changePool, close, connection, createLobby, deadline, isWaiting, launch, leave, member,
  moveSeat, prepared, present, readyPlayer, rematch, seatPlayer, sendChat, summary, view, type Configuration, type LobbyState,
} from './lobby';

interface Attachment { user: string }
interface ProgressDelivery { result: ArcadeResult; category: string; nextAttempt: number }
const progressOutbox = 'network-progress';
const progressRetryMs = 10_000;

export class ArcadeRoom {
  private state?: LobbyState;
  private queue = Promise.resolve();
  private index = '';
  private archived?: string;
  private attempts = new Map<string, { count: number; second: number }>();
  private readonly scale: number;

  constructor(private ctx: DurableObjectState, private env: Env) {
    this.scale = timeScale(env);
    ctx.blockConcurrencyWhile(async () => {
      this.state = await ctx.storage.get<LobbyState>('lobby');
      this.archived = await ctx.storage.get<string>('archived');
      const lobby = this.state;
      if (!lobby) return;
      // Hibernation preserves sockets. A runtime restart may lose them without
      // delivering close events, so a saved ready bit cannot establish presence.
      for (const player of present(lobby)) {
        if (player.bot) continue;
        const connected = ctx.getWebSockets(player.id).some(socket => socket.readyState === 1);
        if (connected !== (player.awaySince === null)) connection(lobby, player.id, connected, Date.now());
      }
    });
  }

  private run<T>(operation: () => Promise<T>): Promise<T> {
    const next = this.queue.then(operation);
    this.queue = next.then(() => undefined, () => undefined);
    return next;
  }

  fetch(request: Request) {
    return this.run(() => this.handle(request)).catch(error => {
      if (error instanceof HttpError) return json({ error: error.code, message: error.message }, error.status);
      console.error('Arcade room operation failed', error instanceof Error ? error.name : 'unknown');
      return json({ error: 'room_unavailable', message: 'The room is temporarily unavailable.' }, 503);
    });
  }

  private async handle(req: Request) {
    const path = new URL(req.url).pathname;
    const now = Date.now();
    if (path === '/init' && req.method === 'POST') {
      if (this.state) { await this.commit(now); return json({ initialized: true }); }
      const { id, code, config, player } = await readJson<{ id: string; code: string; config: Configuration; player: ArcadePlayer }>(req);
      this.state = createLobby(id, code, config, player, now);
      await this.commit(now);
      return json({ initialized: true });
    }
    const s = this.state;
    if (!s || s.phase === 'closed') throw new HttpError(404, 'room_closed', 'This lobby is closed or expired.');
    advance(s, now, this.scale);
    if ((s as LobbyState).phase === 'closed') {
      await this.commit(now);
      throw new HttpError(404, 'room_closed', 'This lobby expired.');
    }
    if (path === '/join' && req.method === 'POST') {
      const { player, via, seat } = await readJson<{ player: ArcadePlayer; via: 'code' | 'public' | 'callout'; seat?: string }>(req);
      if (s.config.mode === 'practice' && !member(s, player.id)) throw new HttpError(403, 'private_room', 'This is a solo practice room.');
      if (via === 'public' && s.config.mode !== 'public' && !member(s, player.id)) throw new HttpError(403, 'private_room', 'Use an invite to join this room.');
      seatPlayer(s, player, now, seat);
      await this.commit(now);
      return json({ id: s.id });
    }

    const id = req.headers.get('x-arcade-member') ?? '';
    if (!member(s, id)) throw new HttpError(403, 'not_member', 'Join the lobby before opening it.');
    if (path === '/socket' && req.headers.get('upgrade')?.toLowerCase() === 'websocket') {
      if (this.ctx.getWebSockets(id).filter(socket => socket.readyState === 1).length >= 4) {
        throw new HttpError(429, 'too_many_connections', 'Close another tab before reconnecting.');
      }
      const [client, socket] = Object.values(new WebSocketPair());
      this.ctx.acceptWebSocket(socket, [id]);
      socket.serializeAttachment({ user: id } satisfies Attachment);
      connection(s, id, true, now);
      await this.commit(now);
      return new Response(null, { status: 101, webSocket: client, headers: { 'sec-websocket-protocol': 'bearer' } });
    }
    if (path === '/view' && req.method === 'GET') {
      // The WebSocket handles live presence and timers. HTTP supplies an authenticated initial view.
      await this.commit(now, false);
      return json({ view: view(s, id, now) });
    }
    if (path !== '/command' || req.method !== 'POST') throw new HttpError(404, 'not_found', 'Room action not found.');
    const second = Math.floor(now / 1000);
    const previous = this.attempts.get(id);
    const count = previous?.second === second ? previous.count + 1 : 1;
    this.attempts.set(id, { second, count });
    if (count > 12) throw new HttpError(429, 'rate_limited', 'Too many room actions.');
    try {
      const command = await readJson<Record<string, unknown>>(req, 4096);
      await this.command(s, id, command, now);
    } catch (error) {
      await this.commit(now, false);
      throw error;
    }
    await this.commit(now);
    return json({ view: view(s, id, now) ?? null });
  }

  private async command(s: LobbyState, id: string, body: Record<string, unknown>, now: number) {
    if (['start', 'cancel', 'rematch', 'pool', 'callout'].some(type => type === body.type) && id !== s.host) {
      throw new HttpError(403, 'host_only', 'Only the lobby host can do that.');
    }
    switch (body.type) {
      case 'seat':
        if (typeof body.seat !== 'string') break;
        return moveSeat(s, id, body.seat, now);
      case 'pool':
        return changePool(s, body.pool, now);
      case 'ready':
        if (typeof body.ready !== 'boolean') break;
        return readyPlayer(s, id, body.ready);
      case 'start':
        try { return launch(s, now, this.scale, body.synchronize === true); }
        catch (error) {
          if (error instanceof HttpError) throw error;
          s.reason = 'Game initialization failed. Try launching again.';
          throw new HttpError(503, 'match_initialization_failed', s.reason);
        }
      case 'prepared':
        prepared(s, id, body.matchId);
        return advance(s, now, this.scale);
      case 'cancel':
        if (!isWaiting(s) && s.phase !== 'loading') throw new HttpError(409, 'match_active', 'A match in progress cannot be canceled by its host.');
        return close(s, 'The host canceled the lobby.');
      case 'leave':
        return leave(s, id, now);
      case 'rematch':
        await this.archive(s);
        return rematch(s, now);
      case 'action':
        if (Object.keys(body).some(key => !['type', 'matchId', 'action'].includes(key))) break;
        return action(s, id, body.matchId, body.action, now);
      case 'chat':
        return sendChat(s, id, body.text, now);
      case 'callout':
        if (typeof body.playerTag !== 'string') break;
        return this.callout(s, id, body.playerTag, now);
    }
    throw new HttpError(400, 'invalid_command', 'Room action is invalid.');
  }

  private async callout(s: LobbyState, from: string, tag: string, now: number) {
    if (s.config.mode !== 'callout' || !isWaiting(s)) {
      throw new HttpError(409, 'callout_unavailable', 'CALLØUTS can be sent from a waiting CALLØUT lobby.');
    }
    const to = await this.env.DB.prepare('SELECT id FROM users WHERE tag = ? AND merged_into IS NULL').bind(tag.trim().toUpperCase()).first<{ id: string }>();
    if (!to || to.id === from || member(s, to.id)) throw new HttpError(404, 'player_unavailable', 'That player is unavailable for this lobby.');
    await this.env.DB.prepare(`INSERT OR IGNORE INTO arcade_callouts (room_id, player_id, sender_id, created_at)
      VALUES (?, ?, ?, ?)`).bind(s.id, to.id, from, now).run();
  }

  // Clients send game commands through authenticated HTTP. WebSockets only carry each member's view.
  webSocketMessage(ws: WebSocket, raw: string | ArrayBuffer) {
    if (raw === 'ping' && ws.readyState === 1) ws.send('pong');
  }

  async webSocketClose(socket: WebSocket, code: number) {
    await this.disconnected(socket);
    try { socket.close(code === 1005 || code === 1006 ? 1000 : code); } catch { /* Already closed. */ }
  }
  webSocketError(socket: WebSocket) { return this.disconnected(socket); }

  private disconnected(socket: WebSocket) {
    return this.run(async () => {
      const s = this.state;
      const id = (socket.deserializeAttachment() as Attachment | undefined)?.user;
      if (!s || !id || s.phase === 'closed') return;
      if (this.ctx.getWebSockets(id).some(other => other !== socket && other.readyState === 1)) return;
      const now = Date.now();
      connection(s, id, false, now);
      advance(s, now, this.scale);
      await this.commit(now);
    });
  }

  alarm() {
    return this.run(async () => {
      const now = Date.now();
      if (this.state) {
        advance(this.state, now, this.scale);
        await this.commit(now);
      }
      await this.flushProgress(now);
    });
  }

  private async commit(now: number, broadcast = true) {
    const s = this.state;
    if (!s) return;
    // Schedule recovery before checkpointing. A failed index write is retried from storage.
    await this.ctx.storage.setAlarm(Math.max(now + 1, s.phase === 'closed' ? now + 1000 : deadline(s, now, this.scale)));
    await this.ctx.storage.put('lobby', s);
    if (broadcast || s.phase === 'closed') {
      for (const socket of this.ctx.getWebSockets()) {
        const actor = (socket.deserializeAttachment() as Attachment | undefined)?.user ?? '';
        try {
          const projected = view(s, actor, now);
          if (projected) socket.send(JSON.stringify({ t: 'state', view: projected }));
          if (!projected || s.phase === 'closed') socket.close(1000, 'Left lobby');
        } catch { /* Socket already closing. */ }
      }
    }
    try {
      await this.archive(s);
      if (s.phase === 'closed') {
        await this.env.DB.prepare('DELETE FROM arcade_lobbies WHERE id = ?').bind(s.id).run();
        await this.ctx.storage.delete('lobby');
        await this.ctx.storage.delete('archived');
        await this.ctx.storage.deleteAlarm();
        this.state = undefined;
        await this.scheduleProgress(now);
        return;
      }
      await this.publish(s, now);
      await this.scheduleProgress(now);
    } catch (error) {
      await this.ctx.storage.setAlarm(now + 1000);
      console.error('Arcade index will retry', error instanceof Error ? error.name : 'unknown');
    }
  }

  private async publish(s: LobbyState, now: number) {
    const info = summary(s);
    const humans = present(s).filter(player => !player.bot).map(player => player.id).sort();
    const fingerprint = JSON.stringify([info, humans]);
    if (this.index === fingerprint) return;
    await this.env.DB.batch([
      this.env.DB.prepare('UPDATE arcade_lobbies SET pool = ?, phase = ?, occupied = ?, updated_at = ? WHERE id = ?')
        .bind(JSON.stringify(info.pool), info.phase, info.occupied, now, info.id),
      this.env.DB.prepare('DELETE FROM arcade_members WHERE room_id = ?').bind(info.id),
      ...humans.map(id => this.env.DB.prepare('INSERT INTO arcade_members (room_id, player_id) VALUES (?, ?)').bind(info.id, id)),
    ]);
    this.index = fingerprint;
  }

  private async scheduleProgress(now: number) {
    const deliveries = await this.ctx.storage.get<ProgressDelivery[]>(progressOutbox);
    if (!deliveries?.length) return;
    const next = Math.max(now + 1, Math.min(...deliveries.map(entry => entry.nextAttempt)));
    const alarm = await this.ctx.storage.getAlarm();
    if (alarm === null || next < alarm) await this.ctx.storage.setAlarm(next);
  }

  private async flushProgress(now: number) {
    const batch = await this.ctx.storage.get<ProgressDelivery[]>(progressOutbox);
    if (!batch?.length) return;
    const remaining: ProgressDelivery[] = [];
    await Promise.all(batch.map(async entry => {
      if (entry.nextAttempt > now) {
        remaining.push(entry);
        return;
      }
      try {
        await deliverNetworkMatch(this.env, entry.result, entry.category);
      } catch {
        remaining.push({ ...entry, nextAttempt: now + progressRetryMs });
      }
    }));
    if (remaining.length) await this.ctx.storage.put(progressOutbox, remaining);
    else await this.ctx.storage.delete(progressOutbox);
    await this.scheduleProgress(Date.now());
  }

  private async archive(s: LobbyState) {
    const r = s.result;
    if (!r || this.archived === r.id) return;
    await this.env.DB.batch([
      this.env.DB.prepare(`INSERT OR IGNORE INTO arcade_results (id, room_id, category, game, ended_at, practice, result)
        VALUES (?, ?, ?, ?, ?, ?, ?)`)
        .bind(r.id, s.id, s.config.category, r.game.gameId, r.endedAt, Number(r.practice), JSON.stringify(r)),
      ...r.players.filter(player => !player.bot).map(player => this.env.DB.prepare(`
        INSERT OR IGNORE INTO arcade_result_players (match_id, player_id, role, outcome) VALUES (?, ?, ?, ?)`)
        .bind(r.id, player.id, player.role, player.left ? 'left' : player.won ? 'win' : r.outcome === 'decisive' ? 'loss' : 'draw')),
    ]);
    if (this.env.CRASHOUT_ARCADE_PROGRESS === '1' && this.env.CRASHOUT_SHYST_ADAPTER_KEY && !r.practice) {
      const pending = await this.ctx.storage.get<ProgressDelivery[]>(progressOutbox) ?? [];
      await this.ctx.storage.put({
        archived: r.id,
        [progressOutbox]: [...pending, { result: r, category: s.config.category, nextAttempt: Date.now() + 1000 }],
      });
    } else {
      await this.ctx.storage.put('archived', r.id);
    }
    this.archived = r.id;
  }
}
