import assert from 'node:assert/strict';
import { test } from 'node:test';
import { setTimeout as pause } from 'node:timers/promises';
import WebSocket from 'ws';
import { startDevServer } from '../dev/server';
import { seatsFor } from '../shared/src/arcade/catalog';
import type { LobbyView } from '../shared/src/arcade/protocol';
import { Client } from './support/client';

const seats = seatsFor('sabotage');
const pool = ['meltdown'];
const apiPath = (id: string) => '/api/play/lobbies/' + id;
async function until<T>(read: () => T | undefined, label: string, timeout = 14_000): Promise<T> {
  const deadline = Date.now() + timeout;
  while (Date.now() < deadline) {
    const result = read();
    if (result !== undefined) return result;
    await pause(12);
  }
  throw new Error('Timed out waiting for ' + label);
}

async function monitor(client: Client, id: string) {
  let latest: LobbyView | undefined;
  const received: LobbyView[] = [];
  const ws = new WebSocket(client.base.replace('http', 'ws') + apiPath(id) + '/ws', ['bearer', client.token]);
  ws.on('message', raw => {
    const event = JSON.parse(String(raw));
    if (event.t === 'state') { latest = event.view; received.push(event.view); }
  });
  await new Promise<void>((resolve, reject) => {
    ws.once('open', resolve);
    ws.once('error', reject);
    ws.once('unexpected-response', (_, response) => reject(new Error(`WebSocket refused ${response.statusCode}`)));
  });
  return { get latest() { return latest; }, received, ws, close: () => new Promise<void>(resolve => {
    if (ws.readyState === WebSocket.CLOSED) return resolve();
    ws.once('close', () => resolve());
    ws.close();
  }) };
}

test('private ten-account room, server-authoritative actions, private projections, reconnect and rematch', async t => {
  const server = await startDevServer({ timeScale: 0.032, quiet: true });
  const sockets: Awaited<ReturnType<typeof monitor>>[] = [];
  t.after(async () => { await Promise.all(sockets.map(socket => socket.close())); await server.close(); });
  const clients = await Promise.all(seats.map((seat, index) => Client.register(server.url, `arcade_${index}`, seat.label + ' ' + index)));
  const [host] = clients;
  assert.equal((await host.api('POST', '/api/play/lobbies', { category: 'duel', mode: 'private', pool })).status, 400);
  assert.equal((await host.api('POST', '/api/play/lobbies', { category: 'sabotage', mode: 'private', pool: ['made-up'] })).status, 400);
  const created = await host.api('POST', '/api/play/lobbies', { category: 'sabotage', mode: 'private', pool, seat: seats[0].id });
  assert.equal(created.status, 201, JSON.stringify(created.data));
  const id = created.data.id;
  const endpoint = apiPath(id);
  const code = (await host.api('GET', endpoint)).data.view.code;
  assert.match(code, /^[A-Z2-9]{8}$/);
  assert.equal((await clients[1].api('GET', endpoint)).status, 403);
  assert.equal((await clients[1].api('POST', '/api/play/join', { id })).status, 403);
  assert.equal((await host.api('POST', endpoint, { type: 'start' })).status, 409);
  const joined = await Promise.all(clients.slice(1).map((client, index) => client.api('POST', '/api/play/join', { code, seat: seats[index + 1].id })));
  assert.ok(joined.every(result => result.status === 200), JSON.stringify(joined));
  assert.equal((await host.api('POST', endpoint, { type: 'start' })).status, 409);
  sockets.push(...await Promise.all(clients.map(client => monitor(client, id))));
  await until(() => sockets.every(socket => socket.latest?.seats.every(seat => seat.player?.connected)) ? true : undefined, 'ten connected seats');
  assert.equal(new Set(sockets[0].latest!.seats.map(seat => seat.player!.id)).size, 10);
  assert.equal((await clients[1].api('POST', endpoint, { type: 'start' })).status, 403);
  for (const client of clients) assert.equal((await client.api('POST', endpoint, { type: 'ready', ready: true })).status, 200);
  const last = sockets[9];
  // Model a runtime restart that loses a socket before its close event is delivered.
  const durableState = server.env.ARCADE.states.get(id)!;
  for (const socket of durableState.getWebSockets(clients[9].user.id)) durableState.sockets.delete(socket);
  server.env.ARCADE.evict(id);
  assert.equal((await host.api('POST', endpoint, { type: 'start' })).status, 409);
  await last.close();
  await until(() => sockets[0].latest?.seats[9].player?.connected === false ? true : undefined, 'away seat');
  const returned = await monitor(clients[9], id);
  sockets[9] = returned;
  assert.equal((await clients[9].api('POST', endpoint, { type: 'ready', ready: true })).status, 200);

  assert.equal((await host.api('POST', endpoint, { type: 'start' })).status, 200);
  await until(() => sockets.every(socket => socket.latest?.game) ? true : undefined, 'in-game snapshots');
  const startingId = sockets[0].latest!.matchId!;
  const alliances = sockets.slice(6).map(socket => socket.latest!.game!.allegiance).sort();
  assert.deepEqual(alliances, ['carmine', 'carmine', 'ice', 'ice']);
  for (const [index, socket] of sockets.entries()) {
    const snapshot = socket.latest!;
    assert.equal(snapshot.result, undefined);
    assert.ok(!JSON.stringify(snapshot.seats).includes('allegiance'));
    assert.equal(snapshot.code === undefined, index !== 0);
    if (index < 6) {
      assert.equal(snapshot.game?.allegiance, undefined);
      assert.deepEqual(Object.keys(snapshot.game!.reactors), [seats[index].team]);
    } else {
      assert.equal(Object.keys(snapshot.game!.reactors).length, 2);
      assert.equal(snapshot.game!.charges, 3);
    }
  }
  const command = (client: Client, action: string, matchId = startingId) => client.api('POST', endpoint, { type: 'action', matchId, action });
  assert.equal((await command(host, 'emergency')).status, 422);
  assert.equal((await command(host, 'overdrive', 'stale')).status, 409);
  assert.equal((await host.api('POST', endpoint, { type: 'action', matchId: startingId, action: 'low', score: 9000 })).status, 400);
  const active = await Promise.all([
    command(clients[0], 'overdrive'), command(clients[1], 'recirculate'),
    command(clients[3], 'standard'), command(clients[4], 'emergency'), command(clients[6], 'interference'),
  ]);
  assert.ok(active.every(r => r.status === 200), JSON.stringify(active));
  const affected = sockets[6].latest!.game!.allegiance === 'ice' ? 0 : 3;
  await until(() => sockets[affected].received.find(v => v.game?.reactors[seats[affected].team!]?.interference?.status === 'active'), 'opposing reactor interference');
  assert.equal((await clients[0].api('POST', endpoint, { type: 'chat', text: 'Lower output when the heat warning hits.' })).status, 200);
  await until(() => sockets[2].latest?.chat[0], 'teammate chat');
  assert.equal(sockets[3].latest?.chat.length, 0);
  assert.equal(sockets[6].latest?.chat.length, 0);
  const old = sockets[6].latest!.game!.allegiance;
  await sockets[6].close();
  server.env.ARCADE.evict(id);
  sockets[6] = await monitor(clients[6], id);
  const rejoined = await until(() => sockets[6].latest?.game, 'reconnected saboteur');
  assert.equal(rejoined.allegiance, old);
  assert.equal(sockets[6].latest!.matchId, startingId);
  const final = await until(() => sockets[0].latest?.result, 'competitive result');
  assert.equal(final.id, startingId);
  assert.deepEqual(final.players.filter(p => p.role === 'saboteur').map(p => p.allegiance).sort(), alliances);
  assert.ok(final.game.winner);
  assert.equal(final.players.filter(p => p.won).length, 5);
  assert.ok(sockets.every(socket => socket.received.filter(v => v.phase !== 'results').every(v => !v.result)));
  await until(() => sockets[0].latest?.phase === 'results' ? true : undefined, 'results phase');
  assert.equal((await host.api('POST', endpoint, { type: 'rematch' })).status, 200);
  await until(() => sockets[0].latest?.phase === 'ready' ? true : undefined, 'same room rematch');
  assert.equal(sockets[0].latest!.id, id);
  assert.ok(sockets[0].latest!.seats.every(seat => seat.player && !seat.player.ready));
  const archived = await server.env.DB.prepare('SELECT COUNT(*) AS n FROM arcade_results WHERE id=?').bind(startingId).first<{ n: number }>();
  assert.equal(archived?.n, 1);
  assert.equal((await host.api('GET', '/api/play/records')).data.records[0].played, 1);
});

test('public directory, host handover, targeted CALLØUTS, and solo practice in either role', async t => {
  const server = await startDevServer({ timeScale: 0.012, quiet: true });
  const sockets: Awaited<ReturnType<typeof monitor>>[] = [];
  t.after(async () => { await Promise.all(sockets.map(socket => socket.close())); await server.close(); });
  const [host, guest, stranger] = await Promise.all([0, 1, 2].map(i => Client.register(server.url, 'practice_' + i)));
  const make = (mode: string, seat?: string) => host.api('POST', '/api/play/lobbies', { category: 'sabotage', mode, pool: 'all', seat });
  const open = (await make('public')).data.id;
  assert.equal((await guest.api('GET', '/api/play/lobbies?category=duel')).data.public.length, 0);
  const [listed] = (await guest.api('GET', '/api/play/lobbies?category=sabotage')).data.public;
  assert.equal(listed.id, open);
  assert.equal(listed.occupied, 1);
  assert.equal((await guest.api('POST', '/api/play/join', { id: open })).status, 200);
  assert.equal((await host.api('POST', apiPath(open), { type: 'leave' })).status, 200);
  assert.equal((await guest.api('GET', apiPath(open))).data.view.host, guest.user.id);
  assert.equal((await guest.api('POST', apiPath(open), { type: 'cancel' })).status, 200);
  assert.equal((await guest.api('GET', apiPath(open))).status, 404);

  const target = (await make('callout')).data.id;
  assert.equal((await host.api('POST', apiPath(target), { type: 'callout', playerTag: guest.user.tag })).status, 200);
  assert.equal((await stranger.api('GET', '/api/play/lobbies')).data.callouts.length, 0);
  assert.equal((await stranger.api('POST', '/api/play/join', { callout: target })).status, 404);
  assert.equal((await guest.api('GET', '/api/play/lobbies')).data.callouts[0].roomId, target);
  assert.equal((await guest.api('POST', '/api/play/join', { callout: target })).status, 200);

  for (const seat of ['ice-coolant', 'saboteur-3']) {
    const practice = await make('practice', seat);
    assert.equal(practice.status, 201, JSON.stringify(practice));
    const id = practice.data.id;
    const socket = await monitor(host, id);
    sockets.push(socket);
    const view = await until(() => socket.latest, 'practice seats');
    assert.equal(view.occupied, 10);
    assert.equal(view.seats.filter(p => p.player?.bot).length, 9);
    assert.equal(view.code, undefined);
    assert.equal((await host.api('POST', apiPath(id), { type: 'ready', ready: true })).status, 200);
    assert.equal((await host.api('POST', apiPath(id), { type: 'start' })).status, 200);
    const game = await until(() => socket.latest?.game, 'practice HUD');
    assert.equal(!!game.allegiance, seat.startsWith('saboteur'));
    const final = await until(() => socket.latest?.result, 'full practice result');
    assert.equal(final.practice, true);
    assert.equal(final.players.length, 10);
  }
  assert.equal((await host.api('GET', '/api/play/records')).data.records.length, 0);
});
