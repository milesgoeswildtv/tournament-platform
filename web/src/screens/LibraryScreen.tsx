import type { ReactNode } from 'react';
import { formats, gameCatalog, gamesFor, isArcadeGame, type ArcadeGameId, type CategoryId, type GameDefinition } from '@shared/arcade/catalog';
import type { GameId } from '@shared/client';
import { ArenaArt } from '../arena/ArenaScreens';
import { categories } from '../arena/catalog';
import { Link } from '../lib/router';
import { Icon } from '../ui/Icon';
import { GAME_ACCENT, GameMark, SuitGlyph } from '../ui/GameMark';
import { Button, vars } from '../ui/controls';
import { Chip, Page, PageHead, Section, Spec, Stack, Text } from '../ui/layout';
import { NotFound } from './NotFound';
import s from './screens.module.css';

const reactorArena = categories.find(category => category.id === 'sabotage')!;
const accent = (id: ArcadeGameId) => id === 'meltdown' ? 'var(--arena-carmine)' : GAME_ACCENT[id];

export function GameCover({ id, size = 48, hero }: { id: ArcadeGameId; size?: number; hero?: boolean }) {
  const art = gameCatalog[id].artwork;
  return <span className={s.coverArt} data-hero={hero} aria-hidden="true"
    style={vars({ '--accent': accent(id), '--cover-size': size + 'px' })}>
    {art === 'reactor' ? <ArenaArt category={reactorArena} /> : <GameMark id={art} size={hero ? 72 : Math.round(size * 0.75)} />}
  </span>;
}

export function GameLinks({ category }: { category?: CategoryId }) {
  const games = category ? gamesFor(category) : Object.values(gameCatalog).filter(game => game.status === 'released');
  return <div className={s.games}>
    {games.map(game => <Link key={game.id} to={'/games/' + game.id} className={s.gameRow} style={vars({ '--accent': accent(game.id) })}>
      <GameCover id={game.id} />
      <div><div className={s.gameName}>{game.title}</div><div className={s.gameTag}>{game.tagline}</div></div>
      <Icon name="next" size={18} />
    </Link>)}
  </div>;
}

export function LibraryScreen() {
  return <Page><PageHead title="Game Library" /><GameLinks /></Page>;
}

export function GameBriefing({ id, role }: { id: ArcadeGameId; role?: string }) {
  const game: GameDefinition = gameCatalog[id];
  return <>
    <p>{game.objectives}</p>
    {role && <p><strong>Your seat</strong> · {role}</p>}
    <Spec items={[
      ['Formats', game.categories.map(format => formats[format].title).join(' · ')],
      ['Players', game.participants.min === game.participants.max ? String(game.participants.max) : game.participants.min + '–' + game.participants.max],
      ['Duration', (id === 'meltdown' ? 'Up to 5 minutes' : 'Up to ' + Math.ceil(game.configuration.durationSeconds / 60) + ' min · ' + game.configuration.roundSeconds + 's per round')],
      ['Practice', game.bots ? 'Available with bots' : 'Human opponents'],
    ]} />
    <h3>Controls</h3>
    <ul className={s.rules}>{game.controls.map(control => <li key={control}>{control}</li>)}</ul>
    <h3>Rules</h3>
    <ol className={s.rules}>{game.rules.map(rule => <li key={rule}>{rule}</li>)}</ol>
    <p>{game.tieRule}</p>
    <h3>Progression</h3>
    <p>{game.progression}</p>
  </>;
}

const EXTRA: Partial<Record<GameId, () => ReactNode>> = {
  'suited-up': () => (
    <Section title="The suit cycle">
      <div className={s.cycle}>
        {(['spade', 'diamond', 'club', 'heart'] as const).map((x, i, all) => (
          <div key={x}>
            <SuitGlyph suit={x} size={40} />
            <span>beats {all[(i + 1) % 4]}</span>
          </div>
        ))}
      </div>
      <Text tone="dust" size="sm">
        Spade vs club and diamond vs heart are neutral, as is the same suit. You can never beat both dealer suits, and you can lose to at most one.
      </Text>
    </Section>
  ),
  speedrun: () => (
    <Section title="Elimination schedule">
      <Spec items={[['Tasks 1–5', 'At least 1 cut'], ['Tasks 6–10', '1–2 cut'], ['Tasks 11+', '1–3 cut']]} />
      <Text tone="dust" size="sm">Wrong and missing answers always go first. If that doesn’t meet the cut, the slowest correct answers fill it. Tasks come from a fixed library: math, wordplay, reading, observation, general knowledge, directions and look-ups from a reference sheet.</Text>
    </Section>
  ),
};


export function GameDetailScreen({ id }: { id: string }) {
  if (!isArcadeGame(id) || gameCatalog[id].status !== 'released') return <NotFound />;
  const game = gameCatalog[id];
  const Extra = id === 'meltdown' ? undefined : EXTRA[id];
  return <Page>
    <div className={s.gameHero} style={vars({ '--accent': accent(id) })}>
      <GameCover id={id} hero />
      <PageHead title={game.title} lede={game.description} />
      <Stack row gap={2}>{game.categories.map(format => <Chip key={format}>{formats[format].title}</Chip>)}</Stack>
    </div>
    <Section title="Match briefing"><GameBriefing id={id} /></Section>
    {Extra && <Extra />}
    <Stack row gap={2}>
      {game.categories.map(format => <Button key={format} variant="primary" to={'/play/create?category=' + format + '&game=' + id}>
        Create {formats[format].title}
      </Button>)}
      <Button to="/games" variant="ghost" icon="back">All games</Button>
    </Stack>
  </Page>;
}
