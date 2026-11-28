import {SENSOR_CATALOG} from './hardware-registry.mjs?v=10';
import {makeTofFrame,makeAdcSamples,decodeMic} from './assignment2-model.mjs';
export const SENSOR_ADAPTERS=Object.freeze({
 'tof-frame-8x8':({stimulus,ready})=>{const frame=makeTofFrame(stimulus.distanceCm,ready.tof),valid=frame.filter(z=>z.status===5&&Number.isFinite(z.mm));return {valid:ready.tof&&valid.length>0,value:valid.length?Math.min(...valid.map(z=>z.mm))/10:NaN,unit:'cm',frame};},
 'adc-rms-feature':({stimulus,ready})=>{const samples=makeAdcSamples(stimulus.soundLevel),feature=decodeMic(samples);return {valid:ready.mic,value:ready.mic?feature.soundIndex:NaN,unit:'index',samples,feature};},
 'environment-sample':({stimulus,ready})=>({valid:ready.env,value:ready.env?stimulus.temperatureC:NaN,unit:'°C'}),
 'pi-person-packet':({stimulus,ready})=>({valid:ready.camera&&stimulus.cameraAgeMs<=1500,value:ready.camera&&stimulus.cameraAgeMs<=1500&&!!stimulus.person,unit:'boolean',ageMs:stimulus.cameraAgeMs})
});
export function readSensor(id,context){const descriptor=SENSOR_CATALOG.find(s=>s.id===id);if(!descriptor||!Object.hasOwn(SENSOR_ADAPTERS,descriptor.adapter))throw Error(`등록된 신호 어댑터가 없습니다: ${String(id)}`);return SENSOR_ADAPTERS[descriptor.adapter](context);}
