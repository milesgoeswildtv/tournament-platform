import { gameCatalog, formats } from '@shared/arcade/catalog';
import type { ArcadeGameRecord, ArcadeRecord } from '@shared/arcade/protocol';
import { network } from '../lib/network';
import { useEffect } from 'react';
import { get, post, useSession, type Stats, type TournamentSummary } from '../lib/api';
import { useLoad } from '../lib/useLoad';
import { ago, ordinal } from '../lib/format';
import { Button } from '../ui/controls';
import { Empty, Loading, Page, PageHead, Row, Rows, Section, Spec, Text } from '../ui/layout';
import { MemberCard } from '../ui/venue';
import { TournamentRow } from './TournamentRow';

interface Note {
  id: number;
  kind: string;
  title: string;
  body: string;
  link: string | null;
  created_at: number;
  read_at: number | null;
}

function record(st: Stats | undefined): [string, string | number][] {
  const v = <T,>(f: (x: Stats) => T) => (st ? f(st) : '–');
  return [
    ['Stage wins', v((x) => x.stageWins)],
    ['Titles', v((x) => x.titles)],
    ['Tournaments', v((x) => x.tournamentsPlayed)],
    ['Best finish', v((x) => (x.bestFinish ? ordinal(x.bestFinish) : '–'))],
    ['Stages played', v((x) => x.stagesPlayed)],
    ['Rounds survived', v((x) => x.roundsSurvived)],
    ['Win rate', v((x) => `${Math.round(x.stageWinRate * 100)}%`)],
  ] as [string, string | number][];
}

function describeRecord(rows: ArcadeRecord[]) {
  return rows.reduce((sum, row) => sum + row.wins, 0) + ' wins · '
    + rows.reduce((sum, row) => sum + row.played, 0) + ' matches';
}

export function ProfileScreen({ tag }: { tag?: string }) {
  const session = useSession();
  if (!session && !tag) {
    return <Page><PageHead title="Your record" lede="Sign in with CrashØut Network to see your competitive record." /><Button variant="primary" to="/auth?next=%2Fme">Sign in</Button></Page>;
  }
  const isMe = !tag || tag.toUpperCase() === session?.user.tag;
  return isMe ? <MyProfile /> : <OtherProfile tag={tag!} />;
}

function MyProfile() {
  const session = useSession();
  const me = useLoad(() => get<{ stats: Stats; telegram: { configured: boolean; linked: boolean } }>('/api/me'));
  const list = useLoad(() => get<{ tournaments: TournamentSummary[] }>('/api/tournaments?scope=mine'));
  const arcade = useLoad(() => get<{ records: ArcadeRecord[]; games: ArcadeGameRecord[] }>('/api/play/records'));
  const notes = useLoad(() => get<{ notifications: Note[] }>('/api/me/notifications'));
  const unread = (notes.data?.notifications ?? []).some((n) => !n.read_at);
  useEffect(() => {
    if (window.location.hash === '#inbox') document.getElementById('inbox')?.scrollIntoView();
  }, [notes.data]);
  if (!session) return null;
  const st = me.data?.stats;
  const history = (list.data?.tournaments ?? []).filter((t) => t.status === 'FINISHED');
  return (
    <Page>
      <PageHead title="Your record" />
      <MemberCard
        name={session.user.name}
        id={`Player #${session.user.tag}${session.user.handle ? `, signs in as ${session.user.handle}` : ''}. Member since ${new Date(session.user.createdAt).toLocaleDateString(undefined, { month: 'long', year: 'numeric' })}.`}
        stats={record(st)}
        action={
          <Button size="sm" variant="ghost" to="/settings">
            Settings
          </Button>
        }
      />
      <Section title="Category records" aside={<a href={network.account}>Network profile</a>}>
        {arcade.loading && !arcade.data ? <Loading /> : arcade.error
          ? <Empty title="Arcade record unavailable" action={<Button onClick={() => void arcade.reload()}>Retry</Button>}>{arcade.error.message}</Empty>
          : <Spec items={Object.entries(formats).flatMap(([id, format]): [string, string][] => {
              const rows = (arcade.data?.records ?? []).filter(result => result.category === id);
              const competitors: [string, string] = [format.title + ' competitor', describeRecord(rows.filter(row => row.role !== 'saboteur'))];
              return format.saboteurs ? [competitors, [format.title + ' saboteur', describeRecord(rows.filter(row => row.role === 'saboteur'))]] : [competitors];
            })} />}
      </Section>
      {arcade.data && <Section title="Game records">
        <Spec items={Object.values(gameCatalog).map(game => [
          game.title, describeRecord((arcade.data?.games ?? []).filter(row => row.gameId === game.id)),
        ])} />
      </Section>}
      {me.error && <Empty title="Tournament statistics unavailable" action={<Button onClick={() => void me.reload()}>Retry</Button>}>{me.error.message}</Empty>}
      <Section title="Tournament history" aside={history.length || undefined}>
        {list.error ? <Empty title="Tournament history unavailable" action={<Button onClick={() => void list.reload()}>Retry</Button>}>{list.error.message}</Empty>
          : list.loading ? <Loading /> : history.length ? (
          <Rows>
            {history.map((t) => (
              <TournamentRow key={t.id} t={t} />
            ))}
          </Rows>
        ) : (
          <Empty title="No finished tournaments yet" action={<Button to="/join">Find one to join</Button>} />
        )}
      </Section>
      <section id="inbox">
        <Section
          title="Tournament alerts"
          aside={
            unread ? (
              <Button size="sm" variant="ghost" onClick={() => post('/api/me/notifications/read').then(() => notes.reload())}>
                Mark all read
              </Button>
            ) : undefined
          }
        >
          {notes.error ? <Empty title="Tournament alerts unavailable" action={<Button onClick={() => void notes.reload()}>Retry</Button>}>{notes.error.message}</Empty>
            : notes.loading ? <Loading /> : (notes.data?.notifications ?? []).length ? (
            <Rows>
              {notes.data!.notifications.map((n) => (
                <Row
                  key={n.id}
                  to={n.link ?? undefined}
                  title={
                    <Text as="span" tone={n.read_at ? 'dust' : 'chalk'} size="lg">
                      {n.title}
                    </Text>
                  }
                  meta={<span>{n.body}</span>}
                  end={
                    <Text as="span" tone="ash" size="sm">
                      {ago(n.created_at)}
                    </Text>
                  }
                />
              ))}
            </Rows>
          ) : (
            <Empty title="Nothing here">Countdown alerts and final results land here{me.data?.telegram.linked ? ' and in Telegram' : ''}.</Empty>
          )}
        </Section>
      </section>
    </Page>
  );
}

function OtherProfile({ tag }: { tag: string }) {
  const q = useLoad(() => get<{ player: { tag: string; name: string; createdAt: number }; stats: Stats; history: { id: string; title: string; rank: number | null; stage_wins: number | null; finished_at: number }[] }>(`/api/players/${tag}`), [tag]);
  if (q.loading && !q.data) return <Loading />;
  if (q.error) return <Page><Empty title="Player not found">{q.error.message}</Empty></Page>;
  const d = q.data!;
  return (
    <Page>
      <MemberCard name={d.player.name} id={`Player #${d.player.tag}`} stats={record(d.stats)} />
      <Section title="Recent tournaments">
        {d.history.length ? (
          <Rows>
            {d.history.map((h) => (
              <Row key={h.id} to={`/t/${h.id}/results`} title={h.title} meta={<span>{h.rank ? `Finished ${ordinal(h.rank)}` : 'Hosted'}{h.stage_wins ? `, ${h.stage_wins} stage wins` : ''}</span>} end={<Text as="span" tone="ash" size="sm">{ago(h.finished_at)}</Text>} />
            ))}
          </Rows>
        ) : (
          <Empty title="No finished tournaments yet" />
        )}
      </Section>
    </Page>
  );
}
