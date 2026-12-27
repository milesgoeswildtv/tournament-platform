import { ordinal, plural } from '../../lib/format';
import { Section, Text } from '../../ui/layout';
import { Stamp } from '../../ui/live';
import { Scoreboard, type ScoreRow } from '../../ui/venue';
import sc from '../screens.module.css';

export interface FinalRow {
  playerId: string;
  name: string;
  rank: number;
  stageWins: number;
  outrightWins: number;
  roundsSurvived: number;
  stagesPlayed: number;
}

export function FinalBoard({ rows, myId }: { rows: FinalRow[]; myId: string | null }) {
  const champs = rows.filter((r) => r.rank === 1 && r.stageWins > 0);
  const mine = rows.find((r) => r.playerId === myId);
  const board: ScoreRow[] = rows.map((r) => ({
    playerId: r.playerId,
    name: r.name,
    rank: r.rank,
    stageWins: r.stageWins,
    detail: `${plural(r.outrightWins, 'outright win')}, ${plural(r.roundsSurvived, 'round')} survived`,
  }));
  return (
    <>
      <div className={sc.champion}>
        <Text tone="dust" cond>
          {champs.length > 1 ? 'Shared title' : champs.length ? 'Tournament winner' : 'No stage winners'}
        </Text>
        <h1 className={sc.championName}>{champs.length ? champs.map((c) => c.name).join(' + ') : 'Nobody'}</h1>
        {mine && (
          <Text>
            You finished <b>{ordinal(mine.rank)}</b> with {plural(mine.stageWins, 'stage win')}
            .
          </Text>
        )}
        {mine && mine.rank === 1 && mine.stageWins > 0 && <Stamp tone="live">Champion</Stamp>}
      </div>

      <Section title="Standings" aside="By stage wins">
        <Scoreboard rows={board} myId={myId} />
        <Text tone="ash" size="sm">
          Ties on stage wins are broken by outright (unshared) stage wins, then rounds survived. Still level means a shared place.
        </Text>
      </Section>

    </>
  );
}
