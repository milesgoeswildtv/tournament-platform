import { useCallback, useEffect, useState } from 'react';
import { GAME_META } from '@shared/client';
import type { ArcadeResult, LobbyView, RoundGameResult, RoundGameView } from '@shared/arcade/protocol';
import { GAME_UI } from '../games';
import { GAME_ACCENT, GameMark } from '../ui/GameMark';
import { vars } from '../ui/controls';
import a from '../arena/arena.module.css';
import s from './play.module.css';

export function RoundClient({ game, room, disabled, act }: {
  game: RoundGameView;
  room: LobbyView;
  disabled: boolean;
  act(action: unknown): void;
}) {
  const { stage, me, phase, phaseEndsAt } = game;
  const meta = GAME_META[game.gameId];
  const { Play, Reveal } = GAME_UI[game.gameId];
  const [clockOffset, setClockOffset] = useState(() => game.serverNow - Date.now());
  const [localNow, setLocalNow] = useState(Date.now);
  useEffect(() => {
    setClockOffset(game.serverNow - Date.now());
    setLocalNow(Date.now());
  }, [game.serverNow]);
  useEffect(() => {
    const timer = window.setInterval(() => setLocalNow(Date.now()), 125);
    return () => window.clearInterval(timer);
  }, []);
  const serverNow = useCallback(() => Date.now() + clockOffset, [clockOffset]);
  const name = (id: string) => room.seats.find(seat => seat.id === id)?.player?.name ?? 'Player';
  const revealing = phase === 'reveal';
  const live = !disabled && !revealing && me.status === 'alive' && localNow + clockOffset < phaseEndsAt;

  return <section className={a.panel} style={vars({ '--accent': GAME_ACCENT[game.gameId] })}>
    <header className={s.roundHeader}>
      <GameMark id={game.gameId} size={54} />
      <div><h1>{meta.name}</h1>
        <p>{meta.roundNoun} {stage.round}/{stage.maxRounds} · {stage.aliveCount}/{stage.participantCount} in play{revealing ? ' · Reveal' : ''}</p></div>
      <span className={s.clock} role="timer" aria-label={revealing ? 'Reveal time remaining' : 'Round time remaining'}>
        {Math.max(0, Math.ceil((phaseEndsAt - localNow - clockOffset) / 1000))}s
      </span>
    </header>
    {revealing ? <>
      <Reveal stage={stage} reveal={stage.reveal} me={me} myId={me.id} name={name} />
      {stage.lastRound?.eliminated.some(player => player.playerId === me.id) && <p role="status">{me.outReason}</p>}
    </> : <Play key={stage.round} stage={stage} pub={stage.public} mine={me.private} me={me}
      canAct={live} pending={disabled} act={input => { if (live) act({ round: stage.round, input }); }} serverNow={serverNow} name={name} />}
  </section>;
}

const metricLabels: Record<string, string> = {
  roundsSurvived: 'Rounds survived', cashout: 'Cash out', lockedMultiplier: 'Locked multiplier',
  distance: 'Distance', total: 'Total', fastestCorrectMs: 'Fastest correct (ms)', totalTimeMs: 'Total time (ms)',
};

export function RoundScore({ score, players }: { score: RoundGameResult; players: ArcadeResult['players'] }) {
  return <section className={a.panel}>
    <h2>Placements</h2>
    <p>{score.rounds} {score.rounds === 1 ? 'round' : 'rounds'} played</p>
    <ol className={s.seatList}>
      {score.ranking.map((seat, index) => {
        const player = players.find(item => item.seat === seat);
        if (!player) return null;
        const placement = score.winners.includes(seat) ? 1 : index + 1;
        return <li className={s.seat} key={seat}>
          <div><strong>{placement}. {player.name}</strong>
            <span>{Object.entries(score.metrics[seat] ?? {}).map(([key, value]) =>
              (metricLabels[key] ?? key.replace(/[A-Z]/g, letter => ' ' + letter.toLowerCase())) + ' ' + value).join(' · ')}</span></div>
          <span className={s.caption}>{player.won ? 'Victory' : player.left ? 'Left' : 'Completed'}</span>
        </li>;
      })}
    </ol>
  </section>;
}
