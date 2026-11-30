import {compileCircuit} from './circuit-sketch.mjs?v=30';
import {inspectExample,readyExample} from './circuit-ai-example.mjs?v=30';
import {benchModules,benchSensors,gpioExample,sensorExample} from './circuit-modules.mjs?v=30';
import {extraSensors,sensorAddress,sensorCombinations} from './sensor-catalog.mjs';
import {sensorPlan} from './circuit-sensor-routes.mjs';
import {pinMode} from './circuit-engine.mjs?v=25';

export const stateNames={NORMAL:'정상',WARNING:'주의',DANGER:'위험',DEGRADED:'일부 센서 점검',FAULT:'거리 센서 오류'};

export function mountCircuitDock({ui,context,update,openPins,describe,focusPort,openExample}) {
  const edit=ui['sketch-source'];
  let result=null,index=-1,timer=null,running=false,boardKey='',debugLine=0;
  let image=null,imageUrl='',aiIntent='code';
  const tabs=[...document.querySelectorAll('[data-bench-panel]')];
  function show(panel,scroll=true) {
    for(const tab of tabs) {
      const selected=tab.dataset.benchPanel===panel;
      tab.setAttribute('aria-pressed',String(selected));
      ui['bench-'+tab.dataset.benchPanel].hidden=!selected;
    }
    if(scroll)ui['bench-side'].scrollIntoView({block:'nearest'});
  }
  for(const tab of tabs)tab.onclick=()=>{
    if(tab.dataset.benchPanel==='ai')setAIIntent('code');
    show(tab.dataset.benchPanel);
  };
  ui['code-pins'].onclick=openPins;
  ui['sensor-sketch'].onclick=()=>{
    edit.value=sensorExample(context().project.profile);
    edit.dispatchEvent(new Event('input'));
  };

  function cancel(message='실행을 정지했습니다. 마지막 출력이 유지됩니다.') {
    if(timer!==null)clearTimeout(timer);
    timer=null;
    running=false;
    ui['run-sketch'].disabled=false;
    ui['stop-sketch'].disabled=true;
    if(message)ui['sketch-status'].textContent=message;
    update();
  }

  function open(preset,key) {
    cancel('');
    resetPreview();
    result=null;index=-1;boardKey=key;
    showStep(null);
    ui['debug-status'].textContent='회로를 검사하거나 코드에서 줄 단위 실행을 시작하세요.';
    ui['debug-diagnostics'].replaceChildren();
    ui['sketch-status'].textContent='코드를 실행하면 작업대의 GPIO가 바뀝니다.';
    setImage(null);
    const {project}=context();
    if(preset==='sensor')edit.value=sensorExample(project.profile);
    else if(preset==='gpio')edit.value=gpioExample(project.profile);
    else {
      let saved;
      try{saved=localStorage.getItem('embedlab-sketch-'+key);}catch{}
      edit.value=saved || gpioExample(project.profile);
    }
  }

  function insertPin(code) {
    show('code');
    const start=edit.selectionStart,end=edit.selectionEnd;
    edit.setRangeText(code,start,end,'end');
    edit.dispatchEvent(new Event('input'));
    edit.focus();
  }

  function collect(resume) {
    const {project,stimulus}=context();
    return compileCircuit(edit.value,project,stimulus,resume);
  }
  function apply(snapshot) {
    const {project}=context();
    if(!snapshot?.gpio)return;
    const keys=new Set([...Object.keys(project.gpio),...Object.keys(snapshot.gpio)]);
    if([...keys].some(key=>project.gpio[key]!==snapshot.gpio[key])||project.duty!==snapshot.duty) {
      project.gpio={...snapshot.gpio};
      project.duty=snapshot.duty;
      ui.duty.value=snapshot.duty;
      update();
    }
  }

  function showStep(snapshot) {
    debugLine=snapshot?.line??0;
    const source=edit.value.split('\n')[debugLine-1]??'';
    ui['debug-source'].hidden=!debugLine;
    ui['debug-line'].hidden=!debugLine;
    if(debugLine)ui['debug-line'].textContent=debugLine+'행  '+source.trim();
    ui['sketch-serial'].textContent=snapshot?.logs?.slice(-30).join('\n')||'출력 없음';
    const {project}=context();
    const modes=new Set(Object.keys(snapshot?.gpio??{}));
    const outputPins=new Map();
    for(const pin of Object.values(project.profile.pins)) {
      const mode=pinMode(project,pin.id);
      if(mode&&mode!=='input')outputPins.set(pin.net,mode.toUpperCase());
    }
    const vars=Object.entries(snapshot?.variables??{}).map(([key,value])=>key+' = '+String(value));
    const values=debugLine ? [...vars,...Array.from(outputPins,([pin,mode])=>pin+' '+mode)] : [];
    ui['sketch-variables'].textContent=values.join('\n')||'실행 전';
  }

  function checks(observed=result) {
    const {project,stimulus}=context();
    const list=ui['debug-diagnostics'];
    const notes=[];
    function append(title,text,action) {
      const row=document.createElement('li');
      const label=document.createElement('strong');
      label.textContent=title;
      const line=document.createElement('span');
      line.textContent=text;
      row.append(label,line);
      if(action) {
        const button=document.createElement('button');
        button.type='button';button.textContent='위치 보기';button.onclick=action;
        row.append(button);
      }
      notes.push(row);
    }
    for(const error of observed?.diagnostics??[]) {
      append(error.line+'행 · '+error.title,error.message,()=>jump(error.line));
    }
    if(!project.power)append('작업대 전원 꺼짐','전원을 켜고 회로를 다시 확인하세요.');
    if(project.modules?.length) {
      const hardware=benchSensors(project,stimulus);
      for(const link of hardware.connections.filter(item=>item.present&&!item.matches)) {
        const pin=link.actual?describe(link.actual):'미연결';
        append(describe(link.id),pin+' → '+(link.expected?describe(link.expected):'핀맵에서 설계 핀 지정'),()=>focusPort(link.id));
      }
      if(project.modules.includes('pi')&&!hardware.csi)append('카메라 CSI 경로 끊김','Camera Module 3의 CSI를 Raspberry Pi 5의 CSI에 연결하세요.',()=>focusPort('module.pi.CSI'));
      if(hardware.data.ready.camera&&!hardware.data.decision.visionFresh)append('영상 데이터 제외','영상 나이 '+stimulus.cameraAgeMs+' ms · 허용 범위 0–1500 ms');
    }
    const fault=ui.power.classList.contains('fault')?ui.power.innerText:'';
    if(fault)append('전원 보호 작동',fault+' · 전선 목록에서 같은 경로에 묶인 출력과 전원을 확인하세요.');
    if(!notes.length)append('검사 완료','현재 배선과 확인한 코드에서 오류가 발견되지 않았습니다.');
    list.replaceChildren(...notes);
  }

  function jump(line) {
    show('code');
    const rows=edit.value.split('\n');
    const start=rows.slice(0,line-1).reduce((sum,row)=>sum+row.length+1,0);
    edit.focus();
    edit.setSelectionRange(start,start+(rows[line-1]?.length??0));
    edit.scrollTop=Math.max(0,(line-4)*20);
  }
  ui['debug-source'].onclick=()=>jump(debugLine);

  function debugStart() {
    cancel('');
    result=collect();
    index=-1;
    show('debug');
    checks();
    showStep(null);
    ui['debug-status'].textContent=result.trace.length?'다음 줄을 누르면 해당 줄의 출력이 회로에 적용됩니다.':'실행할 코드가 없습니다. 검사 결과를 확인하세요.';
  }

  function next(all=false) {
    if(running||!result)debugStart();
    if(index+1>=result.trace.length)return;
    index=all?result.trace.length-1:index+1;
    const snapshot=result.trace[index];
    apply(snapshot);
    showStep(snapshot);
    const state=snapshot.logs.at(-1);
    ui['debug-status'].textContent=index+1===result.trace.length ?
      (result.completed?'실행 완료':'오류가 발생하기 전까지 실행했습니다.') : snapshot.line+'행 실행 · '+snapshot.time+' ms';
    if(stateNames[state])ui['debug-status'].textContent+=' · '+stateNames[state];
  }

  function start() {
    cancel('');
    result=collect();
    index=-1;
    checks();
    if(!result.completed) {
      show('debug');
      ui['debug-status'].textContent='실행이 중단되었습니다. 아래 오류 위치를 확인하세요.';
      ui['sketch-status'].textContent='코드 오류로 실행하지 못했습니다.';
      return;
    }
    running=true;
    ui['run-sketch'].disabled=true;ui['stop-sketch'].disabled=false;
    ui['sketch-status'].textContent=result.hasLoop?'실행 중 · loop() 반복':'코드 실행 중';
    play();
  }

  function play() {
    if(!running)return;
    const time=result.trace[index+1]?.time;
    while(index+1<result.trace.length&&result.trace[index+1].time===time)index++;
    const snapshot=result.trace[index];
    apply(snapshot);
    showStep(snapshot);
    const state=snapshot?.logs.at(-1);
    ui['debug-status'].textContent=stateNames[state]?'코드 출력 · '+stateNames[state]:'실행 중';
    if(index+1<result.trace.length) {
      timer=setTimeout(play,result.trace[index+1].time-time);
      return;
    }
    if(!result.hasLoop) {cancel('실행 완료 · 작업대에서 핀과 출력을 확인하세요.');return;}
    timer=setTimeout(()=>{
      const previous=result;
      result=collect(previous);
      index=-1;
      if(!result.completed) {cancel('실행 중 오류가 발생했습니다.');show('debug');checks();return;}
      play();
    },Math.max(0,40-result.time));
  }

  ui['run-sketch'].onclick=start;
  ui['stop-sketch'].onclick=()=>cancel();
  ui['debug-sketch'].onclick=debugStart;
  ui['step-sketch'].onclick=()=>next();
  ui['continue-sketch'].onclick=()=>next(true);
  ui['debug-check'].onclick=()=>{checks(collect());ui['debug-status'].textContent='현재 회로와 코드를 검사했습니다.';};
  edit.oninput=()=>{
    cancel('코드가 변경되었습니다. 실행을 눌러 적용하세요.');
    result=null;
    try{if(edit.value.length<=50000)localStorage.setItem('embedlab-sketch-'+boardKey,edit.value);}catch{}
  };
  edit.onkeydown=event=>{
    if((event.ctrlKey||event.metaKey)&&event.key==='Enter'){event.preventDefault();start();}
  };
  window.addEventListener('pagehide',()=>cancel(''));

  function makePrompt() {
    const {project,stimulus}=context();
    const execution=collect();
    const errors=(execution.diagnostics??[]).slice(0,10).map(item=>item.line+'행 '+item.title+' '+item.message).join('\n');
    const hardware=project.modules?.length?benchSensors(project,stimulus):null;
    const problems=(hardware?.connections??[])
      .filter(link=>link.present&&!link.matches)
      .map(link=>describe(link.id)+' · 관찰 '+(link.actual?describe(link.actual):'미연결')+' · 설계 '+describe(link.expected)).join('\n');
    const log=(execution.logs??[]).slice(-12).join('\n');
    if(aiIntent==='diagnose')return [
      '다음 가상 회로 고장을 한국어 세 줄로 설명하세요. 관찰, 수정 한 가지, 같은 입력의 재시험 순서입니다.',
      '핀 번호와 신호 이름은 검증된 관찰에서 그대로 인용하세요. 이미지에서 읽기 어려운 값은 추정하지 마세요.',
      '검증된 관찰\n'+(problems||'필수 단자의 오배선이나 단선이 발견되지 않았습니다.'),
      '시리얼 출력\n'+(log||'출력 없음'),
      '계측 화면 · '+ui.reading.textContent+' '+ui['reading-unit'].textContent+' / '+ui['cursor-readout'].textContent,
      '현재 조건 · 거리 '+stimulus.distanceCm+' cm · 영상 나이 '+stimulus.cameraAgeMs+' ms',
      '설계에서 UART 입력은 '+describe(project.profile.bindings.uartRx)+'입니다.',
      '실행 결과 · '+(errors||'코드 실행 오류 없음'),
      ui['bench-ai-request'].value.trim(),
    ].join('\n\n');
    const pins=Object.values(project.profile.pins).filter(pin=>pinMode(project,pin.id))
      .map(pin=>pin.id+'='+pin.name+'/'+pin.net);
    const join=(a,b)=>describe(a)+' ↔ '+describe(b);
    return [
      'Write an EmbedLab virtual-board sketch. Return only the complete source code.',
      'For automatic layout, configure up to three LEDs plus an optional buzzer with pinMode in setup. For a buzzer put // BUZZER: <GPIO> on its own line. Order LED pinMode calls green, yellow, red if using three. Sensors are placed from the API calls in the source.',
      'Use void setup()/loop(), int/float/bool/String, pinMode, digitalWrite, digitalRead, analogRead, analogWrite, delay, millis, Serial.println. Only the designated PWM and ADC pins provide those functions.',
      'Bench-only API: hw.distance(0x29), hw.sound(ADC_GPIO), hw.temperature(0x76), hw.visionFresh(UART_RX_GPIO), hw.person(UART_RX_GPIO). Do not add libraries.',
      'Additional sensors and verified input pins. An unwired sensor returns -1000, or -1 for touch. Do not invent other pins.',
      Object.entries(extraSensors).map(([id,sensor])=>{
        const route=sensorPlan(project,id).routes.find(({from})=>/\.(OUT|VOUT)$/.test(from));
        const pin=sensor.address!==undefined?sensorAddress(sensor):project.profile.pins[route?.to]?.net;
        return sensor.name+': '+(pin?'hw.'+sensor.method+'('+pin+')':'no free input');
      }).join('; '),
      'Use separate output GPIOs; never use sensor bus pins as LED outputs.',
      'Board '+project.profile.name,
      'ADC '+project.profile.bindings.adc+', PWM '+(project.profile.bindings.pwm??'none')+', UART RX '+project.profile.bindings.uartRx,
      'GPIO '+pins.join(', '),
      'Wires\n'+project.wires.slice(0,80).map(({a,b})=>join(a,b)).join('\n'),
      'Check results\n'+errors,
      'Detected wiring mismatches\n'+problems,
      'Serial output\n'+log,
      'Meter display: '+ui.reading.textContent+' '+ui['reading-unit'].textContent+' / '+ui['cursor-readout'].textContent,
      'Current sketch\n'+edit.value.slice(0,9500),
      'User request\n'+ui['bench-ai-request'].value.trim(),
    ].join('\n\n');
  }
  const answer=ui['bench-ai-answer'];
  let preview;
  function resetPreview() {preview=null;ui['bench-ai-preview'].hidden=true;}
  function sourceFromAnswer() {
    const text=answer.value.trim();
    return (text.match(/\x60\x60\x60[^\n]*\n([\s\S]+?)\x60\x60\x60/)?.[1]??text).trim();
  }
  function buildPreview() {
    resetPreview();
    try {
      const {project,stimulus}=context();
      const code=sourceFromAnswer();
      if(!code)throw Error('코드를 입력하세요.');
      preview={...inspectExample(code,project.profile,stimulus),code,original:project};
      ui['bench-ai-plan'].textContent='자동 배치 · '+preview.summary.join(' · ')+'. 적용하면 현재 작업대가 이 예제로 바뀝니다.';
      ui['bench-ai-preview'].hidden=false;
      ui['bench-ai-status'].textContent='가상 보드에서 코드를 검사했습니다. 센서와 핀을 확인한 뒤 예제를 여세요.';
      return true;
    } catch(error) {
      ui['bench-ai-status'].textContent='예제 배치 확인 · '+error.message;
      return false;
    }
  }
  answer.addEventListener('input',resetPreview);
  ui['bench-ai-place'].onclick=buildPreview;
  ui['bench-ai-confirm'].onclick=()=>{
    if(!preview||preview.original!==context().project||preview.code!==sourceFromAnswer()) {resetPreview();return;}
    const {project,code}=preview;
    openExample(project,code);
    ui['bench-ai-status'].textContent='예제의 센서와 배선을 작업대에 배치했습니다.';
  };
  function loadExample(id) {
    try {
      setAIIntent('code');
      answer.value=readyExample(id,context().project.profile);
      showAnswer();
      if(buildPreview())ui['bench-ai-status'].textContent='내장 예제입니다. 아래 자동 배치 내용을 확인하세요.';
    } catch(error) {ui['bench-ai-status'].textContent=error.message;}
  }
  for(const control of ui['ai-examples'].querySelectorAll('[data-ai-example]'))control.onclick=()=>loadExample(control.dataset.aiExample);
  for(const [label,examples] of [['센서 1개',extraSensors],['센서 조합',sensorCombinations]]) {
    const group=document.createElement('optgroup');
    group.label=label;
    group.append(...Object.entries(examples).map(([id,item])=>new Option(item.name,id)));
    ui['extra-example'].append(group);
  }
  ui['extra-example-load'].onclick=()=>loadExample(ui['extra-example'].value);
  function setAIIntent(intent) {
    if(intent!==aiIntent) {
      resetPreview();ui['bench-ai-place'].hidden=true;
      answer.value='';answer.hidden=true;ui['bench-ai-label'].hidden=true;ui['bench-ai-apply'].hidden=true;
    }
    aiIntent=intent;
    ui['bench-ai-evidence'].hidden=intent!=='diagnose';
    ui['ai-examples'].hidden=intent==='diagnose';
    ui['bench-ai-evidence'].textContent=intent==='diagnose'?'첨부 이미지와 현재 배선·코드·시리얼 출력을 사용합니다.':'';
  }

  function setImage(file) {
    if(imageUrl)URL.revokeObjectURL(imageUrl);
    image=file;
    imageUrl=file?URL.createObjectURL(file):'';
    ui['debug-image-preview'].hidden=!image;
    if(image)ui['debug-image-preview'].src=imageUrl;
    else ui['debug-image-preview'].removeAttribute('src');
    ui['debug-image-status'].textContent=image?(image.name??'오실로스코프 캡처')+' 첨부됨':'';
    ui['debug-ai'].hidden=!image;
  }
  ui['debug-image'].onchange=()=>{
    const file=ui['debug-image'].files[0];
    ui['debug-image'].value='';
    if(!file)return;
    if(file.size>8_000_000||!['image/jpeg','image/png','image/webp'].includes(file.type)) {
      ui['debug-image-status'].textContent='8MB 이하의 PNG, JPG, WebP를 선택하세요.';
      return;
    }
    setImage(file);
  };
  ui['debug-use-scope'].onclick=()=>{
    if(ui['scope-chart'].dataset.hasSamples!=='true') {
      ui['debug-image-status'].textContent='오실로스코프에서 신호를 측정한 뒤 파형을 첨부하세요.';
      return;
    }
    const scope=ui['scope-chart'];
    const capture=document.createElement('canvas');
    capture.width=scope.width;capture.height=scope.height;
    const paint=capture.getContext('2d');
    paint.fillStyle='#132638';
    paint.fillRect(0,0,capture.width,capture.height);
    paint.drawImage(scope,0,0);
    capture.toBlob(blob=>{if(blob)setImage(blob);},'image/png');
  };
  ui['debug-ai'].onclick=()=>{
    setAIIntent('diagnose');
    const {project,stimulus}=context();
    const missing=project.modules?.length ? benchSensors(project,stimulus).connections.filter(link=>link.present&&!link.matches) : [];
    if(missing.length) {
      const link=missing[0];
      ui['bench-ai-evidence'].textContent='회로 검사 · '+describe(link.id)+' '+(link.actual?'오배선':'미연결')+' · 설계 단자 '+describe(link.expected);
    }
    ui['bench-ai-request'].value='첨부한 계측·배선 증거와 현재 회로 로그를 비교해 원인과 복구 시험을 알려 주세요.';
    show('ai');
  };
  function showAnswer() {
    answer.hidden=false;ui['bench-ai-label'].hidden=false;ui['bench-ai-apply'].hidden=aiIntent!=='code';
    ui['bench-ai-place'].hidden=aiIntent!=='code';
  }
  async function localInference(prompt,attachment,intent) {
    const content=[{type:'text',text:prompt}];
    if(attachment) {
      const data=await new Promise((resolve,reject)=>{
        const reader=new FileReader();
        reader.onload=()=>resolve(reader.result);reader.onerror=()=>reject(reader.error);
        reader.readAsDataURL(attachment);
      });
      content.push({type:'image_url',image_url:{url:data}});
    }
    const response=await fetch('http://127.0.0.1:18081/v1/chat/completions',{
      method:'POST',headers:{'Content-Type':'application/json'},signal:AbortSignal.timeout(90000),
      body:JSON.stringify({model:'embedlab-vision',messages:[{role:'user',content}],temperature:.15,max_tokens:intent==='diagnose'?320:720}),
    });
    if(!response.ok)throw Error('로컬 모델 응답을 확인할 수 없습니다 (HTTP '+response.status+').');
    const data=await response.json();
    const text=data.choices?.[0]?.message?.content;
    if(typeof text!=='string'||!text.trim())throw Error('로컬 모델이 답변을 반환하지 않았습니다.');
    return text;
  }
  ui['bench-ai-paste'].onclick=()=>{showAnswer();answer.focus();};
  ui['bench-ai-copy'].onclick=async()=>{
    try{await navigator.clipboard.writeText(makePrompt());ui['bench-ai-status'].textContent='핀·회로·코드를 포함한 프롬프트를 복사했습니다.';}
    catch{ui['bench-ai-status'].textContent='클립보드를 사용할 수 없습니다.';}
  };
  ui['bench-ai-run'].onclick=async()=>{
    const status=ui['bench-ai-status'],trigger=ui['bench-ai-run'];
    if(!ui['bench-ai-request'].value.trim()) {status.textContent='요청 내용을 입력하세요.';return;}
    const local=ui['bench-ai-provider'].value==='local';
    const model=globalThis.LanguageModel;
    if(!local&&!model){status.textContent='이 브라우저에서 내장 AI를 사용할 수 없습니다. 예제, 로컬 모델 또는 프롬프트 복사를 사용할 수 있습니다.';return;}
    resetPreview();
    trigger.disabled=true;
    const origin=context().project,intent=aiIntent;
    let session,response;
    const prompt=makePrompt();
    try{
      const attached=aiIntent==='diagnose'?image:null;
      if(local) {
        status.textContent='이 PC의 모델에서 분석하고 있습니다.';
        response=await localInference(prompt,attached,intent);
      } else {
        const modalities=attached?{expectedInputs:[{type:'text'},{type:'image'}]}:{};
        if(await model.availability(modalities)==='unavailable')throw Error('기기에서 모델을 실행할 수 없습니다.');
        status.textContent='기기에서 요청을 처리하고 있습니다.';
        session=await model.create({...modalities,monitor(monitor){
          monitor.addEventListener('downloadprogress',event=>{status.textContent='내장 모델 준비 중 · '+Math.round(event.loaded*100)+'%';});
        }});
        response=await session.prompt(attached?[{role:'user',content:[{type:'text',value:prompt},{type:'image',value:attached}]}]:prompt);
      }
      if(origin!==context().project||intent!==aiIntent)return;
      answer.value=response;
      showAnswer();
      if(intent==='diagnose')status.textContent='AI 진단을 받았습니다. 연결을 한 곳씩 바꾸고 결과를 재검증하세요.';
      else buildPreview();
    } catch(error) {
      status.textContent=(local?'로컬 모델 연결을 확인하세요. ':'')+error.message+' 프롬프트 복사를 이용할 수 있습니다.';
    }
    finally {session?.destroy();trigger.disabled=false;}
  };
  ui['bench-ai-apply'].onclick=()=>{
    const code=sourceFromAnswer();
    const {project,stimulus}=context();
    const validation=code ? compileCircuit(code,project,stimulus) : null;
    if(!validation?.completed||!validation.trace.length) {
      const error=validation?.diagnostics[0];
      ui['bench-ai-status'].textContent=error ? error.line+'행 · '+error.message : '실행할 수 있는 코드가 없습니다.';
      return;
    }
    edit.value=code;edit.dispatchEvent(new Event('input'));
    show('code');
    ui['sketch-status'].textContent='검사한 코드를 넣었습니다. 실행하면 회로에 적용됩니다.';
  };
  return {show,open,cancel,insertPin,isRunning:()=>running};
}
