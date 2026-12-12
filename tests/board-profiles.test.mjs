import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {parseBoardProfile, H743_PROFILE, F446_PROFILE} from '../board-profiles.mjs';
import {experimentInput, runBoard} from '../board-lab-model.mjs';
const {instance}=await WebAssembly.instantiate(await readFile(new URL('../board-decision.wasm',import.meta.url)));
const run=(id,profile)=>runBoard(experimentInput(id,profile),instance.exports.board_decision,profile);
const sample={
  version:1,name:'가상 핀 배열',source:'https://example.org/board/reference',
  pins:['V','G','CLK','DAT','AN','RX'].map((net,index)=>({header:'J2',number:index+1,name:net,net})),
  bindings:{power:'J2.1',ground:'J2.2',scl:'J2.3',sda:'J2.4',adc:'J2.5',uartRx:'J2.6'},
};
test('ST official header profiles map the same policy on two layouts',()=>{
  assert.equal(H743_PROFILE.bindings.adc,'CN9.1');
  assert.equal(F446_PROFILE.pins['CN8.1'].net,'PA0');
  assert.equal(F446_PROFILE.pins['CN9.3'].net,'PA10');
  const second=run('normal',F446_PROFILE);
  assert.equal(second.wiring['mic.OUT'].actual,'PA0');
  assert.match(second.events.find(event=>event.key==='camera').link,/PA10 UART/);
  const expected={normal:'NORMAL',future:'DEGRADED',close:'DANGER',swap:'FAULT',ground:'DEGRADED'};
  for(const profile of [H743_PROFILE,F446_PROFILE]) for(const [id,status] of Object.entries(expected))
    assert.equal(run(id,profile).actual,status);
});
test('custom pins and role bindings need no change to the clock or decision code',()=>{
  const profile=parseBoardProfile(sample);
  assert.equal(run('normal',profile).actual,'NORMAL');
  assert.equal(run('swap',profile).actual,'FAULT');
  assert.equal(run('close',profile).actual,'DANGER');
});
test('reject ambiguous routing and unsafe source addresses',()=>{
  assert.throws(()=>parseBoardProfile({...sample,source:'javascript:alert(1)'}));
  assert.throws(()=>parseBoardProfile({...sample,pins:[...sample.pins,sample.pins[0]]}),/중복/);
  assert.throws(()=>parseBoardProfile({...sample,bindings:{...sample.bindings,uartRx:'J2.1'}}),/서로 다른/);
});
