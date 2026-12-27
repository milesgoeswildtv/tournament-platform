import type { Role, TeamId } from './catalog';

export const outputActions = ['low', 'standard', 'overdrive'] as const;
export const coolingActions = ['recirculate', 'regulate', 'emergency'] as const;
export const systemsActions = ['repair', 'clear-fault', 'purge'] as const;
export const saboteurActions = ['supply-drop', 'interference'] as const;
export type Output = typeof outputActions[number];
export type Cooling = typeof coolingActions[number];
export type MeltdownAction = Output | Cooling | typeof systemsActions[number] | typeof saboteurActions[number];

export interface ReactorView {
  heat: number;
  coolant: number;
  integrity: number;
  energy: number;
  output: Output;
  cooling: Cooling;
  fault: { status: 'warning' | 'active'; seconds: number } | null;
  interference: { status: 'warning' | 'active'; seconds: number } | null;
}

export type ActionOptions = Partial<Record<MeltdownAction, string | null>>;
export interface MeltdownView {
  gameId: 'meltdown';
  remaining: number;
  reactors: Partial<Record<TeamId, ReactorView>>;
  actions: ActionOptions;
  allegiance?: TeamId;
  charges?: number;
  cooldown?: number;
}

export interface ResultPlayer {
  id: string;
  name: string;
  seat: string;
  role: Role;
  team?: TeamId;
  allegiance?: TeamId;
  bot: boolean;
  won: boolean;
  left: boolean;
}

export interface MeltdownResult {
  gameId: 'meltdown';
  schema: 'meltdown.result.v1';
  winner: TeamId | null;
  reason: 'meltdown' | 'double-meltdown' | 'energy' | 'integrity' | 'draw';
  reactors: Record<TeamId, Pick<ReactorView, 'energy' | 'integrity'>>;
}
