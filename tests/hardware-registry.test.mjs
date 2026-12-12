import test from 'node:test';
import assert from 'node:assert/strict';
import {BOARD_PROFILES,getBoard,SENSOR_CATALOG,validateBoardProfile,validateSensorDescriptor} from '../hardware-registry.mjs';
import {simulateHardware,connectionState,DEFAULT_STIMULUS} from '../hardware-lab-model.mjs';
import {executeProject,DEFAULT_CODE} from '../src/studio-model.mjs';
import {SENSOR_ADAPTERS,readSensor} from '../sensor-adapters.mjs';
test('센서 기술자마다 실제 모델 어댑터가 존재하며 미등록 센서는 거부한다',()=>{for(const d of SENSOR_CATALOG)assert.equal(typeof SENSOR_ADAPTERS[d.adapter],'function');assert.throws(()=>readSensor('unknown',{}));});
test('등록 보드의 핀 계약과 센서 기술자가 유효하다',()=>{assert.equal(Object.keys(BOARD_PROFILES).length,2);for(const b of Object.values(BOARD_PROFILES))assert.equal(validateBoardProfile(b),true);for(const s of SENSOR_CATALOG)assert.equal(validateSensorDescriptor(s),true);assert.equal(validateSensorDescriptor({id:'bad'}),false);assert.equal(validateBoardProfile({id:'bad'}),false);});
test('알 수 없는 보드를 정상 보드로 대체하지 않는다',()=>assert.throws(()=>getBoard('unknown')));
for(const board of Object.values(BOARD_PROFILES)){
 test(`${board.name}: 기본 결선과 코드 실행`,()=>{const code=DEFAULT_CODE.replaceAll('PA3',board.adcPin);const result=executeProject({boardId:board.id,code});assert.equal(result.completed,true);assert.equal(result.outputs.led,'green');assert.equal(result.hardware.connection.correctCount,13);assert.ok(result.hardware.events.find(e=>e.key==='mic').link.includes(board.adcPin));});
 test(`${board.name}: Pi 단절이 거리 경보를 차단하지 않는다`,()=>{const result=simulateHardware({boardId:board.id,stimulus:{...DEFAULT_STIMULUS,distanceCm:72},failures:{piCsi:true}});assert.equal(result.ready.camera,false);assert.equal(result.ready.tof,true);assert.equal(result.decision.state,'DANGER');const service=simulateHardware({boardId:board.id,failures:{piService:true}});assert.equal(service.ready.camera,false);});
}
test('F446에서 H743 ADC 핀 코드는 PA0 수정 제안을 받는다',()=>{const result=executeProject({boardId:'nucleo-f446re',code:DEFAULT_CODE});const d=result.diagnostics.find(d=>d.code==='CODE_INTERFACE');assert.ok(d.message.includes('PA0'));assert.equal(d.fix.text,'"PA0"');});
test('F446 UART 경로와 오결선 진단이 PA10 계약을 따른다',()=>{const board=getBoard('nucleo-f446re');const wires={...board.wires,'camera.TX':'PA0'};const c=connectionState(wires,board.id);assert.equal(c.ports['camera.TX'].expected,'PA10');assert.equal(c.modules.camera,false);const ok=executeProject({boardId:board.id,code:'io.print(hw.person("USART1"));',stimulus:{...DEFAULT_STIMULUS,person:true}});assert.equal(ok.completed,true);assert.equal(ok.logs[0],'true');});
