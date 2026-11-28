import {projectScenarios,runFinalScenario} from './final-project-model.mjs';
import {stateText,stateExplanation} from './state-display.mjs';
const $=id=>document.getElementById(id);
const cases=$('scenario');
for(const [id,spec] of Object.entries(projectScenarios)) cases.add(new Option(spec.label,id));
const formatTime=ms=>ms==null?'—':ms+' ms';
let results, executeDecision;
function append(parent,tag,text){
  const element=document.createElement(tag);
  element.textContent=text;
  parent.append(element);
  return element;
}
function render(){
  const result=runFinalScenario(cases.value,executeDecision);
  results[cases.value]=result;
  const last=result.frames.at(-1);
  const state=$('project-state');
  state.textContent=stateText(last.decision);
  state.dataset.state=last.decision;
  $('project-reason').textContent=stateExplanation(last.decision);
  const indicators=$('project-indicators');
  indicators.replaceChildren();
  append(indicators,'span','표시등 '+{green:'초록',yellow:'노랑',red:'빨강'}[last.led]).dataset.led=last.led;
  append(indicators,'span','부저 '+{off:'꺼짐',pulse:'간헐적으로 울림',continuous:'계속 울림'}[last.buzzer]);
  $('project-summary').textContent=result.modeledResponseMs==null?'실험 중 기준 상태를 유지했습니다.':
    `이상 상황이 시작된 뒤 ${formatTime(result.modeledResponseMs)}에 예상 상태에 도달했습니다.`;
  const history=$('project-history');
  history.replaceChildren();
  for(const step of result.transitions){
    const row=append(history,'li','');
    const time=append(row,'time',formatTime(step.time));
    time.dateTime='PT'+step.time/1000+'S';
    append(row,'span',stateText(step.decision));
  }
}
$('project-run').addEventListener('click',render);
cases.addEventListener('change',()=>{if(results)render();});
$('project-export').addEventListener('click',()=>{
  const url=URL.createObjectURL(new Blob([JSON.stringify(results[cases.value],null,2)],{type:'application/json'}));
  const link=document.createElement('a');
  link.href=url;
  link.download='embedlab-final-'+cases.value+'.json';
  link.click();
  setTimeout(()=>URL.revokeObjectURL(url),1000);
});
try{
  const response=await fetch(new URL('./board-decision.wasm',import.meta.url));
  if(!response.ok) throw new Error('HTTP '+response.status);
  const {instance}=await WebAssembly.instantiate(await response.arrayBuffer());
  executeDecision=instance.exports.board_decision;
  results=Object.fromEntries(Object.keys(projectScenarios).map(id=>[id,runFinalScenario(id,executeDecision)]));
  for(const [id,result] of Object.entries(results)){
    const row=append($('project-table'),'tr','');
    append(row,'td',projectScenarios[id].label);
    append(row,'td',stateText(result.frames.at(-1).decision));
    append(row,'td',result.pass?'테스트 통과':'테스트 실패').className=result.pass?'pass':'fail';
    append(row,'td',formatTime(result.modeledResponseMs));
  }
  $('project-run').disabled=false;
  $('project-export').disabled=false;
  render();
}catch(error){
  $('project-state').textContent='실행할 수 없음';
  $('project-reason').textContent='페이지를 새로고침해 다시 시도하세요.';
  console.error(error);
}
