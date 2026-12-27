import type { FormEvent } from 'react';
import { useState } from 'react';
import { teamTitles, teams, type TeamId } from '@shared/arcade/catalog';
import { coolingActions, outputActions, saboteurActions, systemsActions, type MeltdownAction, type MeltdownResult, type MeltdownView, type ReactorView } from '@shared/arcade/meltdown';
import type { LobbyView } from '@shared/arcade/protocol';
import { Button } from '../ui/controls';
import { Icon } from '../ui/Icon';
import a from '../arena/arena.module.css';
import s from './play.module.css';

const labels: Record<MeltdownAction, [string, string]> = {
  low: ['Low output', '1 energy/s · 0.9 heat/s'],
  standard: ['Standard output', '2 energy/s · 1.8 heat/s'],
  overdrive: ['Overdrive', '3 energy/s · 3.0 heat/s'],
  recirculate: ['Recirculate', '0.6 cooling/s · +3 coolant/s'],
  regulate: ['Regulate', '1.8 cooling/s · reserves steady'],
  emergency: ['Emergency cooling', '3.4 cooling/s · −3 coolant/s'],
  repair: ['Repair', 'Restore integrity using coolant'],
  'clear-fault': ['Clear fault', 'Restore the coolant pump'],
  purge: ['Purge', 'Remove incoming or active interference'],
  'supply-drop': ['Supply Drop', 'Add up to 12 coolant to your reactor'],
  interference: ['Interference', 'Weaken opposing cooling by 1 heat/s for 6s'],
};

function Meter({ label, value, kind }: { label: string; value: number; kind: string }) {
  return <label className={s.meter} data-kind={kind}>
    <span>{label} <strong>{Math.round(value)}%</strong></span>
    <meter min={0} max={100} value={value}>{Math.round(value)}%</meter>
  </label>;
}

function Reactor({ state, team }: { state: ReactorView; team: TeamId }) {
  const danger = state.integrity <= 20 || state.heat > 95 ? 'critical' : state.heat > 80 ? 'hot' : 'normal';
  return (
    <section className={s.reactor} data-team={team} data-danger={danger} aria-label={teamTitles[team] + ' reactor'}>
      <header className={s.reactorHead}>
        <div><h2>{teamTitles[team]}</h2><p>{danger === 'critical' ? 'Critical reactor warning' : danger === 'hot' ? 'Overheating' : 'Reactor operational'}</p></div>
        <div className={s.energy}><span>Energy</span><strong>{state.energy}</strong><small>units</small></div>
      </header>
      <div className={s.instrument}>
        <div className={s.schematic} aria-hidden="true"><i /><i /><i /></div>
        <div className={s.metrics}>
          <Meter label="Integrity" kind="integrity" value={state.integrity} />
          <Meter label="Heat" kind="heat" value={state.heat} />
          <Meter label="Coolant" kind="coolant" value={state.coolant} />
        </div>
      </div>
      <div className={s.readout}><span>Output <strong>{labels[state.output][0]}</strong></span><span>Cooling <strong>{labels[state.cooling][0]}</strong></span></div>
      {state.fault && <p className={s.warning}><Icon name="info" size={16} />
        {state.fault.status === 'warning' ? `Coolant pump fault in ${state.fault.seconds}s` : 'Coolant pump fault active · Systems can clear'}
      </p>}
      {state.interference && <p className={s.warning}><Icon name="info" size={16} />
        {state.interference.status === 'warning' ? `Interference incoming in ${state.interference.seconds}s` : `Cooling interference active · ${state.interference.seconds}s left`}
      </p>}
    </section>
  );
}

export function MeltdownClient({ game, room, disabled, act, chat }: {
  game: MeltdownView; room: LobbyView; disabled: boolean; act(action: string): void; chat(text: string): Promise<boolean>;
}) {
  const seat = room.seats.find(position => position.player?.id === room.me);
  const own = seat?.team ? game.reactors[seat.team] : undefined;
  const [message, setMessage] = useState('');
  const options = seat?.role === 'power' ? outputActions : seat?.role === 'coolant' ? coolingActions : seat?.role === 'systems' ? systemsActions : saboteurActions;
  const help = seat?.role === 'power' ? 'Balance output against the heat your team can shed.'
    : seat?.role === 'coolant' ? 'Keep heat below 80 and save coolant for critical moments.'
      : seat?.role === 'systems' ? 'Respond to faults and incoming interference. Repairs draw on the coolant reserve.'
        : 'Watch both reactors. Your abilities share a cooldown.';
  const time = `${Math.floor(game.remaining / 60)}:${String(game.remaining % 60).padStart(2, '0')}`;

  async function send(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const text = message.trim();
    if (text && await chat(text)) setMessage('');
  }
  return (
    <div className={a.stack}>
      <div className={s.matchHeader}>
        <div><div className={a.micro}>{game.allegiance ? 'Saboteur station' : `${seat?.team?.toUpperCase()} · Operating station`}</div><h1>MELTDØWN</h1></div>
        <output className={s.clock} aria-label="Time remaining">{time}</output>
      </div>
      <div className={game.allegiance ? a.twoColumns : a.stack}>
        {teams.map(team => game.reactors[team] && <Reactor key={team} team={team} state={game.reactors[team]!} />)}
      </div>
      <section className={a.panel} data-team={game.allegiance ?? seat?.team}>
        <h2>{game.allegiance ? 'Private allegiance' : seat?.label}</h2>
        {game.allegiance && <div className={s.privateIdentity}><Icon name="lock" size={20} />
          <strong>You support {teamTitles[game.allegiance]}</strong>
          <span>{game.charges} charges · {game.cooldown ? `Ready in ${game.cooldown}s` : 'Ready'}</span>
        </div>}
        <p>{help}</p>
        <div className={s.controls}>
          {options.map(option => <button key={option}
            className={a.choice} type="button" onClick={() => act(option)}
            aria-pressed={seat?.role === 'power' ? own?.output === option : seat?.role === 'coolant' ? own?.cooling === option : undefined}
            disabled={disabled || game.actions[option] !== null}>
            <strong>{labels[option][0]}</strong><small>{game.actions[option] ?? labels[option][1]}</small>
          </button>)}
        </div>
      </section>
      {seat?.team && <section className={a.panel}>
        <h2>Team comms</h2>
        <div className={s.messages} role="log" aria-label="Team communications">
          {room.chat.length ? room.chat.map(entry => <p key={entry.id}><strong>{entry.name}</strong> {entry.text}</p>)
            : <p>Coordinate output, cooling and repairs with your team.</p>}
        </div>
        <form className={a.actionRow} onSubmit={event => void send(event)}>
          <label className={s.field}><span className="sr-only">Team message</span><input placeholder="Team message" maxLength={140} value={message} onChange={event => setMessage(event.target.value)} /></label>
          <Button type="submit" disabled={disabled || !message.trim()}>Send</Button>
        </form>
      </section>}
    </div>
  );
}

export function MeltdownScore({ score }: { score: MeltdownResult }) {
  return <div className={a.twoColumns}>
    {teams.map(team => <section className={s.reactor} data-team={team} key={team}>
      <h2>{teamTitles[team]}</h2>
      <div className={s.readout}>
        <span>Energy <strong>{score.reactors[team].energy}</strong></span>
        <span>Integrity <strong>{score.reactors[team].integrity}%</strong></span>
      </div>
    </section>)}
  </div>;
}
