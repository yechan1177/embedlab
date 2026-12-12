import {readFile} from 'node:fs/promises';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {HEADERS, PINS} from '../board-pinmap.mjs';
import {DEFAULT_CONNECTIONS, EXPERIMENTS, experimentInput, runBoard} from '../board-lab-model.mjs';

const binary = await readFile(new URL('../board-decision.wasm', import.meta.url));
const {instance} = await WebAssembly.instantiate(binary);
const execute = instance.exports.board_decision;

test('UM2407 connector sizes and key pads', () => {
  assert.deepEqual(Object.values(HEADERS).map(pins => pins.length), [20,16,30,34,70,70]);
  assert.equal(Object.keys(PINS).length, 240);
  const checkpoints = {
    'CN7.2':'PB8', 'CN7.4':'PB9', 'CN7.14':'PA7', 'CN8.7':'3V3', 'CN8.11':'GND',
    'CN9.1':'PA3', 'CN9.4':'PD6', 'CN9.6':'PD5', 'CN10.6':'PE11', 'CN10.16':'PB7',
    'CN11.43':'PD6', 'CN11.70':'PG11', 'CN12.3':'PB8', 'CN12.5':'PB9', 'CN12.37':'PA3',
    'CN12.56':'PE11', 'CN12.70':'PG6',
  };
  for (const [id, net] of Object.entries(checkpoints)) assert.equal(PINS[id].net, net, id);
});

for (const [id, {expected}] of Object.entries(EXPERIMENTS)) {
  test(`compiled experiment: ${id}`, () => {
    const result = runBoard(experimentInput(id), execute);
    assert.equal(result.actual, expected);
    assert.equal(result.browserReference, expected);
  });
}

test('all single lead disconnections produce the expected alarm and wire fault', () => {
  for (const lead of Object.keys(DEFAULT_CONNECTIONS)) {
    const fixture = experimentInput('normal');
    fixture.connections[lead] = '';
    const result = runBoard(fixture, execute);
    const expected = lead.startsWith('tof.') ? 'FAULT' : 'DEGRADED';
    assert.equal(result.actual, expected, lead);
    assert.equal(result.wiring[lead].status, 'missing', lead);
  }
});

test('compiled policy matches an independent oracle over 192 virtual timing cases', () => {
  let count = 0;
  let close = 0;
  for (const age of [-1501,-30,-1,0,1,200,1499,1500,1501,2300,NaN,Infinity]) {
    for (const distance of [72,185,330,375]) {
      for (const person of [false,true]) {
        for (const transport of [false,true]) {
          const fixture = experimentInput('normal');
          Object.assign(fixture.stimulus,{cameraAgeMs:age,distanceCm:distance,person});
          if (!transport) fixture.connections['camera.TX'] = '';
          const fresh = transport && [0,1,200,1499,1500].includes(age);
          const expected = {72:'DANGER',185:'WARNING',330:fresh && person ? 'WARNING' : fresh ? 'NORMAL' : 'DEGRADED',
            375:fresh && person ? 'WARNING' : fresh ? 'NORMAL' : 'DEGRADED'}[distance];
          const result = runBoard(fixture, execute);
          assert.equal(result.fresh, fresh, `${age}/${distance}/${person}/${transport}`);
          assert.equal(result.actual, expected, `${age}/${distance}/${person}/${transport}`);
          if (distance === 72 && result.outputs.LD3 && result.outputs.PE11 === '연속') close++;
          count++;
        }
      }
    }
  }
  assert.equal(count, 192);
  assert.equal(close, 48);
});
