import { localAuthFixtures } from './lib/local-auth-fixtures';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { RouterProvider, match, navigate, useLocation } from './lib/router';
import { get, getToken, post, setSession, updateUser, useSession, type User, type ApiError } from './lib/api';
import { bootTelegram, inTelegram } from './lib/telegram';
import { AppShell, OfflineBanner, Toasts } from './ui/shell';
import { Loading } from './ui/layout';
import { toast } from './lib/toast';
import { AuthScreen } from './screens/AuthScreen';
import { DiscordScreen } from './screens/DiscordScreen';
import { JoinScreen, InviteScreen } from './screens/JoinScreen';
import { LibraryScreen, GameDetailScreen } from './screens/LibraryScreen';
import { RanksScreen } from './screens/RanksScreen';
import { ProfileScreen } from './screens/ProfileScreen';
import { SettingsScreen } from './screens/SettingsScreen';
import { RoomScreen } from './screens/RoomScreen';
import { ResultsScreen } from './screens/ResultsScreen';
import { AuditScreen } from './screens/AuditScreen';
import { AdminScreen } from './screens/AdminScreen';
import { BotLabScreen } from './screens/BotLabScreen';
import { ArenaHome, CalloutsScreen, TournamentsScreen } from './arena/ArenaScreens';
import { PlayScreen, CreateGameScreen, JoinGameScreen, ArenaEntry } from './arcade/PlayScreens';
import { ArcadeRoomScreen } from './arcade/RoomScreen';
import { NotFound } from './screens/NotFound';

type R = { pattern: string; render: (p: Record<string, string>) => ReactNode; shell?: boolean; public?: boolean; fixture?: boolean };

const ROUTES: R[] = [
  { pattern: '/', render: () => <ArenaHome />, shell: true, public: true },
  { pattern: '/play', render: () => <PlayScreen />, shell: true, public: true },
  { pattern: '/play/create', render: () => <CreateGameScreen />, shell: true },
  { pattern: '/play/join', render: () => <JoinGameScreen />, shell: true },
  { pattern: '/play/room/:id', render: p => <ArcadeRoomScreen key={p.id} id={p.id} />, shell: true },
  { pattern: '/play/:id', render: p => <ArenaEntry id={p.id} />, shell: true, public: true },
  { pattern: '/callouts', render: () => <CalloutsScreen />, shell: true, public: true },
  { pattern: '/tournaments', render: () => <TournamentsScreen />, shell: true, public: true },
  { pattern: '/auth', render: () => <AuthScreen />, public: true, shell: true },
  { pattern: '/auth/discord', render: () => <DiscordScreen />, public: true, fixture: true },
  { pattern: '/connect/crashout', render: () => <CrashoutLinkChoice />, public: true, fixture: true },
  { pattern: '/join', render: () => <JoinScreen />, shell: true },
  { pattern: '/j/:code', render: (p) => <InviteScreen code={p.code} />, shell: true, public: true },
  { pattern: '/sponsor', render: () => <RouteRedirect to="/tournaments" />, public: true },
  { pattern: '/sponsor/new', render: () => <RouteRedirect to="/tournaments" />, public: true },
  { pattern: '/t/:id/edit', render: (p) => <RouteRedirect to={`/t/${encodeURIComponent(p.id)}`} /> },
  { pattern: '/t/:id', render: (p) => <RoomScreen id={p.id} /> },
  { pattern: '/t/:id/results', render: (p) => <ResultsScreen id={p.id} />, shell: true },
  { pattern: '/t/:id/audit', render: (p) => <AuditScreen id={p.id} />, shell: true },
  { pattern: '/games', render: () => <LibraryScreen />, shell: true },
  { pattern: '/games/:id', render: (p) => <GameDetailScreen id={p.id} />, shell: true },
  { pattern: '/ranks', render: () => <RanksScreen />, shell: true, public: true },
  { pattern: '/me', render: () => <ProfileScreen />, shell: true, public: true },
  { pattern: '/p/:tag', render: (p) => <ProfileScreen tag={p.tag} />, shell: true },
  { pattern: '/settings', render: () => <SettingsScreen />, shell: true },
  { pattern: '/admin', render: () => <AdminScreen />, shell: true },
  { pattern: '/admin/bots', render: () => <BotLabScreen />, shell: true, fixture: true },
];

function RouteRedirect({ to }: { to: string }) {
  useEffect(() => navigate(to, { replace: true }), [to]);
  return <Loading />;
}

function CrashoutLinkChoice() {
  const session = useSession();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const token = (() => { try { return sessionStorage.getItem('crashout.link.token') ?? ''; } catch { return ''; } })();
  const flow = (() => { try { return sessionStorage.getItem('crashout.link.flow') ?? 'existing'; } catch { return 'existing'; } })();

  async function useCurrentAccount() {
    if (!token) { setError('The Crashout link has expired. Start again from the Crashout hub.'); return; }
    setBusy(true); setError('');
    try {
      await post('/api/me/crashout/link', { token });
      try {
        sessionStorage.removeItem('crashout.link.token');
        sessionStorage.removeItem('crashout.link.flow');
        sessionStorage.removeItem('crashout.link.authConfirmed');
      } catch { /* ignore */ }
      toast('Your current SABØTAGE account is now connected to Crashout.', 'good');
      navigate('/', { replace: true });
    } catch (e) {
      setError((e as ApiError).message || 'Could not connect this SABØTAGE account.');
    } finally { setBusy(false); }
  }

  async function switchAccount() {
    setBusy(true); setError('');
    try {
      await post('/api/auth/logout');
      try { sessionStorage.setItem('crashout.link.authConfirmed', '1'); } catch { /* ignore */ }
      setSession(null);
      navigate(flow === 'create' ? '/auth?mode=signup&next=%2F' : '/auth?next=%2F', { replace: true });
    } catch (e) {
      setError((e as ApiError).message || 'Could not safely sign out. Try again.');
    } finally { setBusy(false); }
  }

  if (!session) {
    try { sessionStorage.setItem('crashout.link.authConfirmed', '1'); } catch { /* ignore */ }
    queueMicrotask(() => navigate(flow === 'create' ? '/auth?mode=signup&next=%2F' : '/auth?next=%2F', { replace: true }));
    return <Loading />;
  }

  return (
    <main className="social-page">
      <div className="eyebrow">CRASHOUT CONNECTION / ACCOUNT SELECTION</div>
      <h1>ALREADY <em>SIGNED IN.</em></h1>
      <p className="social-lead">
        SABØTAGE is currently signed in as <b>{session.user.name}</b> (Player #{session.user.tag}).
        {flow === 'create' ? ' You chose to create a new SABØTAGE account from Crashout.' : ' You chose to link an existing SABØTAGE account from Crashout.'}
        {' '}Choose whether to connect this current player or sign out and use a different SABØTAGE account. Nothing is merged.
      </p>
      {error && <div className="auth-error" role="alert">{error}</div>}
      <div className="settings-card">
        <button className="primary" disabled={busy || !token} onClick={() => void useCurrentAccount()}>
          {busy ? 'WORKING...' : 'USE THIS SABØTAGE ACCOUNT'}
        </button>
        <button className="social-action" disabled={busy} onClick={() => void switchAccount()}>
          {flow === 'create' ? 'SIGN OUT & CREATE A NEW ACCOUNT' : 'SIGN OUT & CHOOSE ANOTHER ACCOUNT'}
        </button>
      </div>
    </main>
  );
}

function Routes() {
  const session = useSession();
  const { path } = useLocation();
  const [booting, setBooting] = useState(inTelegram());
  const linkInFlight = useRef<string | null>(null);
  const token = session?.token;

  useEffect(() => {
    if (!token) return;
    let active = true;
    void get<{ user: User }>('/api/me').then(({ user }) => {
      if (active && getToken() === token) updateUser(user);
    }).catch(() => { /* Protected requests handle expired or unavailable sessions. */ });
    return () => { active = false; };
  }, [token]);

  // The one-time token is carried in the URL fragment so it is never sent to
  // the SABØTAGE web server or included in HTTP referrers. Move it to tab-scoped
  // storage before the protected-route redirect can replace the URL.
  const fragment = new URLSearchParams(window.location.hash.replace(/^#/, ''));
  const incomingLinkToken = localAuthFixtures ? fragment.get('crashout_link') : null;
  if (incomingLinkToken && /^[a-f0-9]{64}$/.test(incomingLinkToken)) {
    try {
      sessionStorage.setItem('crashout.link.token', incomingLinkToken);
      sessionStorage.setItem('crashout.link.flow', fragment.get('crashout_flow') === 'create' ? 'create' : 'existing');
      sessionStorage.removeItem('crashout.link.authConfirmed');
    } catch {
      // If tab storage is unavailable, the user can restart linking from Crashout.
    }
    window.history.replaceState(null, '', window.location.pathname + window.location.search);
  }

  useEffect(() => {
    if (!localAuthFixtures) return;
    let token = '';
    try { token = sessionStorage.getItem('crashout.link.token') ?? ''; } catch { return; }
    if (!token) return;
    if (!session) {
      if (path === '/auth') return;
      try {
        const signup = sessionStorage.getItem('crashout.link.flow') === 'create';
        sessionStorage.setItem('crashout.link.authConfirmed', '1');
        navigate(signup ? '/auth?mode=signup&next=%2F' : '/auth?next=%2F', { replace: true });
      } catch { /* Tab storage is unavailable. */ }
      return;
    }
    let authConfirmed = false;
    try {
      authConfirmed = sessionStorage.getItem('crashout.link.authConfirmed') === '1';
    } catch { /* ignore */ }
    if (!authConfirmed) {
      navigate('/connect/crashout', { replace: true });
      return;
    }
    if (linkInFlight.current === token) return;
    linkInFlight.current = token;
    post<{ ok: boolean; linked: boolean }>('/api/me/crashout/link', { token })
      .then(() => toast('Your SABØTAGE account is now connected to Crashout.', 'good'))
      .catch((error) => toast((error as ApiError).message || 'Crashout could not complete the account link. Start again from the hub.', 'error'))
      .finally(() => {
        try {
          sessionStorage.removeItem('crashout.link.token');
          sessionStorage.removeItem('crashout.link.flow');
          sessionStorage.removeItem('crashout.link.authConfirmed');
        } catch { /* tab storage may be unavailable */ }
        linkInFlight.current = null;
      });
  }, [session?.user.id, incomingLinkToken]);

  useEffect(() => {
    if (!booting) return;
    bootTelegram(!!session).then((start) => {
      setBooting(false);
      const code = start?.startsWith('link_') ? '' : start?.replace(/^join[_-]?/i, '').toUpperCase().replace(/[^A-Z0-9]/g, '');
      if (code && code.length >= 6) navigate(session ? `/j/${code}` : `/auth?next=${encodeURIComponent(`/j/${code}`)}`, { replace: true });
      else if (!session && path === '/') navigate('/auth', { replace: true });
    });
  }, [booting, session]);

  if (booting) return <Loading label="Opening SABØTAGE in Telegram" />;

  for (const r of ROUTES) {
    if (r.fixture && !localAuthFixtures) continue;
    const params = match(r.pattern, path);
    if (!params) continue;
    if (!r.public && !session) {
      const next = encodeURIComponent(window.location.pathname + window.location.search);
      let createFlow = false;
      try { createFlow = sessionStorage.getItem('crashout.link.flow') === 'create'; } catch { /* ignore */ }
      const mode = createFlow ? 'mode=signup&' : '';
      try { sessionStorage.setItem('crashout.link.authConfirmed', '1'); } catch { /* ignore */ }
      queueMicrotask(() => navigate(`/auth?${mode}next=${next}`, { replace: true }));
      return <Loading />;
    }
    const body = r.render(params);
    return r.shell ? <AppShell>{body}</AppShell> : <>{body}</>;
  }
  return session ? (
    <AppShell>
      <NotFound />
    </AppShell>
  ) : (
    <NotFound />
  );
}

export function App() {
  return (
    <RouterProvider>
      <OfflineBanner />
      <Routes />
      <Toasts />
    </RouterProvider>
  );
}
