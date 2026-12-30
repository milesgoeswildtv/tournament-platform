import type { ArcadeResult } from '../../../shared/src/arcade/protocol';
import type { Env } from '../env';

const productionGateway = 'https://qcmfnkuyinhfdxnuvneb.supabase.co/functions/v1/network-game-events';

export function networkMatchEvents(result: ArcadeResult, category: string) {
  if (result.practice) return [];
  const occurredAt = new Date(result.endedAt).toISOString();
  return result.players.filter(player => !player.bot && !player.left).flatMap(player => {
    const types = player.won ? ['match_completed', 'role_played', 'match_won'] : ['match_completed', 'role_played'];
    return types.map(type => ({
      source: 'shyst',
      version: 1,
      id: `${result.id}:${player.id}:${type}`,
      match: result.id,
      player: player.id,
      type: 'shyst.' + type,
      occurred_at: occurredAt,
      ...(type === 'role_played' ? { objective: player.role } : {}),
      metadata: { mode: result.game.gameId, category, role: player.role },
    }));
  });
}

export async function deliverNetworkMatch(env: Env, result: ArcadeResult, category: string) {
  const key = env.CRASHOUT_SHYST_ADAPTER_KEY;
  if (env.CRASHOUT_ARCADE_PROGRESS !== '1' || !key || Date.now() - result.endedAt > 9 * 60 * 1000) return;
  const endpoint = env.CRASHOUT_NETWORK_EVENTS_URL || productionGateway;
  await Promise.all(networkMatchEvents(result, category).map(async event => {
    const response = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-crashout-destination': event.source,
        'x-crashout-adapter-key': key,
      },
      body: JSON.stringify(event),
      signal: AbortSignal.timeout(3000),
    });
    if (response.ok || response.status === 403 || response.status === 422) return;
    if (response.status >= 500 || response.status === 429) throw new Error('Network event delivery will retry');
    console.warn('Network event rejected', { type: event.type, status: response.status });
  }));
}
