import {evaluate} from './model.mjs';
import {evaluate as before} from './assignment3-before.mjs';

export const replayCases = Object.freeze([
  {key:'future', label:'미래 영상 시각 −30 ms', age:-30, distance:330, tofOk:true, expected:'DEGRADED'},
  {key:'fresh', label:'정상 영상 200 ms', age:200, distance:330, tofOk:true, expected:'WARNING'},
  {key:'expired', label:'영상 만료 1501 ms', age:1501, distance:330, tofOk:true, expected:'DEGRADED'},
  {key:'critical', label:'영상 시각 오류와 72 cm 접근', age:-30, distance:72, tofOk:true, expected:'DANGER'},
  {key:'tof', label:'유효 거리 미수신', age:200, distance:330, tofOk:false, expected:'FAULT'},
]);

export function replay(spec, evaluateAfter = evaluate) {
  const input = {distanceCm:spec.distance, soundIndex:.22, temperatureC:26, cameraPerson:true,
    visionAgeMs:spec.age, tofOk:spec.tofOk, micOk:true, envOk:true, cameraOk:true};
  const original = before(input);
  const corrected = evaluateAfter(input);
  return {case:spec.key, expected:spec.expected, input, original, corrected,
    pass:corrected.state === spec.expected};
}
