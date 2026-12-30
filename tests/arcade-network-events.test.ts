import test from 'node:test';
import assert from 'node:assert/strict';
import type { ArcadeResult } from '../shared/src/arcade/protocol';
import type { Env } from '../worker/src/env';
import { deliverNetworkMatch, networkMatchEvents } from '../worker/src/arcade/network-events';

const result = {
  id: 'match-fixture',
  endedAt: Date.now(),
  game: { gameId: 'meltdown' },
  practice: false,
  players: [
    { id: 'winner', role: 'competitor', won: true, left: false, bot: false },
    { id: 'left', role: 'competitor', won: false, left: true, bot: false },
    { id: 'bot', role: 'saboteur', won: false, left: false, bot: true },
  ],
} as ArcadeResult;

test('publishes stable match, role and win facts for an eligible server result', () => {
  const events = networkMatchEvents(result, 'sabotage');
  assert.deepEqual(events.map(event => event.type), ['shyst.match_completed', 'shyst.role_played', 'shyst.match_won']);
  assert.ok(events.every(event => event.player === 'winner' && event.match === result.id));
  assert.equal(events[1].objective, 'competitor');
  assert.deepEqual(events, networkMatchEvents(result, 'sabotage'));
  assert.deepEqual(networkMatchEvents({ ...result, practice: true }, 'sabotage'), []);
});

test('retries deliver the same facts and server credential', async t => {
  const env = { CRASHOUT_SHYST_ADAPTER_KEY: 'test-adapter-key', CRASHOUT_ARCADE_PROGRESS: '1' } as Env;
  const sends: unknown[] = [];
  let unavailable = true;
  t.mock.method(globalThis, 'fetch', async (_url, request) => {
    sends.push(JSON.parse(request.body));
    assert.equal(request.headers['x-crashout-adapter-key'], env.CRASHOUT_SHYST_ADAPTER_KEY);
    return new Response(null, { status: unavailable ? 503 : 200 });
  });
  await assert.rejects(deliverNetworkMatch(env, result, 'sabotage'), /will retry/);
  unavailable = false;
  await deliverNetworkMatch(env, result, 'sabotage');
  assert.deepEqual(sends.slice(0, 3), sends.slice(3));
});
