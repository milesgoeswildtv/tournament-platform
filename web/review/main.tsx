import { useEffect, useRef, useState, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import '../src/styles/tokens.css';
import '../src/styles/base.css';
import { ArenaArt, ArenaHeading, CategoryPicker } from '../src/arena/ArenaScreens';
import { ArenaSeats, SeatGroup } from '../src/arena/Seats';
import { accessPaths, categories, teamNames, type Category, type Team } from '../src/arena/catalog';
import { Button } from '../src/ui/controls';
import { Wordmark } from '../src/ui/shell';
import s from '../src/arena/arena.module.css';

const competitors = {
  carmine: ['VEX', 'KØDA', 'RIVEN'],
  ice: ['NYX', 'AXEL', 'MØTH'],
};
const saboteurs = ['CIPHER', 'STATIC', 'HEX', 'BLINK'];
const solo = ['PRØTØCØL', 'SAMØXIC', 'VEX', 'NYX'];
const seats = (names: string[], status: string) => names.map(name => ({ name, status }));

type Step = 'select' | 'lobby' | 'allegiance' | 'match' | 'results';
type Role = 'competitor' | 'saboteur';
type Access = (typeof accessPaths)[number];

function FixtureLobby({ category }: { category: Category }) {
  return <ArenaSeats
    category={category}
    competitors={seats(solo.slice(0, category.competitorSeats), 'Ready')}
    carmine={seats(competitors.carmine, 'Ready')}
    ice={seats(competitors.ice, 'Ready')}
    saboteurs={seats(saboteurs, 'Hidden')}
  />;
}

function FixtureResults({ allegiance, onReset }: { allegiance: Team | null; onReset: () => void }) {
  const winners = allegiance === 'ice' ? ['STATIC', 'HEX'] : ['CIPHER', 'STATIC'];
  const losers = saboteurs.filter(name => !winners.includes(name));
  return <>
    <section className={s.winner}>
      <p className={s.micro}>Match complete · Example</p>
      <h1 className={s.display}>Carmine wins.</h1>
      <p>Three competitors and two saboteurs share the victory.</p>
    </section>
    <h2 className={s.subheading}>Allegiances revealed</h2>
    <div className={s.twoColumns}>
      <div className={s.stack}>
        <SeatGroup title="Carmine competitors" team="carmine" capacity={3} seats={seats(competitors.carmine, 'Eligible')} />
        <SeatGroup title="Carmine saboteurs" team="carmine" capacity={2} seats={seats(winners, 'Eligible')} />
      </div>
      <div className={s.stack}>
        <SeatGroup title="Ice competitors" team="ice" capacity={3} seats={seats(competitors.ice, 'Defeat')} />
        <SeatGroup title="Ice saboteurs" team="ice" capacity={2} seats={seats(losers, 'Defeat')} />
      </div>
    </div>
    <div className={s.actionRow}><Button variant="primary" onClick={onReset}>Return to preview arenas</Button></div>
  </>;
}

function Review() {
  const [step, setStep] = useState<Step>('select');
  const [category, setCategory] = useState<Category>(categories[2]);
  const [access, setAccess] = useState<Access>(accessPaths[0]);
  const [role, setRole] = useState<Role>('competitor');
  const [allegiance, setAllegiance] = useState<Team | null>(null);
  const [locked, setLocked] = useState(false);
  const [conflict, setConflict] = useState<Team | null>(null);
  const [interfered, setInterfered] = useState(false);
  const content = useRef<HTMLDivElement>(null);

  useEffect(() => {
    content.current?.focus({ preventScroll: true });
    window.scrollTo(0, 0);
  }, [step]);

  function chooseCategory(id: Category['id']) {
    setCategory(categories.find(item => item.id === id)!);
    setRole('competitor');
    setAccess(accessPaths[0]);
    setAllegiance(null);
    setLocked(false);
    setConflict(null);
    setInterfered(false);
  }

  function reset() {
    chooseCategory(category.id);
    setStep('select');
  }

  const actions = (children: ReactNode) => <div className={s.actionRow}>{children}</div>;
  let body: ReactNode;
  switch (step) {
    case 'select':
      body = <>
        <CategoryPicker value={category.id} onChange={chooseCategory} />
        <header className={s.categoryHero} data-arena={category.id}>
          <ArenaArt category={category} />
          <div><p className={s.micro}>{category.players}</p><h1 className={s.display}>{category.title}</h1></div>
        </header>
        <section className={s.panel}>
          <h2>Choose how to play</h2>
          <div className={s.accessGrid}>
            {accessPaths.map(path => <button key={path.id} className={s.choice} aria-pressed={path.id === access.id} onClick={() => setAccess(path)}>{path.title}</button>)}
          </div>
          {category.id === 'sabotage' && <>
            <h2>Choose your role</h2>
            <div className={s.twoColumns}>
              <button className={s.choice} aria-pressed={role === 'competitor'} onClick={() => setRole('competitor')}>Competitor</button>
              <button className={s.choice} aria-pressed={role === 'saboteur'} onClick={() => setRole('saboteur')}>Saboteur</button>
            </div>
          </>}
          {actions(<Button variant="primary" onClick={() => setStep('lobby')}>Preview {access.title} lobby</Button>)}
        </section>
      </>;
      break;
    case 'lobby':
      body = <>
        <ArenaHeading title={`${category.title} lobby`} description={category.players} />
        <FixtureLobby category={category} />
        {category.id === 'sabotage' && <section className={s.panel}>
          <span className={s.micro}>Your role</span>
          <h2>{role}</h2>
          <p>{role === 'saboteur' ? 'Privately choose the team you support.' : 'Saboteur identities are public. Their commitments stay private until the match ends.'}</p>
          {actions(<Button variant="primary" onClick={() => setStep(role === 'saboteur' && !locked ? 'allegiance' : 'match')}>{role === 'saboteur' && !locked ? 'Choose allegiance' : 'Enter match preview'}</Button>)}
        </section>}
      </>;
      break;
    case 'allegiance':
      body = <>
        <ArenaHeading title="Choose your side" description="Your allegiance is revealed when the match ends." />
        <section className={s.panel}>
          <h2>Private allegiance</h2>
          <div className={s.twoColumns}>
            {(Object.keys(teamNames) as Team[]).map(team => <button className={`${s.choice} ${s.teamChoice}`} key={team} data-team={team} aria-pressed={team === allegiance} onClick={() => setAllegiance(team)}>
              <strong>{teamNames[team]}</strong><small>Support {teamNames[team]}</small>
            </button>)}
          </div>
          {conflict && <div className={s.draft} role="status">
            <h3>Support slot unavailable</h3>
            <p>{teamNames[conflict]} is at capacity. Choose the other team or return to the lobby.</p>
          </div>}
          {actions(<>
            <Button variant="primary" disabled={!allegiance || allegiance === conflict} onClick={() => { setLocked(true); setStep('match'); }}>Lock allegiance</Button>
            <Button disabled={!allegiance || !!conflict} onClick={() => setConflict(allegiance)}>Preview a full support slot</Button>
            <Button onClick={() => setStep('lobby')}>Back to lobby</Button>
          </>)}
        </section>
      </>;
      break;
    case 'match':
      body = <>
        <ArenaHeading title="On the floor" description="Match HUD concept" />
        <section className={s.matchArt} aria-label="Teams">
          <div className={s.versus}><span data-team="carmine">Carmine</span><span>vs</span><span data-team="ice">Ice</span></div>
        </section>
        <section className={s.panel}>
          <span className={s.micro}>{role === 'saboteur' ? 'Private saboteur view · CIPHER' : 'Competitor view · VEX'}</span>
          {role === 'saboteur' && locked && allegiance ? <>
            <h2>You support {teamNames[allegiance]}</h2>
            <p>Interference controls depend on the game.</p>
            {actions(<Button disabled={interfered} onClick={() => setInterfered(true)}>Preview interference</Button>)}
            {interfered && <p role="status">Sample action acknowledged.</p>}
          </> : <h2>Keep your eyes on the arena.</h2>}
        </section>
        <FixtureLobby category={category} />
        {actions(<>
          <Button onClick={() => {
            const nextRole = role === 'saboteur' ? 'competitor' : 'saboteur';
            setRole(nextRole);
            if (nextRole === 'saboteur' && !locked) setStep('allegiance');
          }}>Inspect {role === 'competitor' ? 'saboteur' : 'competitor'} view</Button>
          <Button variant="primary" onClick={() => setStep('results')}>Preview final result</Button>
        </>)}
      </>;
      break;
    case 'results':
      body = <FixtureResults allegiance={allegiance} onReset={reset} />;
      break;
  }

  return (
    <main className={s.screen}>
      <header className={s.calloutStrip}>
        <div><Wordmark link={false} /><p>Design review · Sample match data</p></div>
        <a className={s.outline} href="/">Back to the app</a>
      </header>
      {step !== 'select' && <div className={s.actionRow}><Button onClick={reset} icon="back">All preview arenas</Button></div>}
      <div className={s.stack} ref={content} tabIndex={-1}>{body}</div>
    </main>
  );
}

createRoot(document.getElementById('review')!).render(<Review />);
