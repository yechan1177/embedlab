const $=id=>document.getElementById(id);
try{
 const response=await fetch('./demo-script.json?v=13');if(!response.ok)throw new Error('대본 파일을 불러오지 못했습니다.');
 const {steps}=await response.json();let index=0;
 function show(next){
  index=Math.min(steps.length-1,Math.max(0,next));const step=steps[index];
  for(const [id,value] of Object.entries({title:step.title,time:step.time,counter:`${index+1} / ${steps.length}`,focus:step.focus,expected:step.expected,fallback:step.fallback}))$(id).textContent=value;
  $('actions').replaceChildren(...step.actions.map(text=>{const li=document.createElement('li');li.textContent=text;return li;}));
  $('script').replaceChildren(...step.script.map(text=>{const p=document.createElement('p');p.textContent=text;return p;}));
  $('open').href='./'+step.url;$('prev').disabled=index===0;$('next').disabled=index===steps.length-1;
  document.querySelectorAll('#steps button').forEach((button,i)=>{if(i===index)button.setAttribute('aria-current','step');else button.removeAttribute('aria-current');});
  const tool=$('tool');const differs=tool.dataset.source!==step.url;
  $('status').textContent=!tool.hidden&&differs?'미리보기는 이전 실습을 유지합니다. 실행을 멈추고 저장한 뒤 이 단계 실습 열기를 누르세요.':'단계 선택은 실습을 자동 실행하지 않습니다.';
  history.replaceState(null,'',`#step-${index+1}`);
 }
 $('steps').replaceChildren(...steps.map((step,i)=>{const b=document.createElement('button');b.type='button';b.append(document.createTextNode(`${i+1}. ${step.title}`));const small=document.createElement('small');small.textContent=step.time;b.append(small);b.onclick=()=>show(i);return b;}));
 $('preview').onclick=()=>{const tool=$('tool');if(tool.dataset.source!==steps[index].url){tool.src='./'+steps[index].url;tool.dataset.source=steps[index].url;}tool.hidden=false;$('close-preview').hidden=false;$('status').textContent='실습 창을 열었습니다. 실행 성공 여부는 실습 내부 결과를 확인하세요.';};
 $('close-preview').onclick=()=>{$('tool').hidden=true;$('close-preview').hidden=true;$('status').textContent='미리보기만 숨겼습니다. 실행 중지는 실습 내부에서 수행하세요.';};
 $('prev').onclick=()=>show(index-1);$('next').onclick=()=>show(index+1);
 const initial=Number(location.hash.replace('#step-',''))-1;show(Number.isInteger(initial)&&initial>=0?initial:0);
}catch(error){$('status').textContent=error.message;}
