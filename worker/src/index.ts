import { GAME_META } from '../../shared/src/index';
import { login, logout, register, setPasswordLogin, startTelegramLink, telegramAuth, updateMe } from './auth';
import { completeCrashoutLink } from './crashout-link';
import { crashoutCallback, crashoutExchange, crashoutSsoMissing, crashoutStart } from './crashout-oidc';
import { telegramWebhook } from './bot';
import { discordCallback, discordComplete, discordConfigured, discordExchange, discordStart } from './discord';
import type { Env } from './env';
import { HttpError, Router, corsHeaders, json } from './http';
import { leaderboard, markNotificationsRead, me, notifications, playerProfile } from './players';
import { issueAdminKey, redeemAdminKey } from './admin-keys';
import {
  createTournament,
  currentInvite,
  getTournament,
  inviteInfo,
  joinTournament,
  leaveTournament,
  listTournaments,
  regenerateInvite,
  roomSocket,
  tournamentAudit,
  tournamentResults,
  updateConfig,
  adminTournaments,
} from './tournaments';

export { TournamentRoom } from './room';

const legacyAccountRoutes = new Set([
  '/api/auth/register', '/api/auth/login', '/api/auth/telegram',
  '/api/auth/discord/start', '/api/auth/discord/callback', '/api/auth/discord/exchange', '/api/auth/discord/complete',
  '/api/me/password', '/api/me/telegram/link', '/api/me/crashout/link',
]);

function localAuthFixtures(url: URL, env: Env) {
  return env.ENVIRONMENT === 'development' && ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
}

const router = new Router()
  .get('/api/health', ({ env }) => json({
    ok: true,
    env: env.ENVIRONMENT,
    time: Date.now(),
    telegram: !!env.TELEGRAM_BOT_TOKEN,
    integrations: {
      crashoutLinkAdapterConfigured: Boolean(
        env.CRASHOUT_SHYST_ADAPTER_KEY && env.CRASHOUT_SHYST_ADAPTER_KEY.length >= 32,
      ),
    },
  }))
  .get('/api/games', () => json({ games: Object.values(GAME_META) }))
  // accounts
  .post('/api/auth/register', register)
  .post('/api/auth/login', login)
  .post('/api/auth/logout', logout)
  .post('/api/auth/telegram', telegramAuth)
  .get('/api/auth/providers', ({ env, url }) => {
    const fixtures = localAuthFixtures(url, env);
    return json({
      discord: fixtures && discordConfigured(env),
      crashout: crashoutSsoMissing(env).length === 0,
      ...(fixtures ? { crashoutMissing: crashoutSsoMissing(env) } : {}),
      telegram: { enabled: fixtures && !!env.TELEGRAM_BOT_TOKEN, bot: fixtures ? env.TELEGRAM_BOT_USERNAME ?? null : null },
    });
  })
  .post('/api/auth/discord/start', discordStart)
  .get('/api/auth/discord/callback', discordCallback)
  .post('/api/auth/discord/exchange', discordExchange)
  .post('/api/auth/discord/complete', discordComplete)
  .get('/api/me', me)
  .patch('/api/me', updateMe)
  .post('/api/me/password', setPasswordLogin)
  .post('/api/me/admin/redeem', redeemAdminKey)
  .post('/api/admin/keys', issueAdminKey)
  .post('/api/me/telegram/link', startTelegramLink)
  .post('/api/me/crashout/link', completeCrashoutLink)
  .post('/api/auth/crashout/start', crashoutStart)
  .get('/api/auth/crashout/callback', crashoutCallback)
  .post('/api/auth/crashout/exchange', crashoutExchange)
  .get('/api/me/notifications', notifications)
  .post('/api/me/notifications/read', markNotificationsRead)
  .get('/api/players/:tag', playerProfile)
  .get('/api/leaderboard', leaderboard)
  // tournaments
  .get('/api/tournaments', listTournaments)
  .post('/api/tournaments', createTournament)
  .get('/api/tournaments/:id', getTournament)
  .patch('/api/tournaments/:id/config', updateConfig)
  .post('/api/tournaments/:id/leave', leaveTournament)
  .get('/api/tournaments/:id/invite', currentInvite)
  .post('/api/tournaments/:id/invite', regenerateInvite)
  .get('/api/tournaments/:id/ws', roomSocket)
  .get('/api/tournaments/:id/results', tournamentResults)
  .get('/api/tournaments/:id/audit', tournamentAudit)
  .get('/api/invites/:code', inviteInfo)
  .post('/api/join', joinTournament)
  .get('/api/admin/tournaments', adminTournaments)
  // telegram
  .post('/api/telegram/webhook', telegramWebhook);

export default {
  async fetch(req: Request, env: Env, exec: ExecutionContext): Promise<Response> {
    const url = new URL(req.url);
    const cors = corsHeaders(req, env);
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
    try {
      if (!localAuthFixtures(url, env) && legacyAccountRoutes.has('/' + url.pathname.split('/').filter(Boolean).join('/'))) {
        throw new HttpError(404, 'not_found', 'Not found.');
      }
      const m = router.match(req.method, url.pathname);
      if (!m) throw new HttpError(404, 'not_found', 'Not found.');
      const res = await m.handler({ req, env, exec, params: m.params, url });
      if (res.status === 101) return res;
      for (const [k, v] of Object.entries(cors)) res.headers.set(k, v);
      return res;
    } catch (e) {
      if (e instanceof HttpError) {
        return json({ error: e.code, message: e.message, details: e.details }, e.status, cors);
      }
      console.error(e);
      return json({ error: 'server_error', message: 'Something went wrong.' }, 500, cors);
    }
  },
};
