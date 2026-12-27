import { gameCatalog, teams, type TeamId } from '../../../shared/src/arcade/catalog';
import type { MatchParticipant } from '../../../shared/src/arcade/protocol';
import { coolingActions, outputActions, saboteurActions, systemsActions, type ActionOptions, type Cooling, type MeltdownResult, type MeltdownView, type Output, type ReactorView } from '../../../shared/src/arcade/meltdown';

const duration = gameCatalog.meltdown.configuration.durationSeconds;
// Reactor quantities use tenths internally to keep threshold and tie comparisons exact.
export const balance = {
  initial: { integrity: 1000, heat: 300, coolant: 1000 },
  output: { low: [1, 9], standard: [2, 18], overdrive: [3, 30] },
  cooling: { recirculate: [6, 30], regulate: [18, 0], emergency: [34, -30] },
  damage: { hotAt: 800, criticalAt: 950, hot: 18, critical: 45 },
  repair: { integrity: 75, coolant: 60, cooldown: 16 },
  fault: { interval: 45, warning: 6, coolingPenalty: 7, clearCooldown: 7 },
  interference: { warning: 3, duration: 6, coolingPenalty: 10, purgeCooldown: 14 },
  supply: 120,
  charges: 3,
  interventionCooldown: 25,
} as const;

interface Reactor {
  heat: number; coolant: number; integrity: number; energy: number;
  output: Output; cooling: Cooling;
  faultAt: number | null;
  interference: { begins: number; ends: number } | null;
  repairAt: number; clearAt: number; purgeAt: number;
}

export interface MeltdownState {
  tick: number;
  reactors: Record<TeamId, Reactor>;
  interventions: Record<string, { charges: number; readyAt: number }>;
}

const cap = (value: number) => Math.max(0, Math.min(1000, value));
const other = (team: TeamId): TeamId => team === 'carmine' ? 'ice' : 'carmine';

export function initialize(): MeltdownState {
  const reactor = (): Reactor => ({
    ...balance.initial, energy: 0, output: 'standard', cooling: 'regulate',
    faultAt: null, interference: null, repairAt: 0, clearAt: 0, purgeAt: 0,
  });
  return { tick: 0, reactors: { carmine: reactor(), ice: reactor() }, interventions: {} };
}

function publicReactor(r: Reactor, tick: number): ReactorView {
  return {
    heat: r.heat / 10, coolant: r.coolant / 10, integrity: r.integrity / 10, energy: r.energy,
    output: r.output, cooling: r.cooling,
    fault: r.faultAt === null ? null : { status: tick < r.faultAt ? 'warning' : 'active', seconds: Math.max(0, r.faultAt - tick) },
    interference: !r.interference ? null : tick < r.interference.begins
      ? { status: 'warning', seconds: r.interference.begins - tick }
      : { status: 'active', seconds: r.interference.ends - tick },
  };
}

function intervention(state: MeltdownState, player: MatchParticipant) {
  return state.interventions[player.seat] ?? { charges: balance.charges, readyAt: 0 };
}

function options(state: MeltdownState, player: MatchParticipant): ActionOptions {
  const { tick, reactors } = state;
  if (player.role === 'saboteur' && player.allegiance) {
    const own = intervention(state, player);
    const unavailable = own.charges <= 0 ? 'No charges left' : tick < own.readyAt ? `Ready in ${own.readyAt - tick}s` : null;
    return {
      'supply-drop': unavailable ?? (reactors[player.allegiance].coolant >= 1000 ? 'Coolant reserve full' : null),
      interference: unavailable ?? (reactors[other(player.allegiance)].interference ? 'Interference already scheduled' : null),
    };
  }
  if (!player.team) return {};
  const r = reactors[player.team];
  if (player.role === 'power') return { low: null, standard: null, overdrive: null };
  if (player.role === 'coolant') return { recirculate: null, regulate: null, emergency: r.coolant <= 0 ? 'Reserve depleted' : null };
  if (player.role !== 'systems') return {};
  return {
    repair: tick < r.repairAt ? `Ready in ${r.repairAt - tick}s` : r.faultAt !== null && tick >= r.faultAt ? 'Clear the active fault first'
      : r.coolant < balance.repair.coolant ? 'Insufficient coolant' : r.integrity >= 1000 ? 'Integrity full' : null,
    'clear-fault': tick < r.clearAt ? `Ready in ${r.clearAt - tick}s` : r.faultAt !== null && tick >= r.faultAt ? null : 'No active fault',
    purge: tick < r.purgeAt ? `Ready in ${r.purgeAt - tick}s` : r.interference ? null : 'No incoming interference',
  };
}

export function view(state: MeltdownState, player: MatchParticipant): MeltdownView {
  const base: MeltdownView = { gameId: 'meltdown', remaining: duration - state.tick, reactors: {}, actions: options(state, player) };
  if (player.role === 'saboteur' && player.allegiance) {
    const own = intervention(state, player);
    return {
      ...base,
      reactors: { carmine: publicReactor(state.reactors.carmine, state.tick), ice: publicReactor(state.reactors.ice, state.tick) },
      allegiance: player.allegiance, charges: own.charges, cooldown: Math.max(0, own.readyAt - state.tick),
    };
  }
  if (player.team) base.reactors[player.team] = publicReactor(state.reactors[player.team], state.tick);
  return base;
}

export function act(state: MeltdownState, player: MatchParticipant, action: string): string | null {
  const available = options(state, player);
  if (!Object.hasOwn(available, action)) return 'This action is unavailable at your station.';
  const reason = available[action as keyof ActionOptions];
  if (reason) return reason;
  const { tick, reactors } = state;
  if (player.role === 'saboteur' && player.allegiance) {
    const side = player.allegiance;
    if (action === saboteurActions[0]) reactors[side].coolant = cap(reactors[side].coolant + balance.supply);
    else reactors[other(side)].interference = {
      begins: tick + balance.interference.warning,
      ends: tick + balance.interference.warning + balance.interference.duration,
    };
    state.interventions[player.seat] = { charges: intervention(state, player).charges - 1, readyAt: tick + balance.interventionCooldown };
    return null;
  }
  if (!player.team) return 'No operating team.';
  const r = reactors[player.team];
  if (player.role === 'power') r.output = outputActions.find(control => control === action)!;
  if (player.role === 'coolant') r.cooling = coolingActions.find(control => control === action)!;
  if (action === systemsActions[0]) {
    r.integrity = cap(r.integrity + balance.repair.integrity);
    r.coolant -= balance.repair.coolant;
    r.repairAt = tick + balance.repair.cooldown;
  }
  if (action === systemsActions[1]) {
    r.faultAt = null;
    r.clearAt = tick + balance.fault.clearCooldown;
  }
  if (action === systemsActions[2]) {
    r.interference = null;
    r.purgeAt = tick + balance.interference.purgeCooldown;
  }
  return null;
}

function result(state: MeltdownState): MeltdownResult | null {
  const { carmine, ice } = state.reactors;
  const a = carmine.integrity === 0;
  const b = ice.integrity === 0;
  if (!a && !b && state.tick < duration) return null;
  let winner: TeamId | null = null;
  let reason: MeltdownResult['reason'] = 'draw';
  if (a !== b) {
    winner = a ? 'ice' : 'carmine';
    reason = 'meltdown';
  } else if (carmine.energy !== ice.energy) {
    winner = carmine.energy > ice.energy ? 'carmine' : 'ice';
    reason = a && b ? 'double-meltdown' : 'energy';
  } else if (carmine.integrity !== ice.integrity) {
    winner = carmine.integrity > ice.integrity ? 'carmine' : 'ice';
    reason = 'integrity';
  }
  return {
    gameId: 'meltdown', schema: 'meltdown.result.v1', winner, reason,
    reactors: {
      carmine: { energy: carmine.energy, integrity: carmine.integrity / 10 },
      ice: { energy: ice.energy, integrity: ice.integrity / 10 },
    },
  };
}

export function step(state: MeltdownState): MeltdownResult | null {
  const tick = ++state.tick;
  for (const team of teams) {
    const r = state.reactors[team];
    if (tick % balance.fault.interval === 0 && r.faultAt === null) r.faultAt = tick + balance.fault.warning;
    const fault = r.faultAt !== null && tick >= r.faultAt;
    if (r.interference && tick >= r.interference.ends) r.interference = null;
    const penalty = (fault ? balance.fault.coolingPenalty : 0)
      + (r.interference && tick >= r.interference.begins ? balance.interference.coolingPenalty : 0);
    if (r.cooling === 'emergency' && r.coolant === 0) r.cooling = 'regulate';
    const [normalCooling, use] = balance.cooling[r.cooling];
    const cooling = use < 0 && r.coolant < -use
      ? balance.cooling.regulate[0] + Math.floor((normalCooling - balance.cooling.regulate[0]) * r.coolant / -use)
      : normalCooling;
    const [energy, heat] = balance.output[r.output];
    r.energy += energy;
    r.coolant = cap(r.coolant + use);
    if (r.coolant === 0 && r.cooling === 'emergency') r.cooling = 'regulate';
    r.heat = cap(r.heat + heat - Math.max(0, cooling - penalty));
    const damage = r.heat > balance.damage.criticalAt ? balance.damage.critical : r.heat > balance.damage.hotAt ? balance.damage.hot : 0;
    r.integrity = cap(r.integrity - damage);
  }
  return result(state);
}

export function botAction(view: MeltdownView, player: MatchParticipant): string | undefined {
  const r = player.team && view.reactors[player.team];
  const can = (action: string) => view.actions[action as keyof ActionOptions] === null;
  if (player.role === 'power' && r) {
    const target = r.heat > 80 ? 'low' : r.heat < 64 && (r.coolant > 22 || r.heat < 44) ? 'overdrive' : 'standard';
    return target === r.output ? undefined : target;
  }
  if (player.role === 'coolant' && r) {
    const target = (r.heat >= 65 || r.heat >= 50 && r.cooling === 'emergency') && r.coolant > 6 ? 'emergency'
      : r.heat < 58 && r.coolant < 93 ? 'recirculate' : 'regulate';
    return target === r.cooling ? undefined : target;
  }
  if (player.role === 'systems' && r) {
    return ['purge', 'clear-fault', ...(r.integrity < 93 ? ['repair'] : [])].find(can);
  }
  if (!view.allegiance || view.remaining > 280) return;
  const own = view.reactors[view.allegiance]!;
  const enemy = view.reactors[other(view.allegiance)]!;
  if (own.coolant < 38 && can('supply-drop')) return 'supply-drop';
  if (enemy.heat > 62 && can('interference')) return 'interference';
}

export function winners(result: MeltdownResult, roster: MatchParticipant[]) {
  if (!result.winner) return [];
  return roster.filter(seat => (seat.team ?? seat.allegiance) === result.winner).map(seat => seat.id);
}
