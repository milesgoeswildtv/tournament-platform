import assert from 'node:assert/strict';
import { test } from 'node:test';
import { act, balance, botAction, initialize, step, view } from '../worker/src/arcade/meltdown';

const power = { seat: 'ice-power', id: 'ice-power', label: 'ice-power', role: 'power', team: 'ice' } as const;
const coolant = { seat: 'ice-coolant', id: 'ice-coolant', label: 'ice-coolant', role: 'coolant', team: 'ice' } as const;
const systems = { seat: 'ice-systems', id: 'ice-systems', label: 'ice-systems', role: 'systems', team: 'ice' } as const;
const saboteur = { seat: 'saboteur-1', id: 'saboteur-1', label: 'saboteur-1', role: 'saboteur', allegiance: 'carmine' } as const;
const second = { ...saboteur, seat: 'saboteur-2', id: 'saboteur-2', label: 'saboteur-2' };

test('reactor balances power and coolant, rejects wrong station and falls back when reserves empty', () => {
  const state = initialize();
  assert.equal(act(state, power, 'emergency'), 'This action is unavailable at your station.');
  assert.equal(act(state, power, 'overdrive'), null);
  assert.equal(act(state, coolant, 'recirculate'), null);
  assert.equal(step(state), null);
  assert.equal(state.reactors.ice.energy, 3);
  assert.equal(state.reactors.ice.heat, 324);
  state.reactors.ice.coolant = 20;
  assert.equal(act(state, coolant, 'emergency'), null);
  step(state);
  assert.equal(state.reactors.ice.coolant, 0);
  assert.equal(state.reactors.ice.cooling, 'regulate');
  assert.equal(act(state, coolant, 'emergency'), 'Reserve depleted');
  assert.deepEqual(Object.keys(view(state, power).reactors), ['ice']);
});

test('both reactors get the same fault warning and Systems must clear faults before repair', () => {
  const state = initialize();
  for (let i = 0; i < balance.fault.interval; i++) step(state);
  assert.deepEqual(view(state, saboteur).reactors.ice?.fault, view(state, saboteur).reactors.carmine?.fault);
  assert.equal(view(state, power).reactors.ice?.fault?.status, 'warning');
  for (let i = 0; i < balance.fault.warning; i++) step(state);
  assert.equal(act(state, systems, 'repair'), 'Clear the active fault first');
  assert.equal(botAction(view(state, systems), systems), 'clear-fault');
  assert.equal(act(state, systems, 'clear-fault'), null);
  state.reactors.ice.integrity -= 100;
  const coolantBefore = state.reactors.ice.coolant;
  assert.equal(act(state, systems, 'repair'), null);
  assert.equal(state.reactors.ice.coolant, coolantBefore - balance.repair.coolant);
  assert.match(act(state, systems, 'repair') ?? '', /Ready in/);
});

test('interference warns, does not stack, lasts six fixed ticks and is counterable', () => {
  const state = initialize();
  assert.equal(act(state, saboteur, 'interference'), null);
  assert.equal(view(state, power).reactors.ice?.interference?.seconds, 3);
  assert.equal(act(state, second, 'interference'), 'Interference already scheduled');
  assert.match(act(state, saboteur, 'supply-drop') ?? '', /Ready in/);
  for (let i = 0; i < 2; i++) step(state);
  assert.equal(state.reactors.ice.heat, 300);
  step(state);
  assert.equal(state.reactors.ice.heat, 310);
  for (let i = 0; i < 5; i++) step(state);
  assert.equal(state.reactors.ice.heat, 360);
  step(state);
  assert.equal(state.reactors.ice.heat, 360);
  assert.equal(act(state, second, 'interference'), null);
  assert.equal(act(state, systems, 'purge'), null);
  assert.equal(view(state, power).reactors.ice?.interference, null);
  assert.equal(view(state, saboteur).charges, 2);
  assert.equal(view(state, power).allegiance, undefined);
});

test('supply drop affects only the affiliated reactor and applies the coolant cap and charge budget', () => {
  const state = initialize();
  for (let i = 0; i < 3; i++) {
    state.reactors.carmine.coolant = 960;
    state.reactors.ice.coolant = 620;
    assert.equal(act(state, saboteur, 'supply-drop'), null);
    assert.equal(state.reactors.carmine.coolant, 1000);
    assert.equal(state.reactors.ice.coolant, 620);
    for (let tick = 0; tick < 25; tick++) step(state);
  }
  assert.equal(act(state, saboteur, 'interference'), 'No charges left');
});

test('victory uses reactor survival, energy, integrity and draw in order', () => {
  const single = initialize();
  single.reactors.ice.integrity = 1;
  single.reactors.ice.heat = 1000;
  single.reactors.ice.energy = 200;
  assert.equal(step(single)?.winner, 'carmine');
  const both = initialize();
  for (const reactor of Object.values(both.reactors)) {
    reactor.integrity = 1;
    reactor.heat = 1000;
  }
  both.reactors.ice.energy = 30;
  const jointResult = step(both);
  assert.equal(jointResult?.reason, 'double-meltdown');
  assert.equal(jointResult?.winner, 'ice');

  const final = (energy: number, integrity: number) => {
    const state = initialize();
    state.tick = 299;
    state.reactors.ice.energy = energy;
    state.reactors.carmine.integrity -= integrity;
    return step(state);
  };
  assert.equal(final(10, 0)?.reason, 'energy');
  assert.equal(final(0, 10)?.winner, 'ice');
  assert.equal(final(0, 10)?.reason, 'integrity');
  assert.equal(final(0, 0)?.winner, null);
});
