import type { TournamentSummary } from '../lib/api';
import { STATUS, ordinal, plural } from '../lib/format';
import { Chip, Row } from '../ui/layout';
import { Icon } from '../ui/Icon';

export function TournamentRow({ t, mine = true }: { t: TournamentSummary; mine?: boolean }) {
  const st = STATUS[t.status];
  const live = t.status === 'RUNNING' || t.status === 'COUNTDOWN';
  const to = t.status === 'FINISHED' ? `/t/${t.id}/results` : `/t/${t.id}`;
  return (
    <Row
      to={to}
      title={t.title}
      meta={
        <>
          <span>{t.status === 'RUNNING' ? `Stage ${t.currentStage} of ${t.stages}` : plural(t.stages, 'stage')}</span>
          <span>{plural(t.players, 'player')}</span>
          {mine && t.myRole === 'HOST' && <span>You host</span>}
          {t.status === 'FINISHED' && t.myRank && <span>Finished {ordinal(t.myRank)}</span>}
        </>
      }
      end={
        <>
          <Chip tone={st.tone} dot={live}>
            {st.label}
          </Chip>
          <Icon name="next" size={18} />
        </>
      }
    />
  );
}
