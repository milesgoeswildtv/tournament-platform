import { useEffect, useState, type FormEvent } from 'react';
import { formats, gameCatalog, gamesFor, isArcadeGame, isCategory, matchmaking, seatsFor, type ArcadeGameId, type CategoryId, type Matchmaking } from '@shared/arcade/catalog';
import type { IncomingCallout, LobbySummary } from '@shared/arcade/protocol';
import { ArenaArt, ArenaHeading } from '../arena/ArenaScreens';
import { categories } from '../arena/catalog';
import { get, post } from '../lib/api';
import { Link, navigate, useLocation } from '../lib/router';
import { useLoad } from '../lib/useLoad';
import { Button } from '../ui/controls';
import { GameBriefing, GameCover, GameLinks } from '../screens/LibraryScreen';
import s from '../arena/arena.module.css';
import p from './play.module.css';

export const gameNames = (pool: readonly ArcadeGameId[]) => pool.map(id => gameCatalog[id]?.title ?? id).join(' · ');
const choices = Object.keys(formats) as CategoryId[];

export function PlayScreen() {
  return (
    <main className={s.screen}>
      <ArenaHeading title="Play" description="Open a lobby or take a seat in an existing game." />
      <div className={s.twoColumns}>
        <section className={s.panel}>
          <h2>Create Game</h2>
          <p>Pick a game pool and choose how to fill the room.</p>
          <div className={s.actionRow}><Button to="/play/create" variant="primary">Create Game</Button></div>
        </section>
        <section className={s.panel}>
          <h2>Join Game</h2>
          <p>Browse public rooms, accept a CALLØUT, or enter an invite code.</p>
          <div className={s.actionRow}><Button to="/play/join">Join Game</Button></div>
        </section>
      </div>
      <div className={s.actionRow}><Button to="/games">Game Library</Button></div>
    </main>
  );
}

export function PoolChoices({ category, mode, selected, onChange, disabled }: {
  category: CategoryId; mode: Matchmaking; selected: ArcadeGameId[]; onChange(ids: ArcadeGameId[]): void; disabled?: boolean;
}) {
  const approved = gamesFor(category, mode);
  return <div className={s.stack}>
    {approved.map(game => <div className={p.poolRow} key={game.id}>
      <label className={p.gameChoice}>
        <input type="checkbox" checked={selected.includes(game.id)} disabled={disabled}
          onChange={event => onChange(event.target.checked ? [...selected, game.id] : selected.filter(id => id !== game.id))} />
        <GameCover id={game.id} size={36} />
        <span className={p.choiceCopy}><strong>{game.title}</strong><small>{game.description}</small></span>
      </label>
      <details className={p.choiceBriefing}>
        <summary aria-label={'Briefing for ' + game.title}>Briefing</summary>
        <GameBriefing id={game.id} />
      </details>
    </div>)}
    {approved.length > 0 && <div className={s.actionRow}>
      <Button disabled={disabled} onClick={() => onChange(approved.map(game => game.id))}>Select all available games</Button>
    </div>}
  </div>;
}

export function CreateGameScreen() {
  const { search } = useLocation();
  const requestCategory = search.get('category');
  const [category, setCategory] = useState<CategoryId>(() => isCategory(requestCategory) ? requestCategory : 'sabotage');
  const [pool, setPool] = useState<ArcadeGameId[]>(() => {
    const id = search.get('game');
    return isArcadeGame(id) && gamesFor(category).some(game => game.id === id) ? [id] : [];
  });
  const [mode, setMode] = useState<Matchmaking>('private');
  const [seat, setSeat] = useState('');
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const sitting = formats[category];
  const approved = gamesFor(category);
  const supported = (Object.keys(matchmaking) as Matchmaking[]).filter(option => pool.length
    ? pool.every(id => gameCatalog[id].matchmaking.some(entry => entry === option)) : approved.some(game => game.matchmaking.some(entry => entry === option)));

  async function create(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!pool.length || !supported.includes(mode) || pending) return;
    setPending(true);
    setError('');
    try {
      const room = await post<{ id: string }>('/api/play/lobbies', { category, mode, pool, seat: seat || undefined });
      navigate(`/play/room/${room.id}`);
    } catch (cause) {
      setError((cause as Error).message);
    } finally {
      setPending(false);
    }
  }

  return (
    <main className={s.screen}>
      <ArenaHeading title="Create Game"><Link className={s.back} to="/play">‹ Back to Play</Link></ArenaHeading>
      <form className={s.stack} onSubmit={create}>
        <section className={s.panel}>
          <h2>Category</h2>
          <div className={s.categoryPicker}>
            {choices.map(id => <button key={id} type="button" className={s.choice} aria-pressed={category === id} data-arena={id}
              onClick={() => { if (category !== id) { setCategory(id); setPool([]); setMode('private'); setSeat(''); setError(''); } }}>
              {formats[id].title}<small>{formats[id].competitors} competitors{formats[id].saboteurs ? ` · ${formats[id].saboteurs} saboteurs` : ''}</small>
            </button>)}
          </div>
        </section>
        <section className={s.panel}>
          <h2>Game library</h2>
          {approved.length > 0 ? <>
            <p>Select one game or build a pool. The room picks from your pool at launch.</p>
            <PoolChoices category={category} mode={mode} selected={pool} onChange={setPool} />
          </> : <p>There are no released {sitting.title} games yet.</p>}
        </section>
        {approved.length > 0 && <section className={s.panel}>
          <h2>Fill your lobby</h2>
          <div className={s.accessGrid}>
            {supported.map(option => <button key={option} type="button" className={s.choice} aria-pressed={mode === option} onClick={() => setMode(option)}>
              {matchmaking[option]}
            </button>)}
          </div>
          <label className={p.field}>Your starting seat
            <select value={seat} onChange={event => setSeat(event.target.value)}>
              <option value="">First available seat</option>
              {seatsFor(category).map(position => <option key={position.id} value={position.id}>
                {position.team ? `${position.team.toUpperCase()} · ` : ''}{position.label}
              </option>)}
            </select>
          </label>
          <div className={s.actionRow}>
            <Button type="submit" variant="primary" busy={pending} disabled={!pool.length || !supported.includes(mode)}>Create lobby</Button>
          </div>
          {error && <p role="alert">{error}</p>}
        </section>}
      </form>
    </main>
  );
}

type Directory = { public: LobbySummary[]; mine: LobbySummary[]; callouts: IncomingCallout[] };

export function JoinGameScreen() {
  const { search } = useLocation();
  const [filter, setFilter] = useState<CategoryId | ''>('');
  const [code, setCode] = useState(search.get('code') ?? '');
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const query = useLoad(() => get<Directory>('/api/play/lobbies'));
  useEffect(() => {
    const timer = window.setInterval(() => { if (document.visibilityState === 'visible') void query.reload(); }, 6000);
    return () => window.clearInterval(timer);
  }, [query.reload]);

  async function join(input: { id?: string; code?: string; callout?: string }) {
    if (pending) return;
    setPending(true);
    setError('');
    try {
      const room = await post<{ id: string }>('/api/play/join', input);
      navigate(`/play/room/${room.id}`);
    } catch (cause) {
      setError((cause as Error).message);
      void query.reload();
    } finally {
      setPending(false);
    }
  }

  const rows = query.data?.public.filter(room => !filter || room.category === filter) ?? [];
  return (
    <main className={s.screen}>
      <ArenaHeading title="Join Game"><Link className={s.back} to="/play">‹ Back to Play</Link></ArenaHeading>
      <section className={s.panel}>
        <h2>Invite code</h2>
        <form className={s.actionRow} onSubmit={event => { event.preventDefault(); void join({ code }); }}>
          <label className={p.field}><span className="sr-only">Invite code</span>
            <input value={code} onChange={event => setCode(event.target.value.toUpperCase())} required minLength={8} maxLength={12}
              autoCapitalize="characters" autoComplete="off" spellCheck={false} placeholder="8-character code" />
          </label>
          <Button variant="primary" type="submit" busy={pending}>Join by code</Button>
        </form>
        {error && <p role="alert">{error}</p>}
      </section>
      {query.error && <section className={s.panel} role="alert">
        <p>{query.error.message}</p><div className={s.actionRow}><Button onClick={() => void query.reload()}>Retry directory</Button></div>
      </section>}
      {query.data?.mine.length ? <section className={s.panel}>
        <h2>Your lobbies</h2>
        {query.data.mine.map(room => <div className={p.directoryRow} key={room.id}>
          <div><strong>{gameNames(room.pool)}</strong><p>{formats[room.category].title} · {room.occupied}/{room.capacity} seats</p></div>
          <Button to={`/play/room/${room.id}`}>Return to lobby</Button>
        </div>)}
      </section> : null}
      <section className={s.panel} id="incoming">
        <h2>Incoming CALLØUTS</h2>
        {query.data?.callouts.map(invite => <div className={p.directoryRow} key={invite.roomId}>
          <div><strong>{invite.host}</strong><p>{gameNames(invite.pool)}</p></div>
          <Button busy={pending} onClick={() => void join({ callout: invite.roomId })}>Accept CALLØUT</Button>
        </div>)}
        {query.data?.callouts.length === 0 && <p>No incoming lobby challenges.</p>}
      </section>
      <section className={s.panel}>
        <h2>Public lobbies</h2>
        <label className={p.field}>Filter by category
          <select value={filter} onChange={event => setFilter(isCategory(event.target.value) ? event.target.value : '')}>
            <option value="">All categories</option>
            {choices.map(category => <option key={category} value={category}>{formats[category].title}</option>)}
          </select>
        </label>
        {query.loading && !query.data && <p role="status">Finding lobbies…</p>}
        {query.data && rows.length === 0 && <p>No open public lobbies in this selection.</p>}
        {rows.map(room => <div className={p.directoryRow} key={room.id}>
          <div>
            <strong>{gameNames(room.pool)}</strong>
            <p>{formats[room.category].title} · {room.occupied}/{room.capacity} occupied · {room.capacity - room.occupied} available</p>
          </div>
          <Button busy={pending} disabled={room.occupied === room.capacity} onClick={() => void join({ id: room.id })}>Join lobby</Button>
        </div>)}
      </section>
    </main>
  );
}

export function ArenaEntry({ id }: { id: string }) {
  const category = categories.find(entry => entry.id === id);
  if (!category) return <main className={s.screen}><ArenaHeading title="Arena not found" /><Link to="/play">Back to Play</Link></main>;
  return (
    <main className={s.screen}>
      <Link className={s.back} to="/play">‹ Back to Play</Link>
      <header className={s.categoryHero} data-arena={category.id}>
        <ArenaArt category={category} />
        <div><span className={s.micro}>{category.players}</span><h1 className={s.display}>{category.title}</h1><p>{category.description}</p></div>
      </header>
      <section className={s.panel}>
        <h2>Game library</h2>
        <GameLinks category={category.id} />
        {gamesFor(category.id).length === 0 && <p>There are no released games in this category yet.</p>}
        <div className={s.actionRow}>
          {gamesFor(category.id).length > 0 && <Button variant="primary" to={`/play/create?category=${category.id}`}>Create Game</Button>}
          <Button to="/play/join">Join Game</Button>
        </div>
      </section>
    </main>
  );
}
