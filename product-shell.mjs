import {getBoard,selectedBoardId} from './hardware-registry.mjs?v=10';
import {mountAppearance} from './appearance.mjs?v=10';
const view = location.pathname.includes('development-studio') ? 'studio' : location.pathname.includes('hardware-lab') ? 'hardware' : location.pathname.includes('rtos-lab') ? 'rtos' : location.pathname.includes('assignment2') ? 'trace' : 'design';
const icons = {
  grid: '<rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/>',
  trace: '<path d="M3 12h4l3-8 4 16 3-8h4"/>',
  chip: '<rect x="6" y="6" width="12" height="12" rx="2"/><path d="M9 2v4m6-4v4M9 18v4m6-4v4M2 9h4m-4 6h4m12-6h4m-4 6h4"/>',
  time: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  spark: '<path d="m12 3 2.5 6.5L21 12l-6.5 2.5L12 21l-2.5-6.5L3 12l6.5-2.5L12 3Z"/>',
  menu: '<path d="M4 6h16M4 12h16M4 18h16"/>',
  arrow: '<path d="M5 12h14m-5-5 5 5-5 5"/>',
  book: '<path d="M4 4h6a3 3 0 0 1 3 3v14a4 4 0 0 0-4-2H4V4Zm16 0h-5a2 2 0 0 0-2 2m0 15a4 4 0 0 1 4-2h3V4Z"/>',
  check:'<path d="m5 12 4 4L19 6"/>',
};
const icon = name => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${icons[name] ?? icons.grid}</svg>`;
const pages = [
  { id:'studio', label:'개발 스튜디오', file:'development-studio.html', icon:'chip', sub:'블록 · 코드 · 결선 · 디버그' },
  { id:'design', label:'설계 워크스페이스', file:'design-studio.html', icon:'grid', sub:'상태와 설계 모델' },
  { id:'debug', label:'멀티모달 디버깅', file:'assignment3.html', icon:'trace', sub:'고장 재현과 수정 비교' },
  { id:'trace', label:'센서 데이터 추적', file:'assignment2.html', icon:'trace', sub:'입력부터 출력까지' },
  { id:'hardware', label:'하드웨어 실습', file:'hardware-lab.html', icon:'chip', sub:'보드와 센서 연결' },
  { id:'rtos', label:'RTOS 실행 분석', file:'rtos-lab.html', icon:'time', sub:'태스크와 스케줄링' },
];
const current = pages.find(page => page.id === view);
document.body.classList.add('product-app');
document.body.dataset.view = view;
document.documentElement.dataset.view=view;
document.title = `${current.label} · EmbedLab`;
const mainRoot = document.querySelector('body > .shell, body > .page');
mainRoot.classList.add('product-main');

document.body.insertAdjacentHTML('afterbegin', `
  <div class="product-overlay" id="product-overlay"></div>
  <aside class="product-sidebar" aria-label="워크스페이스 메뉴">
    <nav class="ide-activity-rail" aria-label="작업 모드">${pages.map(p=>`<a href="./${p.file}" class="${p.id===view?'active':''}" title="${p.label}" aria-label="${p.label}">${icon(p.icon)}</a>`).join('')}<button type="button" data-open-guide title="실습 가이드" aria-label="실습 가이드 열기">${icon('spark')}</button></nav>
    <a class="product-brand" href="./index.html"><span class="product-logo">${icon('chip')}</span><span>EmbedLab<small>STM32 실습실</small></span></a>
    <div class="project-switch"><span class="project-avatar">WS</span><div><strong>작업자 위험 감지</strong><span>STM32 멀티센서 프로젝트</span></div><span class="switch-chevron">⌄</span></div>
    <span class="nav-label">프로젝트 탐색기</span>
    <nav class="product-nav">${pages.map(p=>`<a href="./${p.file}" class="${p.id===view?'selected':''}" ${p.id===view?'aria-current="page"':''}>${icon(p.icon)}<span>${p.label}</span>${p.id===view?'<i></i>':''}</a>`).join('')}</nav>
    <div class="sidebar-guide"><span class="guide-orbit">${icon('spark')}</span><strong>막히는 부분이 있나요?</strong><p>현재 실습을 분석하고<br>다음 단계를 확인하세요.</p><button type="button" data-open-guide>실습 가이드 열기 ${icon('arrow')}</button></div>
    <div class="sidebar-bottom"><span class="local-dot"></span><div><strong>브라우저 워크스페이스</strong><small>실물 보드 연결 없음</small></div><span class="workspace-avatar">ME</span></div>
  </aside>
  <header class="product-topbar">
    <div class="product-breadcrumb"><button class="menu-toggle" type="button" id="menu-toggle" aria-label="메뉴 열기" aria-expanded="false">${icon('menu')}</button><span>워크스페이스</span><b>/</b><strong>${current.label}</strong></div>
    <div class="product-header-actions"><span class="runtime-pill"><i></i>시뮬레이션</span><button class="ide-run-button" id="ide-run" type="button"><span>▶</span>${view==='hardware'?'자동 연결':'실습 재생'}</button><button class="guide-toggle" type="button" data-open-guide>${icon('spark')}<span>실습 가이드</span></button></div>
  </header>
  <nav class="ide-document-tabs" aria-label="열린 실습">${pages.map(p=>`<a href="./${p.file}" class="${p.id===view?'active':''}" ${p.id===view?'aria-current="page"':''}>${icon(p.icon)}<span>${p.label}</span>${p.id===view?'<i class="tab-saved-dot" title="현재 실습"></i>':''}</a>`).join('')}</nav>`);
const documentTabs=document.querySelector('.ide-document-tabs'),activeDocument=documentTabs.querySelector('.active');
const circuitLink=document.createElement('a');
circuitLink.href='./index.html';
circuitLink.textContent='회로 실습';
circuitLink.className='heading-action';
document.querySelector('.product-header-actions').prepend(circuitLink);
documentTabs.scrollLeft=Math.max(0,activeDocument.offsetLeft+activeDocument.offsetWidth-documentTabs.clientWidth+12);

const intro = mainRoot.querySelector('.intro, .page-intro');
const descriptions = {
  studio: ['개발 스튜디오','예제를 실행하거나 저장한 프로젝트를 엽니다. 코드와 센서 연결은 필요할 때 바꿀 수 있습니다.'],
  design: ['설계 워크스페이스','센서 상황을 선택하고 경보가 울리는 과정과 설계도를 살펴봅니다.'],
  trace: ['센서 데이터 추적','상황을 선택하면 센서의 원시값, 보드 입력, 처리 코드와 경보 출력을 연결해 보여줍니다.'],
  hardware: ['하드웨어 실습','센서와 보드 핀을 연결하고, 입력 변화에 따라 달라지는 표시등과 경보를 확인합니다.'],
  rtos: ['RTOS 실행 분석','태스크의 실행 순서, 큐와 공유 자원, 경보 반영 시간을 시간축에서 확인하세요.'],
};
if (intro) {
  intro.className = 'product-page-heading';
  intro.innerHTML = `<div><div class="page-context"><span class="context-dot"></span>작업자 위험 감지 프로젝트<span class="context-board">NUCLEO-H743ZI2</span></div><h1>${descriptions[view][0]}</h1><p>${descriptions[view][1]}</p></div><a class="heading-action" href="./${pages[(pages.findIndex(p=>p.id===view)+1)%pages.length].file}">다음 실습 ${icon('arrow')}</a>`;
  if(view === 'design') intro.insertAdjacentHTML('afterend', `<section class="practice-launcher" aria-label="실습 바로가기">${pages.filter(p=>p.id!=='design').map((p,i)=>`<a href="./${p.file}" class="group flex items-center gap-3 rounded-xl border border-slate-200 bg-white p-4 transition hover:-translate-y-0.5 hover:border-indigo-300 hover:shadow-md"><span class="launch-icon">${icon(p.icon)}</span><div><strong>${p.label}</strong><span>${p.sub}</span></div><span class="launch-arrow">↗</span></a>`).join('')}</section>`);
}

// Keep technical evidence available without making it the primary workflow.
const boundary = view === 'hardware' ? mainRoot.querySelector('.boundary') : view === 'trace' ? mainRoot.querySelector('.evidence') : view === 'rtos' ? mainRoot.querySelector('.rtos-explain') : null;
if (boundary) {
  const details=document.createElement('details');details.className='product-details';
  const summary=document.createElement('summary');summary.innerHTML=`${icon('book')}<span>연결 사양 · 실행 환경 · 참고 자료</span><span class="details-caret">⌄</span>`;
  boundary.before(details);details.append(summary,boundary);
  if(view==='trace'){
    const audit=document.createElement('p');audit.className='product-audit-note';
    audit.innerHTML='<a href="./docs/ASSIGNMENT2_EXACT_REQUIREMENTS_AUDIT.md">실제 과제 요구사항과 현재 구현 상태 대조 보기 ↗</a>';
    details.append(audit);
  }
}
for(const el of mainRoot.querySelectorAll('.index,.eyebrow')) {
  const labels={SCENARIO:'실험 조건','LIVE DESIGN TRACE':'실시간 모니터',ARCHITECTURE:'보드 구성','SOFTWARE METHODS':'설계 모델','HARDWARE SPECIFICATION':'하드웨어', 'DESIGN DECISIONS':'판정 로직','EVIDENCE BOUNDARY':'실행 환경'};
  const clean=el.textContent.replace(/^\d+\s*\/\s*/, '').trim();
  el.textContent=labels[clean]??clean;
}
mainRoot.querySelectorAll('.tiny-tag').forEach(el=>{if(el.textContent==='DETERMINISTIC')el.textContent='예제 입력';});
const controllerLabel=mainRoot.querySelector('.arch-controller>span');if(controllerLabel)controllerLabel.textContent='로컬 제어기';
const footer=mainRoot.querySelector('footer');if(footer)footer.innerHTML='<span>EmbedLab</span><span>브라우저 시뮬레이션</span>';

document.body.insertAdjacentHTML('beforeend', `
  <section class="agent-drawer" id="agent-drawer" aria-label="실습 가이드" hidden>
    <header><span class="agent-symbol">${icon('spark')}</span><div><strong>실습 가이드</strong><span>현재 프로젝트를 함께 살펴봐요</span></div><button id="close-guide" type="button" aria-label="가이드 닫기">×</button></header>
    <div class="agent-content"><span class="agent-mode"><i></i>로컬 분석</span><h2>어디부터 살펴볼까요?</h2><p class="agent-intro">현재 실습 상태를 읽고 연결 문제와 다음 확인 항목을 안내합니다.</p><div class="agent-context"><span>열린 실습</span><strong>${current.label}</strong><small>NUCLEO-H743ZI2 · 멀티센서 위험 감지</small></div><div class="agent-actions"><button type="button" data-guide-action="analyze">${icon('trace')}현재 상태 분석${icon('arrow')}</button><button type="button" data-guide-action="next">${icon('check')}다음 확인 항목${icon('arrow')}</button><button type="button" data-guide-action="danger">${icon('spark')}위험 거리 예제 실행${icon('arrow')}</button></div><div id="agent-result" class="agent-result" aria-live="polite"><strong>실습을 열고 바로 시작하세요.</strong><p>위의 작업을 선택하면 현재 화면의 값을 기준으로 안내합니다.</p></div></div><footer>규칙 기반 실습 안내 · 외부 AI 모델 연결 없음</footer>
  </section>`);

const menuButton=document.getElementById('menu-toggle');
function closeMenu(){document.body.classList.remove('nav-open');menuButton.setAttribute('aria-expanded','false');}
menuButton.addEventListener('click',()=>{const opened=document.body.classList.toggle('nav-open');menuButton.setAttribute('aria-expanded',String(opened));});
document.getElementById('product-overlay').addEventListener('click',closeMenu);
const drawer=document.getElementById('agent-drawer');
document.querySelectorAll('[data-open-guide]').forEach(button=>button.addEventListener('click',()=>{drawer.hidden=false;closeMenu();}));
document.getElementById('close-guide').addEventListener('click',()=>{drawer.hidden=true;});
document.addEventListener('keydown',event=>{if(event.key==='Escape'){drawer.hidden=true;closeMenu();}});
const text=id=>document.getElementById(id)?.textContent?.trim();
function result(title,body){const region=document.getElementById('agent-result');region.replaceChildren();const h=document.createElement('strong'),p=document.createElement('p');h.textContent=title;p.textContent=body;region.append(h,p);}
drawer.addEventListener('click',event=>{
  const action=event.target.closest('[data-guide-action]')?.dataset.guideAction;if(!action)return;
  if(action==='danger'){
    if(view==='studio'){const input=document.getElementById('distance');input.value=72;input.dispatchEvent(new Event('input'));document.getElementById('run-project').click();result('위험 거리 입력 실행','코드의 조건과 LED·부저 출력을 확인하세요.');return;}
    const target=view==='design'?document.querySelector('[data-scenario="danger"]'):view==='trace'?document.querySelector('[data-case="danger"]'):document.querySelector('[data-preset="danger"]');
    if(view==='hardware')document.getElementById('auto-wire')?.click();
    target?.click();result('위험 거리 예제를 적용했어요.','거리 72 cm에서 DANGER가 표시되는지 확인하세요. 이 값은 실습 입력이며 실제 센서 측정값은 아닙니다.');return;
  }
  if(action==='next'){
    const next={studio:'코드 또는 블록을 작성하고 결선과 입력을 설정하세요. 검사 후 오류 위치와 수정 제안을 확인하고 디버그 시작으로 한 줄씩 실행하세요.',design:'시나리오를 적용한 뒤 StateChart, SDL, Petri net, UML 탭을 바꿔 같은 사건이 어떻게 표현되는지 비교하세요.',trace:'센서 탭에서 원시값과 핀 경로를 확인한 뒤 처리 단계의 재생 버튼을 눌러 경보까지 추적하세요.',hardware:'센서 포트와 보드 핀을 연결하세요. 13개 경로가 맞으면 거리 슬라이더를 100 cm 이하로 이동해 경보를 확인하세요.',rtos:'CPU 부하 증가 예제를 고른 뒤 타임라인을 이동하세요. 선점과 마감시간 위반이 생기는 시점을 비교하세요.'};
    result('다음으로 확인할 항목',next[view]);return;
  }
  const stateText=text(view==='studio'?'studio-status':view==='design'?'status-chip':view==='trace'?'result-state':view==='hardware'?'state-name':'alarm');
  const reason=text(view==='studio'?'studio-reason':view==='design'?'status-desc':view==='trace'?'result-reason':view==='hardware'?'state-reason':'decision-reason');
  const extra=view==='hardware'?` 배선 상태는 ${text('wire-count')}입니다.`:view==='rtos'?` 현재 ${text('time-value')}, CPU는 ${text('running')} 실행 중입니다.`:'';
  result(`현재 상태: ${stateText??'대기'}`,`${reason??'입력을 선택해 실습을 시작하세요.'}${extra} 거리 센서 입력을 사용할 수 없으면 센서 오류로 표시합니다. 거리 입력이 정상이고 100 cm 이하이면 위험 경보가 우선합니다.`);
});

// IDE output observes the existing browser model; it is not a UART monitor.
document.body.insertAdjacentHTML('beforeend', `<section class="ide-console" aria-label="시뮬레이션 출력 패널"><div class="ide-console-toolbar"><button type="button" data-console-tab="output" class="active">출력</button><button type="button" data-console-tab="environment">실행 환경</button><span>시뮬레이션 세션</span><button type="button" id="console-toggle" aria-label="출력 패널 펼치기" aria-expanded="false">⌃</button></div><div class="ide-console-content" id="console-content" hidden><pre id="ide-output"></pre><div id="ide-environment" hidden><strong>브라우저 실행 환경</strong><p>JavaScript 모델 · NUCLEO-H743ZI2 연결 설계</p><p>실물 보드 미연결 · STM32 펌웨어 및 실제 FreeRTOS 미실행</p><p>출력에는 현재 웹 실습에서 관찰한 상태 변화가 기록됩니다. UART 수신 로그가 아닙니다.</p></div></div></section><div class="ide-statusbar"><span>${icon('chip')}worker-safety<span class="status-separator">/</span>NUCLEO-H743ZI2</span><span><i></i>시뮬레이션<span class="status-separator">|</span><b id="ide-live-state">대기</b><span class="status-separator">|</span>보드 미연결</span></div>`);
const consoleContent=document.getElementById('console-content'),consoleToggle=document.getElementById('console-toggle');
let consoleTab='output';
function setConsole(open){consoleContent.hidden=!open;document.body.classList.toggle('console-open',open);consoleToggle.setAttribute('aria-expanded',String(open));consoleToggle.setAttribute('aria-label',open?'출력 패널 접기':'출력 패널 펼치기');consoleToggle.textContent=open?'⌄':'⌃';}
consoleToggle.addEventListener('click',()=>setConsole(consoleContent.hidden));
document.querySelectorAll('[data-console-tab]').forEach(button=>button.addEventListener('click',()=>{
  consoleTab=button.dataset.consoleTab;setConsole(true);
  document.querySelectorAll('[data-console-tab]').forEach(b=>b.classList.toggle('active',b===button));
  document.getElementById('ide-output').hidden=consoleTab!=='output';document.getElementById('ide-environment').hidden=consoleTab!=='environment';
}));
document.getElementById('ide-run').addEventListener('click',()=>document.getElementById(view==='studio'?'run-project':view==='hardware'?'auto-wire':'play')?.click());
const outputLines=[];let lastSnapshot='';
function observeModel(){
  const currentState=text(view==='studio'?'studio-status':view==='design'?'status-chip':view==='trace'?'result-state':view==='hardware'?'state-name':'alarm')??'대기';
  const reason=text(view==='studio'?'studio-reason':view==='design'?'status-desc':view==='trace'?'result-reason':view==='hardware'?'state-reason':'decision-reason')??'실습 초기화';
  const wiring=view==='hardware'?` · 배선 ${text('wire-count')}`:'';
  const snapshot=`${currentState} · ${reason}${wiring}`;
  document.getElementById('ide-live-state').textContent=currentState;
  if(snapshot===lastSnapshot)return;lastSnapshot=snapshot;
  outputLines.push(`[${new Date().toLocaleTimeString('en-GB',{hour12:false,timeZone:'Asia/Seoul'})}] SIM  ${snapshot}`);
  if(outputLines.length>24)outputLines.shift();
  document.getElementById('ide-output').textContent=outputLines.join('\n');
}
const monitorTarget=document.getElementById(view==='studio'?'studio-status':view==='design'?'status-chip':view==='trace'?'result-state':view==='hardware'?'state-name':'alarm');
if(monitorTarget)new MutationObserver(observeModel).observe(monitorTarget,{childList:true,subtree:true,characterData:true});
if(document.readyState==='complete')observeModel();
else window.addEventListener('load',observeModel,{once:true});

mountAppearance();

if(['hardware','studio'].includes(view)){
 const updateBoardContext=board=>{document.querySelectorAll('.context-board').forEach(el=>el.textContent=board.name);document.querySelector('.agent-context small').textContent=board.name+' · 멀티센서 위험 감지';const status=document.querySelector('.ide-statusbar>span');for(const node of status.childNodes)if(node.nodeType===3&&node.textContent.includes('NUCLEO-'))node.textContent=node.textContent.replace(/NUCLEO-[A-Z0-9]+/g,board.name);document.querySelector('#ide-environment p').textContent='JavaScript 모델 · '+board.name+' 연결 설계';};
 updateBoardContext(getBoard(selectedBoardId()));window.addEventListener('embedlab-board-change',e=>updateBoardContext(getBoard(e.detail.boardId)));
}
