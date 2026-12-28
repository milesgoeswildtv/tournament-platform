import { useEffect, useRef, useState, type FormEvent } from 'react';
import { formats, gameCatalog, teamTitles, teams, type ArcadeGameId } from '@shared/arcade/catalog';
import type { ArcadeResult, LobbyCommand, LobbySeat, LobbyView } from '@shared/arcade/protocol';
import { ArenaHeading } from '../arena/ArenaScreens';
import { setPrefs, usePrefs } from '../lib/prefs';
import { navigate } from '../lib/router';
import { Button } from '../ui/controls';
import { Sheet } from '../ui/shell';
import { GameBriefing, GameCover } from '../screens/LibraryScreen';
import { gameNames, PoolChoices } from './PlayScreens';
import { useArcadeRoom } from './useArcadeRoom';
import { arcadeClients } from './registry';
import a from '../arena/arena.module.css';
import s from './play.module.css';

const phases = {
  created: 'Created', waiting: 'Waiting for players', ready: 'Ready check', loading: 'Loading match',
  playing: 'In progress', completed: 'Match complete', results: 'Results', closed: 'Lobby closed',
};

function LobbySlots({ lobby, disabled, move }: { lobby: LobbyView; disabled: boolean; move(seat: string): void }) {
  const own = lobby.seats.find(seat => seat.player?.id === lobby.me);
  const rows = (seats: LobbySeat[]) => (
    <ul className={s.seatList}>
      {seats.map(seat => <li key={seat.id} className={s.seat}>
        <div>
          <strong>{seat.label}</strong>
          <span>{seat.player?.name ?? 'Available'}{seat.player?.tag ? ` · #${seat.player.tag}` : ''}{seat.id === own?.id ? ' · You' : ''}</span>
        </div>
        {seat.player && !seat.player.bot ? <span className={s.caption}>{seat.player.left ? 'Left' : !seat.player.connected ? 'Away' : seat.player.ready ? 'Ready' : 'Not ready'}</span>
          : <Button size="sm" disabled={disabled} onClick={() => move(seat.id)} aria-label={`Take ${seat.team ? teamTitles[seat.team] + ' ' : ''}${seat.label} seat`}>{seat.player ? 'Replace bot' : 'Take seat'}</Button>}
      </li>)}
    </ul>
  );
  if (lobby.category !== 'sabotage') return <section className={a.panel}><h2>Competitors</h2>{rows(lobby.seats)}</section>;
  return <div className={a.stack}>
    <div className={a.twoColumns}>
      {teams.map(team => <section className={s.teamPanel} data-team={team} key={team}>
        <h2>{teamTitles[team]}</h2>{rows(lobby.seats.filter(seat => seat.team === team))}
      </section>)}
    </div>
    <section className={s.teamPanel}><h2>Saboteurs</h2>{rows(lobby.seats.filter(seat => seat.role === 'saboteur'))}</section>
  </div>;
}

function LobbyInvite({ view, send, disabled }: { view: LobbyView; send(command: LobbyCommand): Promise<boolean>; disabled: boolean }) {
  const [tag, setTag] = useState('');
  const [status, setStatus] = useState('');
  const [copyError, setCopyError] = useState(false);
  if (!view.code) return null;
  const link = `${window.location.origin}/play/join?code=${view.code}`;
  async function copyInvite() {
    try {
      await navigator.clipboard.writeText(link);
      setStatus('Invite link copied.');
      setCopyError(false);
    } catch { setCopyError(true); }
  }
  async function callout(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setStatus('');
    if (await send({ type: 'callout', playerTag: tag })) {
      setTag('');
      setStatus('CALLØUT sent to the player’s Join Game inbox.');
    }
  }
  return <section className={a.panel}>
    <h2>Invite players</h2>
    <p>Invite code <strong className={s.code}>{view.code}</strong></p>
    <div className={a.actionRow}>
      <Button onClick={() => void copyInvite()}>Copy invite link</Button>
    </div>
    {copyError && <label className={s.field}>Invite link<input readOnly value={link} onFocus={event => event.currentTarget.select()} /></label>}
    {view.mode === 'callout' && <form className={a.stack} onSubmit={event => void callout(event)}>
      <label className={s.field}>SABØTAGE Player ID
        <input maxLength={6} minLength={6} pattern="[A-Z0-9]{6}" value={tag} onChange={event => setTag(event.target.value.toUpperCase())} required />
      </label>
      <div className={a.actionRow}><Button type="submit" disabled={disabled}>Send lobby CALLØUT</Button></div>
    </form>}
    {status && <p role="status">{status}</p>}
  </section>;
}

function Results({ result, myId, host, send, disabled }: { result: ArcadeResult; myId: string; host: boolean; send(command: LobbyCommand): Promise<boolean>; disabled: boolean }) {
  const { game } = result;
  const { Score, describe } = arcadeClients[game.gameId];
  const { title, summary, team } = describe(result);
  const player = result.players.find(person => person.id === myId);
  const showTeams = result.players.some(person => person.team);
  const status = result.outcome === 'draw' ? 'Draw' : player?.won ? 'Victory' : 'Defeat';
  const leave = (path: string) => void send({ type: 'leave' }).then(left => { if (left) navigate(path); });

  return <div className={a.stack}>
    <div className={a.winner} data-team={team}>
      <p className={a.micro}>{result.practice ? 'Practice results' : 'Match results'} · {gameCatalog[game.gameId].title}</p>
      <h1 className={a.display}>{title}</h1>
      <p>{status} · {summary}</p>
    </div>
    <Score result={result} />
    {showTeams && <div className={a.twoColumns}>
      {teams.map(team => <section key={team} className={s.teamPanel} data-team={team}>
        <h2>{teamTitles[team]}</h2>
        <ul className={s.seatList}>{result.players.filter(player => (player.team ?? player.allegiance) === team).map(player => (
          <li key={player.seat} className={s.seat}><div><strong>{player.name}</strong>
            <span>{player.allegiance ? `Saboteur · supported ${teamTitles[player.allegiance]}` : player.role}</span></div>
            <span className={s.caption}>{player.won ? 'Victory' : player.left ? 'Left' : 'Completed'}</span>
          </li>
        ))}</ul>
      </section>)}
    </div>}
    <p className={a.helper}>{result.practice ? 'Practice results are separate from competitive records.' : 'Results count toward your SABØTAGE game record.'}</p>
    <div className={a.actionRow}>
      {host && <Button variant="primary" disabled={disabled} onClick={() => void send({ type: 'rematch' })}>Rematch</Button>}
      <Button disabled={disabled} onClick={() => leave('/play')}>Return to Play</Button>
      <Button disabled={disabled} onClick={() => leave('/')}>SABØTAGE Home</Button>
    </div>
    {!host && <p>Waiting for the host to reopen the lobby.</p>}
  </div>;
}

function MatchBriefing({ id, role }: { id: ArcadeGameId; role?: string }) {
  return <details className={s.briefing}>
    <summary>{gameCatalog[id].title} briefing</summary>
    <GameBriefing id={id} role={role} />
  </details>;
}

function MatchLoading({ view, role, connected, send }: {
  view: LobbyView;
  role?: string;
  connected: boolean;
  send(command: LobbyCommand): Promise<void>;
}) {
  const { selectedGame, matchId, preparation } = view;
  const mustPrepare = !!preparation && !preparation.me;
  const [error, setError] = useState('');
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    if (!connected || !mustPrepare || !selectedGame || !matchId) return;
    let active = true;
    async function prepare(game: ArcadeGameId, id: string) {
      await Promise.all(gameCatalog[game].assets.map(url => {
        const asset = new Image();
        asset.src = url;
        return asset.decode();
      }));
      if (active) await send({ type: 'prepared', matchId: id });
    }
    setError('');
    void prepare(selectedGame, matchId).catch(() => {
      if (active) setError('Your game could not finish loading.');
    });
    return () => { active = false; };
  }, [connected, mustPrepare, selectedGame, matchId, send, retry]);

  return <section className={a.panel} aria-label="Loading match">
    <div className={s.loadingRail} aria-hidden="true" />
    {selectedGame && <GameCover id={selectedGame} size={64} />}
    <ArenaHeading title="Loading match" description={selectedGame ? gameCatalog[selectedGame].title : gameNames(view.pool)} />
    <p role="status">
      {preparation && preparation.loaded !== preparation.required
        ? preparation.loaded + '/' + preparation.required + ' players loaded · ' + (mustPrepare ? 'Preparing your game' : 'Synchronizing players')
        : 'Seats synchronized · Starting game'}
    </p>
    {error && <div className={a.actionRow}>
      <p role="alert">{error}</p>
      <Button disabled={!connected} onClick={() => setRetry(attempt => attempt + 1)}>Retry loading</Button>
    </div>}
    {selectedGame && <MatchBriefing id={selectedGame} role={role} />}
  </section>;
}

export function ArcadeRoomScreen({ id }: { id: string }) {
  const room = useArcadeRoom(id);
  const { sfx } = usePrefs();
  const view = room.view;
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const [confirm, setConfirm] = useState<'leave' | 'cancel'>();
  const [expanded, setExpanded] = useState(false);
  const [editing, setEditing] = useState(false);
  const [pool, setPool] = useState<ArcadeGameId[]>([]);
  const canvas = useRef<HTMLElement>(null);

  useEffect(() => {
    const update = () => setExpanded(!!document.fullscreenElement);
    document.addEventListener('fullscreenchange', update);
    return () => document.removeEventListener('fullscreenchange', update);
  }, []);

  async function send(command: LobbyCommand) {
    if (pending) return false;
    setPending(true);
    setError('');
    try { await room.send(command); return true; }
    catch (cause) { setError((cause as Error).message); return false; }
    finally { setPending(false); }
  }

  async function fullscreen() {
    if (document.fullscreenElement) await document.exitFullscreen();
    else if (expanded) setExpanded(false);
    else if (canvas.current?.requestFullscreen) {
      try { await canvas.current.requestFullscreen(); } catch { setExpanded(true); }
    } else setExpanded(true);
  }

  if (!view || room.connection === 'unavailable') return <main className={a.screen}>
    <ArenaHeading title={room.connection === 'unavailable' ? 'Lobby unavailable' : 'Opening lobby'} />
    <p role="status">{room.error || 'Connecting to the room server…'}</p>
    <div className={a.actionRow}><Button onClick={room.reconnect}>Retry connection</Button><Button to="/play/join">Join Game</Button></div>
  </main>;

  const host = view.host === view.me;
  const ownSeat = view.seats.find(seat => seat.player?.id === view.me);
  const mine = ownSeat?.player;
  const role = ownSeat?.team ? teamTitles[ownSeat.team] + ' · ' + ownSeat.label : ownSeat?.label;
  const waiting = view.phase === 'waiting' || view.phase === 'ready';
  const ready = view.seats.filter(seat => seat.player?.ready && seat.player.connected && !seat.player.left).length;
  const disabled = pending || room.connection !== 'connected';
  const game = view.game;
  const Game = game && arcadeClients[game.gameId].Game;
  const act = (action: unknown) => void send({ type: 'action', matchId: view.matchId!, action });

  return (
    <main className={`${a.screen} ${s.workspace}`} ref={canvas} data-expanded={expanded}>
      <div className={s.toolbar}>
        <span>{phases[view.phase]} · {formats[view.category].title}</span>
        <div className={a.actionRow}>
          {view.phase === 'playing' && <>
            <Button size="sm" onClick={() => void fullscreen()}>{expanded ? 'Exit fullscreen' : 'Fullscreen'}</Button>
            <Button size="sm" aria-pressed={sfx} onClick={() => setPrefs({ sfx: !sfx })}>Game sound</Button>
          </>}
          {view.phase === 'loading' && host && <Button size="sm" onClick={() => setConfirm('cancel')}>Close lobby</Button>}
          {view.phase !== 'closed' && view.phase !== 'results' && <Button size="sm" onClick={() => setConfirm('leave')}>Leave</Button>}
        </div>
      </div>
      {room.connection !== 'connected' && view.phase !== 'closed' && <div className={s.connection} role="status">
        <span>Connection interrupted. The room keeps its server clock.</span>
        <Button size="sm" onClick={room.reconnect}>Reconnect</Button>
      </div>}
      {error && <p className={s.warning} role="alert">{error}</p>}
      {waiting && <>
        <ArenaHeading title="Lobby" description={gameNames(view.pool)} />
        <section className={a.panel}>
          <h2>{view.occupied}/{view.capacity} seats occupied</h2>
          <p>{ready}/{view.capacity} ready{view.mode === 'practice' ? ' · Practice' : ''}</p>
          {view.reason && <p role="status">{view.reason}</p>}
          <div className={a.actionRow}>
            <Button disabled={disabled} variant="primary" onClick={() => void send({ type: 'ready', ready: !mine?.ready })}>{mine?.ready ? 'Unready' : 'Ready up'}</Button>
            {host && <>
              <Button disabled={disabled || ready !== view.capacity} onClick={() => void send({ type: 'start', synchronize: true })}>Launch match</Button>
              <Button disabled={disabled} onClick={() => { setPool(view.pool); setEditing(true); }}>Edit game pool</Button>
              <Button variant="danger" onClick={() => setConfirm('cancel')}>Close lobby</Button>
            </>}
          </div>
        </section>
        <section className={a.panel}><h2>Game pool</h2>
          {view.pool.map(id => <MatchBriefing key={id} id={id} role={role} />)}
        </section>
        <LobbySlots lobby={view} disabled={disabled} move={seat => void send({ type: 'seat', seat })} />
        <LobbyInvite view={view} disabled={disabled} send={send} />
      </>}
      {view.phase === 'loading' && <MatchLoading key={view.matchId} view={view} role={role} connected={room.connection === 'connected'} send={room.send} />}
      {view.phase === 'playing' && game && Game && <Game game={game} room={view} act={act} disabled={disabled}
        chat={text => send({ type: 'chat', text })} />}
      {view.phase === 'playing' && game && <MatchBriefing id={game.gameId} role={role} />}
      {view.phase === 'completed' && <ArenaHeading title="Match complete"
        description={view.category === 'sabotage' ? 'Preparing results and allegiance reveals.' : 'Preparing results.'} />}
      {view.phase === 'results' && view.result && <Results result={view.result} myId={view.me} host={host} send={send} disabled={disabled} />}
      {view.phase === 'closed' && <><ArenaHeading title="Lobby closed" description={view.reason} /><div className={a.actionRow}><Button to="/play">Return to Play</Button></div></>}
      <Sheet open={!!confirm} title={confirm === 'cancel' ? 'Close the lobby?' : 'Leave the lobby?'} onClose={() => setConfirm(undefined)}>
        <div className={a.actionRow}>
          <Button variant="danger" disabled={pending} onClick={() => {
            if (!confirm) return;
            void send({ type: confirm }).then(ok => { if (ok) { setConfirm(undefined); navigate('/play'); } });
          }}>Confirm {confirm === 'cancel' ? 'close' : 'leave'}</Button>
          <Button onClick={() => setConfirm(undefined)}>Stay</Button>
        </div>
      </Sheet>
      <Sheet open={editing} title="Game pool" onClose={() => setEditing(false)}>
        <div className={a.stack}>
          <PoolChoices category={view.category} mode={view.mode} selected={pool} onChange={setPool} disabled={disabled} />
          <Button disabled={!pool.length || disabled} onClick={() => void send({ type: 'pool', pool }).then(ok => { if (ok) setEditing(false); })}>Save pool</Button>
        </div>
      </Sheet>
    </main>
  );
}
