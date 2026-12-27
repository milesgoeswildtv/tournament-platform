import assert from 'node:assert/strict';
import { test } from 'node:test';
import { setTimeout as pause } from 'node:timers/promises';
import WebSocket from 'ws';
import { startDevServer } from '../dev/server';
import { formats, gameCatalog, gamesFor, seatsFor, type CategoryId } from '../shared/src/arcade/catalog';
import type { LobbyView, RoundGameView } from '../shared/src/arcade/protocol';
import { GAME_IDS } from '../shared/src/types';
import { DECODE_PUZZLES } from '../shared/src/games/decodeLibrary';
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

test('every original game runs through the competitive arcade in both supported formats', async t => {
  const server = await startDevServer({ timeScale: 0.05, quiet: true });
  const sockets: Awaited<ReturnType<typeof monitor>>[] = [];
  t.after(async () => { await Promise.all(sockets.map(socket => socket.close())); await server.close(); });
  const players = await Promise.all([0, 1, 2, 3].map(i => Client.register(server.url, 'library_' + i)));
  const [host] = players;
  const catalog = await host.api('GET', '/api/play/games');
  assert.deepEqual(new Set(catalog.data.games.map((game: { id: string }) => game.id)), new Set([...GAME_IDS, 'meltdown']));
  assert.deepEqual(gamesFor('duel').map(game => game.id), [...GAME_IDS]);
  assert.deepEqual(gamesFor('ffa').map(game => game.id), [...GAME_IDS]);
  assert.deepEqual(gamesFor('sabotage').map(game => game.id), ['meltdown']);
  assert.equal((await host.api('POST', '/api/play/lobbies', { category: 'duel', mode: 'practice', pool: ['decode'] })).status, 400);

  for (const category of ['duel', 'ffa'] as const satisfies readonly CategoryId[]) {
    const participants = players.slice(0, formats[category].competitors);
    const created = await host.api('POST', '/api/play/lobbies', { category, mode: 'private', pool: 'all' });
    assert.equal(created.status, 201, JSON.stringify(created.data));
    const id = created.data.id;
    const endpoint = apiPath(id);
    const initial = (await host.api('GET', endpoint)).data.view as LobbyView;
    assert.deepEqual(initial.pool, [...GAME_IDS]);
    const room = await monitor(host, id);
    sockets.push(room);
    assert.equal((await host.api('POST', endpoint, { type: 'start' })).status, 409);
    for (const player of participants.slice(1)) {
      assert.equal((await player.api('POST', '/api/play/join', { code: initial.code })).status, 200);
    }
    const views = [room, ...await Promise.all(participants.slice(1).map(player => monitor(player, id)))];
    sockets.push(...views.slice(1));
    await until(() => room.latest?.seats.every(seat => seat.player?.connected) ? true : undefined, 'all seats connected');

    for (const gameId of GAME_IDS) {
      const edit = await host.api('POST', endpoint, { type: 'pool', pool: [gameId] });
      assert.equal(edit.status, 200, JSON.stringify(edit.data));
      for (const player of participants) {
        assert.equal((await player.api('POST', endpoint, { type: 'ready', ready: true })).status, 200);
      }
      const launch = await host.api('POST', endpoint, { type: 'start' });
      assert.equal(launch.status, 200, JSON.stringify(launch.data));
      assert.equal(launch.data.view.selectedGame, gameId);
      const matchId: string = launch.data.view.matchId;
      let lastRound = 0;
      let accepted = 0;
      while (true) {
        const snapshot = await until(() => {
          const current = room.latest;
          if (current?.result?.id === matchId) return current;
          const live = current?.game;
          return current?.matchId === matchId && live?.gameId === gameId
            && live.phase === 'round' && live.stage.round > lastRound ? current : undefined;
        }, category + ' ' + gameId + ' next round');
        if (snapshot.result) break;
        const live = snapshot.game as RoundGameView;
        lastRound = live.stage.round;
        const submit = (player: Client, input: unknown, round = lastRound) =>
          player.api('POST', endpoint, { type: 'action', matchId, action: { round, input } });

        let answer: string | undefined;
        if (gameId === 'decode' || gameId === 'speedrun') {
          // Test-only fixture access. The public board must lack these server fields.
          const state = server.env.ARCADE.states.get(id)!;
          const persisted = await state.storage.get<{ match: { runtime: { board: { puzzleIndex: number; task: { answer: string } } } } }>('lobby');
          const board = persisted!.match.runtime.board;
          answer = gameId === 'decode' ? DECODE_PUZZLES[board.puzzleIndex].answer : board.task.answer;
          assert.equal(Object.hasOwn(live.stage.public as object, 'puzzleIndex'), false);
          assert.equal(Object.hasOwn((live.stage.public as any).task ?? {}, 'answer'), false);
          assert.equal(live.stage.reveal, null);
        }
        if (gameId === 'zero-hour') {
          assert.equal((await submit(host, { value: 21 }, 0)).status, 422);
          assert.equal((await submit(host, { value: 1000 })).status, 422);
          assert.equal((await submit(host, { value: 21 })).status, 200);
          accepted++;
          const guest = await until(() => {
            const game = views[1].latest?.game;
            return game?.gameId === 'zero-hour' && game.stage.submittedCount === 1 ? game : undefined;
          }, 'private number projection');
          assert.equal((guest.me.private as { value: number | null }).value, null);
          assert.equal(Object.hasOwn(guest.stage.public as object, 'values'), false);
        }

        for (const [index, player] of participants.entries()) {
          if (index === 0 && gameId === 'zero-hour') continue;
          const active = views[index].latest?.game as RoundGameView | undefined;
          if (active?.phase !== 'round' || active.stage.round !== lastRound || active.me.status !== 'alive') continue;
          const hand = active.me.private as { number?: number } | null;
          const inputs = {
            'guess-color': { color: ['red', 'green', 'blue', 'white'][index] },
            'zero-hour': { value: 35 + index },
            'high-low': { type: 'call', side: (hand?.number ?? 0) >= 50 ? 'high' : 'low' },
            decode: { guess: answer }, 'suited-up': { suit: ['spade', 'diamond', 'club', 'heart'][index] },
            'pressure-cooker': { type: 'cashout' }, speedrun: { answer },
            flood: { platform: index % (live.stage.public as any).platforms },
            'wrong-way': { route: ['left', 'up', 'right', 'down'][index] },
          };
          const submitted = await submit(player, inputs[gameId]);
          assert.equal(submitted.status, 200, category + ' ' + gameId + ' ' + JSON.stringify(submitted.data));
          accepted++;
        }
      }
      assert.ok(accepted > 0, 'at least one verified action for ' + gameId);
      const final = room.latest!.result!;
      assert.equal(final.game.gameId, gameId);
      assert.equal(final.game.schema, 'arcade.rounds.result.v1');
      if (final.game.gameId === 'meltdown') throw new Error('Wrong game result');
      assert.equal(new Set(final.game.ranking).size, participants.length);
      assert.equal(final.players.length, participants.length);
      assert.equal(final.players.filter(player => player.won).length, final.game.winners.length);
      assert.deepEqual(final.players.map(player => player.allegiance), participants.map(() => undefined));
      assert.equal((await host.api('POST', endpoint, { type: 'rematch' })).status, 200);
      await until(() => room.latest?.phase === 'ready' && room.latest?.seats.every(seat => !seat.player?.ready) ? true : undefined, 'rematch readiness reset');
    }
    await Promise.all(views.map(view => view.close()));
  }
  const records = await host.api('GET', '/api/play/records');
  assert.deepEqual(new Set(records.data.games.map((row: { gameId: string }) => row.gameId)), new Set(GAME_IDS));
  assert.equal(records.data.games.length, GAME_IDS.length * 2);
  assert.equal(records.data.records.reduce((sum: number, row: { played: number }) => sum + row.played, 0), GAME_IDS.length * 2);
  assert.ok(GAME_IDS.every(id => gameCatalog[id].categories.length === 2));
});

test('synchronized launch waits for each client and recovers after a load timeout', async t => {
  const server = await startDevServer({ timeScale: 0.05, quiet: true });
  const sockets: Awaited<ReturnType<typeof monitor>>[] = [];
  t.after(async () => { await Promise.all(sockets.map(socket => socket.close())); await server.close(); });
  const [host, guest] = await Promise.all([0, 1].map(i => Client.register(server.url, 'loading_' + i)));
  const created = await host.api('POST', '/api/play/lobbies', { category: 'duel', mode: 'public', pool: ['zero-hour', 'high-low'] });
  assert.equal(created.status, 201);
  const id = created.data.id;
  const endpoint = apiPath(id);
  assert.equal((await guest.api('POST', '/api/play/join', { id })).status, 200);
  sockets.push(...await Promise.all([host, guest].map(player => monitor(player, id))));
  const [owner, visitor] = sockets;
  const ready = async () => {
    for (const player of [host, guest]) {
      assert.equal((await player.api('POST', endpoint, { type: 'ready', ready: true })).status, 200);
    }
    const started = await host.api('POST', endpoint, { type: 'start', synchronize: true });
    assert.equal(started.status, 200);
    assert.ok(['zero-hour', 'high-low'].includes(started.data.view.selectedGame));
    return started.data.view.matchId as string;
  };
  const acknowledge = (player: Client, matchId: string) => player.api('POST', endpoint, { type: 'prepared', matchId });
  const first = await ready();
  assert.equal((await acknowledge(host, 'wrong-match')).status, 409);
  assert.equal((await acknowledge(host, first)).status, 200);
  assert.equal((await acknowledge(host, first)).status, 200);
  await until(() => visitor.latest?.preparation?.loaded === 1 ? true : undefined, 'one preparation');
  assert.equal(visitor.latest!.preparation?.me, false);
  await pause(280);
  assert.equal(owner.latest?.phase, 'loading');
  assert.equal(owner.latest?.game, undefined);
  await until(() => owner.latest?.reason?.includes('finish loading') ? true : undefined, 'loading timeout');
  assert.equal(owner.latest?.phase, 'ready');
  assert.ok(owner.latest?.seats.every(seat => !seat.player?.ready));

  const next = await ready();
  assert.notEqual(first, next);
  assert.equal((await acknowledge(guest, first)).status, 409);
  assert.equal((await acknowledge(guest, next)).status, 200);
  assert.equal((await acknowledge(host, next)).status, 200);
  const playing = await until(() => owner.latest?.phase === 'playing' && owner.latest.matchId === next ? owner.latest : undefined, 'synchronized match');
  assert.equal(playing.selectedGame, playing.game?.gameId);
});
