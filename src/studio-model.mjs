import {SerialInbox,BAUD_RATES} from '../serial-core.mjs';
import {getBoard,DEFAULT_BOARD_ID} from '../hardware-registry.mjs';
import { parse } from 'acorn';
import { EXPECTED_WIRES, simulateHardware, DEFAULT_STIMULUS } from '../hardware-lab-model.mjs';

export const DEFAULT_CODE = `// Embedded Script · 브라우저 모의 실행
rtos.task("sensor", 50, 4, 6);
rtos.task("alarm", 50, 5, 2);
rtos.queue("samples", 8);
const distance = hw.distance("I2C1", 0x29);
const sound = hw.sound("PA3");
const temperature = hw.temperature("I2C1", 0x76);
rtos.send("samples", distance);
const sample = rtos.receive("samples");
io.print("distance_cm", sample);
io.print("sound_index", sound);
io.print("temperature_C", temperature);
if (distance <= 100) {
  io.led("red");
  io.buzzer("continuous");
} else if (distance <= 250 || sound >= 0.78 || temperature >= 38) {
  io.led("yellow");
  io.buzzer("pulse");
} else {
  io.led("green");
  io.buzzer("off");
}
rtos.delay(50);
`;
export const FAULT_EXAMPLES = {
  serial:{label:'시리얼 입력·응답',code:'Serial.begin(115200);\nif (Serial.available() > 0) {\n  const command = Serial.readLine();\n  if (command !== null) {\n    Serial.print("echo: " );\n    Serial.println(command);\n    if (command === "LED ON") { io.led("red"); }\n    if (command === "LED OFF") { io.led("off"); }\n  }\n}\nconst distance = hw.distance("I2C1", 0x29);\nSerial.print("distance_cm=");\nSerial.println(distance);'},
  normal:{label:'정상 프로젝트',code:DEFAULT_CODE},
  syntax:{label:'문법 오류',code:DEFAULT_CODE.replace('0x29);','0x29;')},
  address:{label:'I²C 주소 오류',code:DEFAULT_CODE.replace('0x29','0x28')},
  pin:{label:'ADC 핀 오류',code:DEFAULT_CODE.replace('hw.sound("PA3")','hw.sound("PB8")')},
  wire:{label:'잘못된 결선',code:DEFAULT_CODE,wire:{'tof.SCL':'PA3'}},
  overload:{label:'RTOS 주기 초과',code:DEFAULT_CODE.replace('"sensor", 50, 4, 6','"sensor", 5, 4, 12')},
  queue:{label:'큐 포화',code:'rtos.queue("samples", 1);\nrtos.send("samples", 72);\nrtos.send("samples", 185);\nio.print(rtos.receive("samples"));'},
  mutex:{label:'뮤텍스 교착',code:'rtos.lock("I2C1");\nrtos.lock("I2C1");\nconst distance = hw.distance("I2C1", 0x29);\nrtos.unlock("I2C1");'},
  loop:{label:'무한 반복',code:'let counter = 0;\nwhile (true) {\n  counter++;\n}\nio.print(counter);'},
};
const SUPPORTED = new Set(['Program','VariableDeclaration','VariableDeclarator','Identifier','Literal','ExpressionStatement','CallExpression','MemberExpression','IfStatement','BlockStatement','BinaryExpression','LogicalExpression','UnaryExpression','AssignmentExpression','UpdateExpression','WhileStatement','ForStatement','EmptyStatement','BreakStatement','ContinueStatement']);
const API = new Set(['hw.distance','hw.sound','hw.analog','hw.temperature','hw.person','io.led','io.buzzer','io.print','Serial.begin','Serial.print','Serial.println','Serial.available','Serial.read','Serial.readLine','serial.begin','serial.print','serial.println','serial.available','serial.read','serial.readLine','rtos.task','rtos.queue','rtos.send','rtos.receive','rtos.lock','rtos.unlock','rtos.delay','Math.abs','Math.min','Math.max','Math.round','Math.floor','Math.ceil','Math.pow']);
const nameOf=node=>node?.type==='MemberExpression'&&!node.computed&&node.object.type==='Identifier'?`${node.object.name}.${node.property.name}`:null;
const loc=node=>({line:node?.loc?.start.line??1,from:node?.start??0,to:Math.max((node?.start??0)+1,node?.end??1)});
const issue=(code,title,message,node,extra={})=>({code,title,message,severity:'error',category:'software',...loc(node),...extra});
function walk(node,fn){if(!node||typeof node!=='object')return;if(node.type)fn(node);for(const [key,value]of Object.entries(node)){if(['loc','start','end'].includes(key))continue;if(Array.isArray(value))value.forEach(n=>walk(n,fn));else if(value&&typeof value==='object')walk(value,fn);}}
function patch(node,text,label){return {kind:'code',from:node.start,to:node.end,text,label};}
function syntaxFix(code,error){for(const c of [')','}',']',';']){const candidate=code.slice(0,error.pos)+c+code.slice(error.pos);try{parse(candidate,{ecmaVersion:2020,locations:true});return {kind:'code',from:error.pos,to:error.pos,text:c,label:`${c} 삽입`};}catch{}}return null;}
export function applyCodeFix(code,fix){if(fix?.kind!=='code')return code;return code.slice(0,fix.from)+fix.text+code.slice(fix.to);}

export function analyzeProject({boardId=DEFAULT_BOARD_ID,code=DEFAULT_CODE,wires=getBoard(boardId).wires,stimulus=DEFAULT_STIMULUS,failures={}}={},options={}){
  const board=getBoard(boardId);
  const diagnostics=[];let ast=null;const tasks=[],queues=[];
  if(typeof code!=='string'||code.length>50000)return {ast,diagnostics:[issue('CODE_SIZE','코드 길이 제한','코드는 50,000자 이하로 작성하세요.',null)],tasks,queues};
  for(const [port,expected]of Object.entries(options.externalHardware?{}:board.wires))if(wires[port]!==expected){
    const actual=wires[port];diagnostics.push(issue(actual?'HW_MISWIRE':'HW_OPEN',actual?'핀 연결이 다릅니다':'신호선이 연결되지 않았습니다',`${port}: ${actual??'미연결'} → 설계 핀 ${expected}. 이 경로를 쓰는 센서 입력은 무효가 됩니다.`,null,{category:'hardware',port,fix:{kind:'wire',port,pin:expected,label:`${expected}에 연결`}}));
  }
  if(failures.piCsi||failures.piService)diagnostics.push(issue('HW_PI_OFFLINE','Pi 영상 경로가 중단됐습니다','CSI 케이블 또는 Pi 처리 서비스를 복구하세요. 로컬 거리 경보는 유지됩니다.',null,{category:'hardware',severity:'warning',port:'camera.TX'}));
  if(failures.tof)diagnostics.push(issue('HW_TOF','거리 프레임 무효','ToF 오류가 주입되었습니다. 거리 판정을 사용할 수 없습니다.',null,{category:'hardware',port:'tof.SCL',fix:{kind:'fault',field:'tof',value:false,label:'ToF 오류 주입 해제'}}));
  if(failures.adcSaturation)diagnostics.push(issue('HW_ADC_CLIP','ADC 포화','예제 ADC가 4095에 고정됩니다. 실물에서는 전압·이득·입력 범위를 계측해야 합니다.',null,{category:'hardware',severity:'warning',port:'mic.OUT',fix:{kind:'fault',field:'adcSaturation',value:false,label:'포화 주입 해제'}}));
  if(stimulus.cameraAgeMs>1500)diagnostics.push(issue('HW_STALE','영상 결과가 오래됐습니다','영상 나이가 1500 ms를 초과해 사람 여부를 사용하지 않습니다. 로컬 거리 경보는 유지합니다.',null,{category:'hardware',severity:'warning',port:'camera.TX'}));
  try{ast=parse(code,{ecmaVersion:2020,locations:true});}catch(e){diagnostics.push(issue('CODE_SYNTAX','코드 문법 오류',e.message,null,{line:e.loc?.line??1,from:e.pos??0,to:(e.pos??0)+1,fix:syntaxFix(code,e)}));return {ast,diagnostics,tasks,queues};}
  walk(ast,node=>{
    if(node.type==='FunctionDeclaration'&&options.sketch){
      if(!ast.body.includes(node)||!['setup','loop'].includes(node.id?.name)||node.params.length||node.async||node.generator||
        ast.body.filter(item=>item.type==='FunctionDeclaration'&&item.id?.name===node.id?.name).length>1)
        diagnostics.push(issue('CODE_SKETCH','함수 선언을 확인하세요','매개변수 없는 setup()과 loop()를 한 번씩 선언할 수 있습니다.',node));
    }else if(!SUPPORTED.has(node.type))diagnostics.push(issue('CODE_UNSUPPORTED','지원하지 않는 문법',`${node.type}는 Embedded Script 실행 범위에 없습니다. 변수·조건·반복·지원 API를 사용하세요.`,node));
    if(node.type==='VariableDeclarator'&&node.id.type!=='Identifier')diagnostics.push(issue('CODE_PATTERN','단순 변수 이름을 사용하세요','구조 분해 선언은 지원하지 않습니다.',node));
    if(node.type==='CallExpression'){
      const name=nameOf(node.callee)??(node.callee.type==='Identifier'?node.callee.name:null);
      if(Object.hasOwn(options.api??{},name))return;
      if(!API.has(name)){
        const near=[...API].find(api=>api.toLowerCase()===name?.toLowerCase());
        diagnostics.push(issue('CODE_API','알 수 없는 API',`${name??'해당 함수'}는 지원 API가 아닙니다. API 도움말을 확인하세요.`,node,{fix:near?patch(node.callee,near,`${near}로 수정`):null}));return;
      }
      const args=node.arguments;
      const requireLiteral=(index,value,label)=>{
        const arg=args[index];if(!arg||arg.type!=='Literal')return;
        if(arg.value!==value)diagnostics.push(issue('CODE_INTERFACE',`${label} 설정이 다릅니다`,`${name}: 현재 ${String(arg.value)}, 이 프로젝트의 설계값은 ${String(value)}입니다.`,arg,{fix:patch(arg,typeof value==='string'?JSON.stringify(value):`0x${value.toString(16)}`,`${label} 수정`)}));
      };
      if(name==='hw.distance'){requireLiteral(0,'I2C1','통신 버스');requireLiteral(1,0x29,'ToF 주소');}
      if(name==='hw.temperature'){requireLiteral(0,'I2C1','통신 버스');requireLiteral(1,0x76,'BME688 주소');}
      if(name==='hw.sound'||name==='hw.analog')requireLiteral(0,board.adcPin,'ADC 핀');
      if(name==='hw.person')requireLiteral(0,board.uartBus,'UART');
      if(name==='rtos.task'){
        const [id,period,priority,cost]=args.map(a=>a.type==='Literal'?a.value:null);
        if([period,priority,cost].some(v=>typeof v!=='number')){diagnostics.push(issue('RTOS_DECLARATION','작업 설정은 숫자 상수로 선언하세요','task(이름, 주기ms, 우선순위, 작업비용ms)를 사용하세요.',node,{category:'rtos'}));return;}
        tasks.push({id,period,priority,cost,node});
        if(period<=0||cost<=0||priority<1||priority>9)diagnostics.push(issue('RTOS_RANGE','작업 설정 범위 오류','주기·비용은 양수, 우선순위는 1~9로 설정하세요.',node,{category:'rtos'}));
        else if(cost>period)diagnostics.push(issue('RTOS_DEADLINE','주기보다 작업 비용이 큽니다',`${id}: ${period} ms 안에 ${cost} ms 작업을 끝낼 수 없습니다. 주기 제안은 측정 전 설계 가정입니다.`,node,{category:'rtos',fix:patch(args[1],String(Math.ceil(cost*2/10)*10),'주기를 늘리는 제안 적용')}));
      }
      if(name==='rtos.queue')queues.push({name:args[0]?.value,capacity:args[1]?.value,node,capacityNode:args[1]});
    }
  });
  const utilization=tasks.filter(t=>t.period>0).reduce((n,t)=>n+t.cost/t.period,0);
  if(utilization>1)diagnostics.push(issue('RTOS_OVERLOAD','선언한 CPU 요구량이 100%를 넘습니다',`작업 비용/주기의 합은 ${(utilization*100).toFixed(1)}%입니다. 주기·실행 비용을 함께 재설계하세요.`,tasks[0]?.node,{category:'rtos'}));
  const alarm=tasks.find(t=>t.id==='alarm'),logger=tasks.find(t=>t.id==='logger');
  if(alarm&&logger&&alarm.priority<=logger.priority)diagnostics.push(issue('RTOS_PRIORITY','경보 우선순위가 기록 작업보다 낮습니다','경보 응답이 지연될 수 있습니다. 이 모델은 높은 숫자를 먼저 실행하도록 설계합니다.',alarm.node,{category:'rtos',severity:'warning',fix:logger.priority<9?patch(alarm.node.arguments[2],String(logger.priority+1),'경보 우선순위 제안 적용'):null}));
  return {ast,diagnostics,tasks,queues,utilization};
}

export function executeProject(project={},options={}){
  const board=getBoard(project.boardId??DEFAULT_BOARD_ID);
  const code=project.code??DEFAULT_CODE;
  const analysis=analyzeProject({...project,code},options);
  const diagnostics=[...analysis.diagnostics],trace=[],env=Object.create(null),constants=new Set(),logs=[],queues=Object.create(null),locks=new Set(),tasks=[];
  const outputs={led:'off',buzzer:'off',...options.initialOutputs};const inbox=new SerialInbox(project.serialInput??'');const serialEvents=[];let serialSeq=0,serialBaud=115200;let time=0,budget=options.budget??1200;
  if(options.variables)Object.assign(env,options.variables);
  for(const name of options.constants??[])constants.add(name);
  const hardware=options.externalHardware??simulateHardware({boardId:board.id,wires:project.wires??board.wires,stimulus:project.stimulus??DEFAULT_STIMULUS,failures:project.failures??{}});
  const blockMarkers=code.split('\n').map((line,index)=>({line:index+1,id:(()=>{const m=line.match(/^\s*\/\/ block:(?:"([^"]+)"|'([^']+)'|(\S+))/);return m?.[1]??m?.[2]??m?.[3];})()})).filter(x=>x.id);
  const state=node=>({line:node.loc.start.line,from:node.start,to:node.end,blockId:blockMarkers.filter(m=>m.line<=node.loc.start.line).at(-1)?.id??null,variables:{...env},outputs:{...outputs},logs:[...logs],serialEvents:serialEvents.map(e=>({...e})),serialRemaining:inbox.remainder(),serialBaud,mutexes:[...locks],queues:Object.fromEntries(Object.entries(queues).map(([k,v])=>[k,[...v.items]])),time});
  function fault(code,title,message,node,extra={}){const d=issue(code,title,message,node,extra);diagnostics.push(d);throw Object.assign(new Error(message),{diagnostic:true});}
  function tick(node){if(--budget<0)fault('RUNTIME_LIMIT','실행 예산을 초과했습니다','끝나지 않는 반복 또는 과도한 반복을 중단했습니다. 종료 조건과 대기 설계를 확인하세요.',node);}
  function record(node){trace.push({...state(node),...options.snapshot?.()});}
  function bounded(value,node){if(typeof value==='string'&&value.length>4096)fault('RUNTIME_VALUE_LIMIT','문자열 크기 제한','문자열은 4096자 이하여야 합니다.',node);if(typeof value==='number'&&!Number.isFinite(value))fault('RUNTIME_NUMBER','유효하지 않은 숫자','무한대 또는 NaN이 발생했습니다. 입력과 연산 범위를 확인하세요.',node);return value;}
  function runtimeInterface(node,index,expected,label,values){const value=values[index];if(value!==expected)fault('RUNTIME_INTERFACE',`${label} 불일치`,`${String(value)} 대신 ${String(expected)}가 필요합니다.`,node,{fix:node.arguments[index]?patch(node.arguments[index],JSON.stringify(expected),`${label} 수정`):null});}
  function ready(key,node){if(!hardware.ready[key])fault('RUNTIME_SENSOR','센서 입력을 읽을 수 없습니다',`${key}의 전원·GND·신호 배선과 오류 주입 상태를 확인하세요.`,node,{category:'hardware',port:key==='mic'?'mic.OUT':`${key}.SCL`});}
  function call(node){
    const name=nameOf(node.callee)??(node.callee.type==='Identifier'?node.callee.name:null),args=node.arguments.map(expr);
    if(Object.hasOwn(options.api??{},name)){
      try{return bounded(options.api[name](args,{time,delay(ms){if(!Number.isInteger(ms)||ms<0||ms>60000)throw Error('대기 시간은 0~60000 ms의 정수여야 합니다.');time+=ms;}}),node);}
      catch(error){if(error.diagnostic)throw error;fault('RUNTIME_API',name,error.message,node);}
    }
    if(name?.startsWith('Math.'))return bounded(Math[name.split('.')[1]](...args),node);
    if(name==='hw.distance'){runtimeInterface(node,0,'I2C1','버스',args);runtimeInterface(node,1,0x29,'주소',args);ready('tof',node);return hardware.input.distanceCm;}
    if(name==='hw.sound'||name==='hw.analog'){runtimeInterface(node,0,board.adcPin,'ADC 핀',args);ready('mic',node);return name==='hw.sound'?hardware.mic.soundIndex:project.failures?.adcSaturation?4095:hardware.adcSamples[0];}
    if(name==='hw.temperature'){runtimeInterface(node,0,'I2C1','버스',args);runtimeInterface(node,1,0x76,'주소',args);ready('env',node);return hardware.input.temperatureC;}
    if(name==='hw.person'){runtimeInterface(node,0,board.uartBus,'UART',args);return hardware.decision.visionFresh&&hardware.input.cameraPerson;}
    if(name==='io.print'){const text=bounded(args.map(v=>String(v)).join(' '),node);logs.push(text);if(logs.length>100)logs.shift();serialEvents.push({seq:++serialSeq,text,newline:true,baud:serialBaud});if(serialEvents.length>100)serialEvents.shift();return null;}
    if(name?.startsWith('Serial.')||name?.startsWith('serial.')){const method=name.split('.')[1];if(method==='begin'){if(!BAUD_RATES.includes(args[0]))fault('SERIAL_BAUD','지원하지 않는 시리얼 속도','9600, 19200, 38400, 57600, 115200, 230400 중 하나를 사용하세요.',node);serialBaud=args[0];return null;}if(method==='available')return inbox.available();if(method==='read')return inbox.read();if(method==='readLine')return inbox.readLine();const text=bounded(args.map(v=>String(v)).join(' '),node),newline=method==='println';serialEvents.push({seq:++serialSeq,text,newline,baud:serialBaud});if(serialEvents.length>100)serialEvents.shift();logs.push(text);if(logs.length>100)logs.shift();return null;}
    if(name==='io.led'){if(!['off','green','yellow','red'].includes(args[0]))fault('RUNTIME_LED','LED 값이 올바르지 않습니다','off, green, yellow, red 중 하나를 사용하세요.',node);outputs.led=args[0];return null;}
    if(name==='io.buzzer'){if(!['off','pulse','continuous'].includes(args[0]))fault('RUNTIME_BUZZER','부저 값이 올바르지 않습니다','off, pulse, continuous 중 하나를 사용하세요.',node);outputs.buzzer=args[0];return null;}
    if(name==='rtos.task'){tasks.push(args);return null;}
    if(name==='rtos.delay'){if(!Number.isFinite(args[0])||args[0]<0||args[0]>60000)fault('RTOS_DELAY','대기 시간 범위 오류','0~60000 ms의 숫자를 사용하세요.',node,{category:'rtos'});time+=args[0];return null;}
    if(name==='rtos.queue'){
      if(typeof args[0]!=='string'||!Number.isInteger(args[1])||args[1]<1||args[1]>128)fault('RTOS_QUEUE_RANGE','큐 설정 범위 오류','큐 이름과 1~128 사이의 정수 용량이 필요합니다.',node,{category:'rtos'});
      if(queues[args[0]])fault('RTOS_QUEUE_DUPLICATE','큐가 중복 선언됐습니다',args[0],node,{category:'rtos'});
      queues[args[0]]={items:[],capacity:args[1],node};return null;
    }
    if(name==='rtos.send'||name==='rtos.receive'){
      const q=queues[args[0]];if(!q)fault('RTOS_QUEUE_MISSING','큐를 먼저 생성하세요',`rtos.queue(${JSON.stringify(args[0])}, 8) 선언이 필요합니다.`,node,{category:'rtos'});
      if(name==='rtos.send'){
        if(q.items.length>=q.capacity)fault('RTOS_QUEUE_FULL','메시지 큐가 가득 찼습니다',`${args[0]}: 용량 ${q.capacity}. 소비 주기 또는 용량을 다시 설계하세요.`,node,{category:'rtos',fix:patch(q.node.arguments[1],String(Math.min(128,Math.max(4,q.capacity*2))),'큐 용량 증가 제안 적용')});
        q.items.push(args[1]);return true;
      }
      if(!q.items.length){diagnostics.push(issue('RTOS_QUEUE_EMPTY','빈 큐에서 수신했습니다','이 모의 API는 null을 반환합니다. 수신 조건 또는 타임아웃 처리를 추가하세요.',node,{severity:'warning',category:'rtos'}));return null;}
      return q.items.shift();
    }
    if(name==='rtos.lock'){if(locks.has(args[0]))fault('RTOS_DEADLOCK','같은 뮤텍스를 다시 획득했습니다','비재귀 뮤텍스를 해제하기 전에 다시 획득하면 진행할 수 없습니다.',node,{category:'rtos',fix:patch(node,'null','중복 획득 제거 제안')});locks.add(args[0]);return true;}
    if(name==='rtos.unlock'){if(!locks.has(args[0]))fault('RTOS_UNLOCK','획득하지 않은 뮤텍스를 해제했습니다','lock/unlock의 이름과 실행 경로를 확인하세요.',node,{category:'rtos'});locks.delete(args[0]);return true;}
    fault('CODE_API','실행할 수 없는 API',String(name),node);
  }
  function expr(node){
    if(!node)return null;tick(node);
    switch(node.type){
      case 'Literal':return node.value;
      case 'Identifier':if(Object.hasOwn(env,node.name))return env[node.name];if(Object.hasOwn(options.identifiers??{},node.name))return options.identifiers[node.name];fault('RUNTIME_NAME','선언되지 않은 이름',`${node.name} 핀 또는 변수 이름을 확인하세요.`,node);break;
      case 'CallExpression':return call(node);
      case 'LogicalExpression':{const l=expr(node.left);return node.operator==='&&'?(l&&expr(node.right)):node.operator==='||'?(l||expr(node.right)):(l??expr(node.right));}
      case 'UnaryExpression':{const v=expr(node.argument);if(node.operator==='!')return !v;if(node.operator==='-')return -v;if(node.operator==='+')return +v;fault('CODE_OPERATOR','지원하지 않는 연산자',node.operator,node);break;}
      case 'BinaryExpression':{const l=expr(node.left),r=expr(node.right);switch(node.operator){case '+':return bounded(l+r,node);case '-':return l-r;case '*':return l*r;case '/':if(r===0)fault('RUNTIME_ZERO','0으로 나눌 수 없습니다','나누는 값의 범위와 센서 유효 상태를 확인하세요.',node);return l/r;case '%':return l%r;case '<':return l<r;case '<=':return l<=r;case '>':return l>r;case '>=':return l>=r;case '==':return l==r;case '===':return l===r;case '!=':return l!=r;case '!==':return l!==r;default:fault('CODE_OPERATOR','지원하지 않는 연산자',node.operator,node);}break;}
      case 'AssignmentExpression':{if(node.left.type!=='Identifier')fault('CODE_ASSIGN','변수에만 대입할 수 있습니다','객체·API 속성은 수정할 수 없습니다.',node);if(!Object.hasOwn(env,node.left.name))fault('RUNTIME_NAME','선언되지 않은 변수',node.left.name,node);if(constants.has(node.left.name))fault('RUNTIME_CONST','const 변수는 다시 대입할 수 없습니다',node.left.name,node);const value=expr(node.right),old=env[node.left.name];if(node.operator==='/='&&value===0)fault('RUNTIME_ZERO','0으로 나눌 수 없습니다','나누는 값의 범위를 확인하세요.',node);env[node.left.name]=node.operator==='='?value:node.operator==='+='?old+value:node.operator==='-='?old-value:node.operator==='*='?old*value:node.operator==='/='?old/value:fault('CODE_ASSIGN','지원하지 않는 대입',node.operator,node);return bounded(env[node.left.name],node);}
      case 'UpdateExpression':{if(node.argument.type!=='Identifier'||!Object.hasOwn(env,node.argument.name))fault('RUNTIME_NAME','유효한 변수에만 증감할 수 있습니다','변수 선언을 확인하세요.',node);if(constants.has(node.argument.name))fault('RUNTIME_CONST','const 변수는 변경할 수 없습니다',node.argument.name,node);const old=env[node.argument.name];env[node.argument.name]+=node.operator==='++'?1:-1;return node.prefix?env[node.argument.name]:old;}
      default:fault('CODE_EXPRESSION','지원하지 않는 표현식',node.type,node);
    }
  }
  function statement(node){
    tick(node);
    switch(node.type){
      case 'VariableDeclaration':for(const d of node.declarations){if(d.id.type!=='Identifier')fault('CODE_PATTERN','변수 이름 오류','단순 변수 이름을 사용하세요.',d);env[d.id.name]=d.init?bounded(expr(d.init),d):null;if(node.kind==='const')constants.add(d.id.name);}record(node);return;
      case 'ExpressionStatement':expr(node.expression);record(node);return;
      case 'IfStatement':{const yes=expr(node.test);record(node);if(yes)return statement(node.consequent);if(node.alternate)return statement(node.alternate);return;}
      case 'BlockStatement':for(const s of node.body){const c=statement(s);if(c)return c;}return;
      case 'WhileStatement':while(expr(node.test)){record(node);const c=statement(node.body);if(c==='break')break;}return;
      case 'ForStatement':if(node.init){if(node.init.type==='VariableDeclaration')statement(node.init);else expr(node.init);}while(!node.test||expr(node.test)){tick(node);record(node);const c=statement(node.body);if(c==='break')break;if(node.update)expr(node.update);}return;
      case 'BreakStatement':return 'break';case 'ContinueStatement':return 'continue';case 'EmptyStatement':return;
      default:fault('CODE_STATEMENT','지원하지 않는 구문',node.type,node);
    }
  }
  const definitions=options.sketch ? analysis.ast?.body.filter(node=>node.type==='FunctionDeclaration')??[] : [];
  const loop=definitions.find(node=>node.id.name==='loop');
  if(analysis.ast&&!diagnostics.some(d=>d.severity==='error'&&d.category!=='hardware')){
    try{
      if(!options.loopOnly){
        for(const node of analysis.ast.body)if(node.type!=='FunctionDeclaration')statement(node);
        const setup=definitions.find(node=>node.id.name==='setup');
        if(setup)statement(setup.body);
      }
      if(loop)statement(loop.body);
      for(const mutex of locks)diagnostics.push(issue('RTOS_LOCK_HELD','뮤텍스가 해제되지 않았습니다',`${mutex}를 사용한 뒤 unlock을 호출하세요.`,analysis.ast.body.at(-1),{category:'rtos',severity:'warning',fix:{kind:'code',from:code.length,to:code.length,text:`\nrtos.unlock(${JSON.stringify(mutex)});\n`,label:'해제 코드 추가 제안'}}));
    }catch(e){if(!e.diagnostic)diagnostics.push(issue('RUNTIME_INTERNAL','실행을 중단했습니다',e.message,null));}
  }
  return {...analysis,diagnostics,trace,variables:{...env},constants:[...constants],hasLoop:Boolean(loop),outputs,logs,queues:Object.fromEntries(Object.entries(queues).map(([k,v])=>[k,v.items])),time,hardware,serialEvents,serialBaud,serialRemaining:inbox.remainder(),completed:!!analysis.ast&&!diagnostics.some(d=>d.severity==='error')};
}
