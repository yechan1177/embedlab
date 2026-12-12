import {basicSetup} from 'codemirror';
import {cpp,cppLanguage} from '@codemirror/lang-cpp';
import {EditorState} from '@codemirror/state';
import {EditorView,keymap} from '@codemirror/view';
import {setDiagnostics} from '@codemirror/lint';
import {openSearchPanel} from '@codemirror/search';
import {createSerialMonitor} from '../serial-monitor.mjs';
import {getBoard,selectedBoardId} from '../hardware-registry.mjs';

const $=id=>document.getElementById(id);
const mainName=()=>project.name+'.ino';
const storageKey='embedlab-firmware-project-v1';
const targets={h743:'nucleo-h743zi2',f446:'nucleo-f446re'};
const local=location.hostname==='127.0.0.1';
const baseName=/^[A-Za-z][A-Za-z0-9_-]{0,39}$/;
const reserved=/^(?:CON|PRN|NUL|AUX|COM[1-9]|LPT[1-9])$/i;
const sourceName=/^([A-Za-z][A-Za-z0-9_-]{0,39})\.(ino|c|cpp|h|hpp)$/;
const starter='#include <Arduino.h>\n\nvoid setup() {\n  pinMode(LED_BUILTIN, OUTPUT);\n  Serial.begin(115200);\n}\n\nvoid loop() {\n  digitalWrite(LED_BUILTIN, HIGH);\n  Serial.println("LED on");\n  delay(500);\n  digitalWrite(LED_BUILTIN, LOW);\n  delay(500);\n}\n';

function newProject(name,board) {
  return {version:1,name,board,files:{[name+'.ino']:starter}};
}
function validSource(name) {
  const match=sourceName.exec(name);
  return Boolean(match && !reserved.test(match[1]));
}
function checkProject(value) {
  if(value?.version!==1 || typeof value.name!=='string' || !baseName.test(value.name) ||
    reserved.test(value.name) || !Object.hasOwn(targets,value.board) || !value.files ||
    typeof value.files!=='object' || Array.isArray(value.files)) throw Error('프로젝트 이름, 대상 보드와 파일 형식을 확인하세요.');
  const entries=Object.entries(value.files);
  if(entries.length<1 || entries.length>32 || !Object.hasOwn(value.files,value.name+'.ino') ||
    new Set(entries.map(([name])=>name.toLowerCase())).size!==entries.length)
    throw Error('프로젝트와 이름이 같은 .ino 파일을 포함해 32개 이하를 저장하세요.');
  let bytes=0;
  const encoder=new TextEncoder();
  for(const [name,code] of entries) {
    if(!validSource(name) || typeof code!=='string' || code.includes('\0')) throw Error('지원하는 소스 파일 이름과 형식을 확인하세요.');
    bytes+=encoder.encode(code).length;
  }
  if(bytes>720000) throw Error('전체 소스 크기는 720 KB 이하여야 합니다.');
  return {version:1,name:value.name,board:value.board,files:Object.fromEntries(entries)};
}
let project=newProject('EmbedLab',selectedBoardId()===targets.f446?'f446':'h743');
try {const saved=localStorage.getItem(storageKey);if(saved)project=checkProject(JSON.parse(saved));} catch {}
let active=mainName();
let openFiles=new Set([active]);
const states=new Map();
let dirty=false;
let busy=false;
let revision=0;
let diagnostics=[];
let build=null;
let runtime=null;
let nameAction='';
let uploadBuild=null;
const message=text=>$('firmware-message').textContent=text;
const log=text=>$('firmware-log').textContent=text;
const selectedBoard=()=>getBoard(targets[project.board]);

function updateButtons() {
  $('firmware-build').disabled=busy || !runtime?.available;
  $('firmware-flash').disabled=busy || !runtime?.programmer || !build;
  $('artifact-download').disabled=!build;
  $('firmware-refresh').disabled=busy;
}

function invalidate(sourceChanged=true) {
  revision++;
  if(sourceChanged) dirty=true;
  build=null;
  if(diagnostics.length) {
    diagnostics=[];
    renderIssues();
    queueMicrotask(refreshDiagnostics);
  }
  updateButtons();
}

const arduinoCompletion=cppLanguage.data.of({
  autocomplete(context) {
    const word=context.matchBefore(/[A-Za-z_]\w*/);
    if(!word) return null;
    const options=['pinMode','digitalWrite','digitalRead','analogRead','analogWrite','delay',
      'millis','micros','Serial','LED_BUILTIN','INPUT','INPUT_PULLUP','OUTPUT','HIGH','LOW']
      .map(label=>({label,type: label===label.toUpperCase()?'constant':label==='Serial'?'variable':'function'}));
    return {from:word.from,options,validFor:/^\w*$/};
  },
});
function editorState(filename) {
  return EditorState.create({doc:project.files[filename],extensions:[
    basicSetup,cpp(),arduinoCompletion,EditorState.tabSize.of(2),
    keymap.of([
      {key:'Mod-s',run:()=>{save();return true;}},
      {key:'Mod-Enter',run:()=>{void compile();return true;}},
    ]),
    EditorView.updateListener.of(change=>{
      if(!change.docChanged || !Object.hasOwn(project.files,filename))return;
      project.files[filename]=change.state.doc.toString();
      invalidate();
    }),
  ]});
}
const editor=new EditorView({state:editorState(active),parent:$('firmware-editor')});
function renderFiles() {
  $('firmware-project-name').textContent=project.name;
  $('firmware-board').value=project.board;
  function fileButton(filename) {
    const button=document.createElement('button');button.type='button';button.textContent=filename;
    button.setAttribute('aria-current',String(filename===active));
    button.onclick=()=>openFile(filename);
    return button;
  }
  $('firmware-file-list').replaceChildren(...Object.keys(project.files).sort((a,b)=>a===mainName()?-1:b===mainName()?1:a.localeCompare(b)).map(filename=>{
    const row=document.createElement('li');row.append(fileButton(filename));return row;
  }));
  $('firmware-tabs').replaceChildren(...Array.from(openFiles,filename=>fileButton(filename)));
}
function openFile(filename,line,column) {
  if(!Object.hasOwn(project.files,filename))return;
  openFiles.add(filename);
  if(filename!==active) {
    states.set(active,editor.state);
    active=filename;
    const existing=states.get(filename);
    editor.setState(existing ?? editorState(filename));
  }
  renderFiles();
  refreshDiagnostics();
  if(line) {
    const row=editor.state.doc.line(Math.min(editor.state.doc.lines,Math.max(1,line)));
    const anchor=Math.min(row.to,row.from+Math.max(0,(column??1)-1));
    editor.dispatch({selection:{anchor},effects:EditorView.scrollIntoView(anchor,{y:'center'})});
  }
  editor.focus();
}

function refreshDiagnostics() {
  const doc=editor.state.doc;
  const relevant=diagnostics.filter(item=>item.file===active && item.line>=1 && item.line<=doc.lines);
  editor.dispatch(setDiagnostics(editor.state,relevant.map(item=>{
    const row=doc.line(item.line);
    const from=Math.min(row.to,row.from+Math.max(0,item.column-1));
    return {from,to:Math.min(row.to,from+1),severity:item.severity,message:item.message};
  })));
}
function renderIssues() {
  $('firmware-issues').value=String(diagnostics.length);
  $('no-diagnostics').hidden=diagnostics.length!==0;
  $('firmware-diagnostics').replaceChildren(...diagnostics.map(item=>{
    const row=document.createElement('li');
    const button=document.createElement('button');button.type='button';
    button.textContent=(item.severity==='error'?'오류':'경고')+' · '+item.file+' '+item.line+'행 · '+item.message;
    button.onclick=()=>openFile(item.file,item.line,item.column);
    row.append(button);return row;
  }));
}

function resetProject(next) {
  project=next;
  active=mainName();
  openFiles=new Set([active]);
  states.clear();
  editor.setState(editorState(active));
  invalidate(false);
  dirty=false;
  renderFiles();
  serial.refresh();
  log('빌드하면 컴파일 결과가 표시됩니다.');
}

function save() {
  try {
    localStorage.setItem(storageKey,JSON.stringify(checkProject(project)));
    dirty=false;
    message(project.name+' 프로젝트를 브라우저에 저장했습니다.');
  } catch(error){message('저장할 수 없습니다. '+error.message);}
}

function download(name,contents,mime) {
  const url=URL.createObjectURL(new Blob([contents],{type:mime}));
  const a=document.createElement('a');
  a.href=url;a.download=name;a.click();
  setTimeout(()=>URL.revokeObjectURL(url),1000);
}
function exportProject() {
  try {
    download(project.name+'.embedlab.json',JSON.stringify(checkProject(project),null,2),'application/json');
    message('다른 PC의 펌웨어 IDE에서 이 프로젝트를 열 수 있습니다.');
  }catch(error){message('내보낼 수 없습니다. '+error.message);}
}

async function importProject(input) {
  const file=input.files[0];
  if(!file)return;
  try {
    if(file.size>1600000)throw Error('프로젝트 파일이 너무 큽니다.');
    const replacement=checkProject(JSON.parse(await file.text()));
    if(dirty&&!confirm('저장하지 않은 변경이 있습니다. 프로젝트를 열까요?'))return;
    resetProject(replacement);
    dirty=true;
    message(project.name+' 프로젝트를 열었습니다.');
  }catch(error){message('프로젝트를 열 수 없습니다. '+error.message);}
  finally{input.value='';}
}
async function importFiles(input) {
  if(!input.files.length)return;
  try {
    const files={...project.files};
    let last;
    for(const file of input.files) {
      if(!validSource(file.name)||file.size>720000)throw Error(file.name+' 파일의 이름과 크기를 확인하세요.');
      const existing=Object.keys(files).find(name=>name.toLowerCase()===file.name.toLowerCase());
      if(existing&&!confirm(existing+' 파일을 가져온 소스로 바꿀까요?'))return;
      last=existing??file.name;
      files[last]=await file.text();
    }
    const next=checkProject({...project,files});
    const previous=active;
    project=next;
    states.clear();
    editor.setState(editorState(previous));
    invalidate();
    openFile(last);
    message('소스 파일을 가져왔습니다.');
  }catch(error){message('소스를 가져올 수 없습니다. '+error.message);}
  finally{input.value='';}
}

function showPanel(name) {
  for(const panel of document.querySelectorAll('[data-panel]')) {
    const selected=panel.dataset.panel===name;
    panel.setAttribute('aria-pressed',String(selected));
    $('ide-'+panel.dataset.panel).hidden=!selected;
  }
}
async function discover() {
  if(!local) {
    $('firmware-health').textContent='소스를 편집할 수 있습니다. 실제 ARM 빌드는 PC의 로컬 IDE에서 실행합니다.';
    $('firmware-refresh').hidden=true;
    updateButtons();
    return;
  }
  try {
    const response=await fetch('./api/ide/status',{cache:'no-store'});
    if(!response.ok)throw Error();
    runtime=await response.json();
    $('firmware-health').textContent=runtime.message+(runtime.programmer?' · 업로드 도구 확인됨':'');
    $('local-package').hidden=Boolean(runtime.token);
  }catch {
    runtime=null;
    build=null;
    $('local-package').hidden=false;
    $('firmware-health').textContent='로컬 빌드 서버가 응답하지 않습니다. 설치 방법을 확인하세요.';
  }
  updateButtons();
}
async function request(action,payload) {
  const response=await fetch('./api/ide/'+action,{
    method:'POST',
    headers:{'Content-Type':'application/json','X-EmbedLab-Token':runtime.token},
    body:JSON.stringify(payload),
  });
  const data=await response.json();
  if(!response.ok)throw Error(data.message);
  return data;
}

async function compile() {
  if(busy || !runtime?.available) {
    if(!local)message('로컬 IDE 받기에서 ARM 빌드 환경을 여세요.');
    return;
  }
  let data;
  try {data=checkProject(project);}catch(error){message(error.message);return;}
  busy=true;
  build=null;
  updateButtons();
  const initial=revision;
  showPanel('build');
  log(selectedBoard().name+'용으로 ARM 빌드 중입니다.');
  try {
    const result=await request('build',{...data,debug:$('debug-symbols').checked});
    log(result.log);
    if(initial!==revision){message('편집 내용이 바뀌었습니다. 현재 소스를 다시 빌드하세요.');return;}
    diagnostics=result.issues;
    renderIssues();
    refreshDiagnostics();
    if(result.ok) {
      build={id:result.buildId,board:data.board};
      message('빌드 완료 · '+result.files.join(', '));
    }else{
      message('빌드에 실패했습니다. 문제 목록과 빌드 기록을 확인하세요.');
      if(diagnostics.length)showPanel('problems');
    }
  }catch(error){log(error.message);message('빌드 요청을 마치지 못했습니다.');}
  finally {busy=false;updateButtons();}
}

async function chooseUpload() {
  if(!build || busy || !runtime?.programmer)return;
  $('firmware-upload-dialog').returnValue='';
  $('firmware-upload-confirm').disabled=true;
  $('firmware-device').replaceChildren();
  $('firmware-upload-note').textContent=selectedBoard().name+' · ST-LINK 검색 중';
  uploadBuild=build;
  $('firmware-upload-dialog').showModal();
  try {
    const {serials,log:output}=await request('devices',{});
    $('firmware-device').replaceChildren(...serials.map(id=>new Option(id,id)));
    $('firmware-upload-note').textContent=serials.length ? selectedBoard().name+'에 연결된 ST-LINK를 선택하세요.' : 'ST-LINK가 발견되지 않았습니다.';
    $('firmware-upload-confirm').disabled=!serials.length;
    if(!serials.length)log(output);
  }catch(error){$('firmware-upload-note').textContent=error.message;}
}
async function upload() {
  if($('firmware-upload-dialog').returnValue!=='upload'||!build||build!==uploadBuild||busy)return;
  const serial=$('firmware-device').value;
  busy=true;
  updateButtons();
  showPanel('build');
  log('대상 MCU를 확인하고 펌웨어를 업로드합니다.');
  try {
    const result=await request('upload',{buildId:build.id,serial});
    log(result.log);
    message(result.ok?'업로드와 쓰기 검증을 마쳤습니다.':'업로드를 확인하지 못했습니다. 빌드 기록을 확인하세요.');
  }catch(error){log(error.message);message('업로드 요청을 마치지 못했습니다.');}
  finally{busy=false;updateButtons();}
}

function nameDialog(action) {
  nameAction=action;
  $('firmware-dialog-title').textContent={project:'새 프로젝트',create:'새 소스 파일',rename:'파일 이름 바꾸기'}[action];
  $('firmware-name').value=action==='project'?'MySketch':action==='rename'?active:'module.cpp';
  $('firmware-name-error').textContent=action==='project'?'영문으로 시작하는 이름을 사용하세요.':'예시 module.cpp, module.h';
  $('firmware-name-dialog').showModal();
  $('firmware-name').select();
}
function applyName(event) {
  event.preventDefault();
  const name=$('firmware-name').value.trim();
  try {
    if(nameAction==='project') {
      if(dirty&&!confirm('저장하지 않은 변경이 있습니다. 새 프로젝트를 열까요?'))return;
      resetProject(checkProject(newProject(name,project.board)));
      dirty=true;
    } else {
      if(!validSource(name)) throw Error('영문 파일 이름과 .ino, .c, .cpp, .h, .hpp 확장자를 확인하세요.');
      const original=nameAction==='rename'?active:null;
      if(Object.keys(project.files).some(file=>file!==original&&file.toLowerCase()===name.toLowerCase()))
        throw Error('같은 이름의 파일이 있습니다.');
      const files={...project.files,[name]:original?project.files[original]:''};
      if(original&&original!==name)delete files[original];
      project=checkProject({...project,files});
      if(original&&original!==name) {
        states.delete(original);
        openFiles.delete(original);
      }
      invalidate();
      openFile(name);
    }
    $('firmware-name-dialog').close();
    message(nameAction==='project'?'새 프로젝트를 열었습니다.':'프로젝트 파일을 수정했습니다.');
  }catch(error){$('firmware-name-error').textContent=error.message;}
}
function deleteFile() {
  if(active===mainName()||!confirm(active+' 파일을 삭제할까요?'))return;
  const filename=active;
  delete project.files[filename];
  openFiles.delete(filename);
  openFile(mainName());
  states.delete(filename);
  invalidate();
  $('firmware-manage-dialog').close();
}

const serial=createSerialMonitor($('firmware-serial'),{getBoard:selectedBoard,usbOnly:true});
$('firmware-board').addEventListener('change',()=>{
  project.board=$('firmware-board').value;
  invalidate();
  serial.refresh();
  message(selectedBoard().name+'용으로 빌드합니다.');
});
$('firmware-refresh').onclick=discover;
$('firmware-new').onclick=()=>nameDialog('project');
$('firmware-create-file').onclick=()=>nameDialog('create');
$('firmware-name-cancel').onclick=()=>$('firmware-name-dialog').close();
$('firmware-name-form').onsubmit=applyName;
$('firmware-add-files').onclick=()=>$('firmware-sources').click();
$('firmware-sources').onchange=event=>importFiles(event.target);
$('firmware-save').onclick=save;
$('firmware-export').onclick=exportProject;
$('firmware-open').onclick=()=>$('firmware-import').click();
$('firmware-import').onchange=event=>importProject(event.target);
$('firmware-find').onclick=()=>openSearchPanel(editor);
$('firmware-file-menu').onclick=()=>{
  $('firmware-manage-title').textContent=active;
  $('firmware-delete').disabled=active===mainName();
  $('firmware-rename').disabled=active===mainName();
  $('firmware-manage-dialog').showModal();
};
$('firmware-rename').onclick=()=>{$('firmware-manage-dialog').close();nameDialog('rename');};
$('firmware-delete').onclick=deleteFile;
$('firmware-build').onclick=compile;
$('firmware-flash').onclick=chooseUpload;
$('firmware-upload-dialog').addEventListener('close',upload);
$('artifact-download').onclick=()=>{if(build)location.href='./api/ide/artifacts/'+encodeURIComponent(build.id);};
$('debug-symbols').onchange=()=>invalidate(false);
for(const button of document.querySelectorAll('[data-panel]'))button.onclick=()=>showPanel(button.dataset.panel);
window.addEventListener('beforeunload',event=>{if(dirty){event.preventDefault();event.returnValue=true;}});
renderFiles();
renderIssues();
updateButtons();
void discover();
