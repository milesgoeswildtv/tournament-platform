import { useState, type FormEvent, type ReactNode } from 'react';
import { get, useSession, type TournamentSummary } from '../lib/api';
import { STATUS } from '../lib/format';
import { network } from '../lib/network';
import { Link } from '../lib/router';
import { useLoad } from '../lib/useLoad';
import { Button } from '../ui/controls';
import { Icon } from '../ui/Icon';
import { NotFound } from '../screens/NotFound';
import { accessPaths, categories, type Category } from './catalog';
import { ArenaSeats } from './Seats';
import s from './arena.module.css';

export function ArenaHeading({ title, description, children }: { title: string; description?: string; children?: ReactNode }) {
  return (
    <header className={s.heading}>
      {children}
      <h1 className={s.display}>{title}</h1>
      {description && <p>{description}</p>}
    </header>
  );
}

export function ArenaArt({ category }: { category: Category }) {
  return <div className={s.arenaArt} data-arena={category.id} aria-hidden="true" />;
}

export function ArenaHome() {
  return (
    <main className={s.screen}>
      <section className={s.hero}>
        <div className={s.heroCopy}>
          <h1 className={s.display}>Pick a <em>Fight.</em></h1>
          <p>Three arenas. Your rivals are waiting.</p>
          <Button variant="primary" to="/play/sabotage" icon="next">Enter SABØTAGE</Button>
        </div>
      </section>
      <section className={s.arenaSection} aria-labelledby="choose-arena">
        <h2 className={s.display} id="choose-arena">Choose your arena</h2>
        <div className={s.arenaGrid}>
          {categories.map(category => (
            <Link key={category.id} to={`/play/${category.id}`} className={s.arenaCard} data-arena={category.id}>
              <ArenaArt category={category} />
              <span className={s.count}>{category.players}</span>
              <div className={s.cardTitle}>
                <strong className={s.display}>{category.title}</strong>
                <span>{category.description}</span>
              </div>
              <span className={s.cardLink}>Enter arena <Icon name="next" size={17} /></span>
            </Link>
          ))}
        </div>
      </section>
      <section className={s.calloutStrip}>
        <div>
          <h2>Somebody talking shit?</h2>
          <p>Challenge them. Settle it on the floor.</p>
        </div>
        <Button to="/callouts" icon="next">Send a CALLØUT</Button>
      </section>
    </main>
  );
}

export function ArenaCategory({ id }: { id: string }) {
  const category = categories.find(entry => entry.id === id);
  const [access, setAccess] = useState<(typeof accessPaths)[number]['id']>('quick');
  if (!category) return <NotFound />;
  const selectedAccess = accessPaths.find(path => path.id === access)!;
  return (
    <main className={s.screen}>
      <Link className={s.back} to="/"><Icon name="back" size={16} /> All arenas</Link>
      <header className={s.categoryHero} data-arena={category.id}>
        <ArenaArt category={category} />
        <div>
          <span className={s.micro}>{category.players}</span>
          <h1 className={s.display}>{category.title}</h1>
          <p>{category.description}</p>
        </div>
      </header>
      <section className={s.panel} aria-labelledby="play-access">
        <h2 id="play-access">Choose how to play</h2>
        <div className={s.accessGrid}>
          {accessPaths.map(path => (
            <button key={path.id} type="button" className={s.choice} aria-pressed={access === path.id} onClick={() => setAccess(path.id)}>
              <strong>{path.title}</strong><small>{path.description}</small>
            </button>
          ))}
        </div>
        <div className={s.actionRow}>
          <Button variant="primary" disabled>{selectedAccess.title}</Button>
          {access === 'private' && <Button to="/join">Enter an invite code</Button>}
        </div>
        <p className={s.helper} role="status">{selectedAccess.title} opens once the {category.title} game roster is approved.</p>
      </section>
      <section className={s.stack} aria-labelledby="room-format">
        <h2 className={s.subheading} id="room-format">Room format</h2>
        <ArenaSeats category={category}>
          <p className={s.helper}>Two saboteurs privately support each team. Allegiances are revealed when the match ends.</p>
        </ArenaSeats>
      </section>
      <section className={s.panel}>
        <h2>Game library</h2>
        <p>Approved {category.title} games will appear here.</p>
      </section>
    </main>
  );
}

export function CalloutsScreen() {
  const [recipient, setRecipient] = useState('');
  const openChallenge = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const id = recipient.trim();
    window.location.assign(id ? `${network.challenges}/player/${encodeURIComponent(id)}` : network.challenges);
  };
  return (
    <main className={s.screen}>
      <ArenaHeading title="CALLØUTS" description="Challenge a rival and follow the activity in AFTERHØURS." />
      <section className={`${s.panel} ${s.calloutPanel}`}>
        <Icon name="chat" size={28} />
        <h2>Challenge a rival</h2>
        <p>Use their Network Player ID to send a challenge. The Network handles delivery and lets your rival accept or decline.</p>
        <form className={s.form} onSubmit={openChallenge}>
          <label>
            Network Player ID (optional)
            <input value={recipient} onChange={event => setRecipient(event.target.value)} pattern="[A-Za-z0-9]{6}" maxLength={6} autoComplete="off" autoCapitalize="characters" spellCheck={false} title="Six letters or numbers" />
          </label>
          <div className={s.actionRow}>
            <Button variant="primary" type="submit" icon="next">Continue to Network</Button>
            <a className={s.outline} href={network.afterhours}>Visit AFTERHØURS</a>
          </div>
        </form>
      </section>
    </main>
  );
}

export function TournamentDraft() {
  const [draft, setDraft] = useState<{ title: string; category: string; visibility: string } | null>(null);
  const prepare = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    const title = String(fields.get('title')).trim();
    const input = event.currentTarget.elements.namedItem('title') as HTMLInputElement;
    if (title.length < 3) {
      input.setCustomValidity('Enter an event name with at least 3 characters.');
      input.reportValidity();
      return;
    }
    setDraft({ title, category: String(fields.get('category')), visibility: String(fields.get('visibility')) });
  };
  return (
    <section className={s.panel}>
      <h2>Host a competition</h2>
      <p>Preview a community event. Publishing opens once tournament formats are approved.</p>
      <form className={s.form} onSubmit={prepare} onChange={() => setDraft(null)}>
        <label>Event name<input name="title" required minLength={3} maxLength={60} onInput={event => event.currentTarget.setCustomValidity('')} /></label>
        <div className={s.twoColumns}>
          <label>Category<select name="category">{categories.map(category => <option key={category.id}>{category.title}</option>)}</select></label>
          <label>Visibility<select name="visibility"><option>Invite only</option><option>Public</option></select></label>
        </div>
        <div className={s.actionRow}><Button variant="primary" type="submit">Preview tournament</Button></div>
      </form>
      <div aria-live="polite">
        {draft && <div className={s.draft}><span className={s.micro}>Draft preview</span><h3>{draft.title}</h3><p>{draft.category} · {draft.visibility}</p></div>}
      </div>
    </section>
  );
}

function TournamentList({ scope }: { scope: 'mine' | 'public' }) {
  const query = useLoad(() => get<{ tournaments: TournamentSummary[] }>(`/api/tournaments?scope=${scope}`), [scope]);
  const rows = query.data?.tournaments ?? [];
  return (
    <section className={s.panel}>
      <h2>{scope === 'mine' ? 'Your tournaments' : 'Open tournaments'}</h2>
      {query.loading && <p role="status">Loading tournaments…</p>}
      {query.error && <div role="alert"><p>{query.error.message}</p><Button onClick={() => void query.reload()}>Retry</Button></div>}
      {!query.loading && !query.error && rows.length === 0 && <p>{scope === 'mine' ? 'No tournaments in your record yet.' : 'No open tournaments right now.'}</p>}
      {rows.length > 0 && <ul className={s.eventList}>
        {rows.map(event => (
          <li key={event.id}>
            <Link to={`/t/${event.id}${event.status === 'FINISHED' ? '/results' : ''}`}>
              <div><strong>{event.title}</strong><span>{event.players} / {event.maxPlayers} players · {event.stages} stages</span></div>
              <span>{STATUS[event.status].label}</span><Icon name="next" size={17} />
            </Link>
          </li>
        ))}
      </ul>}
    </section>
  );
}

export function TournamentsScreen() {
  const session = useSession();
  return (
    <main className={s.screen}>
      <ArenaHeading title="Tournaments" description="Community-hosted competition." />
      <TournamentDraft />
      <section className={s.calloutStrip}>
        <div><h2>Have an invite?</h2><p>Use your code to enter an existing tournament.</p></div>
        <Button to="/join" icon="next">Enter invite code</Button>
      </section>
      {session ? <><TournamentList key={session.user.id} scope="mine" /><TournamentList key={`public-${session.user.id}`} scope="public" /></>
        : <p className={s.helper}><Link to="/auth?next=%2Ftournaments">Sign in</Link> to see existing tournaments.</p>}
    </main>
  );
}

export function CategoryPicker({ value, onChange }: { value: Category['id']; onChange: (id: Category['id']) => void }) {
  return (
    <div className={s.categoryPicker} aria-label="Category">
      {categories.map(category => <button key={category.id} className={s.choice} data-arena={category.id} aria-pressed={value === category.id} onClick={() => onChange(category.id)}>{category.title}</button>)}
    </div>
  );
}

export function ArenaRankings({ children }: { children?: ReactNode }) {
  const [category, setCategory] = useState<Category['id']>('duel');
  const [role, setRole] = useState<'competitor' | 'saboteur'>('competitor');
  const selected = categories.find(entry => entry.id === category)!;
  return (
    <main className={s.screen}>
      <ArenaHeading title="Rankings" description="Competitive records by category." />
      <CategoryPicker value={category} onChange={setCategory} />
      {category === 'sabotage' && <div className={s.rolePicker} aria-label="Ranking role">
        <button className={s.choice} aria-pressed={role === 'competitor'} onClick={() => setRole('competitor')}>Competitor</button>
        <button className={s.choice} aria-pressed={role === 'saboteur'} onClick={() => setRole('saboteur')}>Saboteur</button>
      </div>}
      <section className={s.panel} aria-live="polite">
        <h2>{selected.title}{category === 'sabotage' ? ` · ${role === 'competitor' ? 'Competitors' : 'Saboteurs'}` : ''}</h2>
        <p>Verified category standings are unavailable.</p>
      </section>
      {children}
    </main>
  );
}
