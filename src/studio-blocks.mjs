import {getBoard} from '../hardware-registry.mjs';
let activeBoard=getBoard();
export function setBlockBoard(board){activeBoard=board;}
import * as Blockly from 'blockly/core';
import 'blockly/blocks';
import * as Ko from 'blockly/msg/ko';
import {javascriptGenerator,Order} from 'blockly/javascript';
Blockly.setLocale(Ko);
Blockly.defineBlocksWithJsonArray([
 {type:'serial_begin',message0:'시리얼 시작 baud %1',args0:[{type:'field_dropdown',name:'BAUD',options:[['115200','115200'],['9600','9600'],['57600','57600']]}],previousStatement:null,nextStatement:null,colour:180},
 {type:'serial_readline',message0:'시리얼 한 줄 수신',output:'String',colour:180},
 {type:'serial_available',message0:'시리얼 RX 바이트 수',output:'Number',colour:180},
 {type:'sensor_read',message0:'%1 센서 읽기',args0:[{type:'field_dropdown',name:'SENSOR',options:[['거리 cm','distance'],['소리 지수','sound'],['온도 °C','temperature'],['ADC 원시값','analog']]}],output:'Number',colour:190},
 {type:'output_led',message0:'LED %1',args0:[{type:'field_dropdown',name:'COLOR',options:[['빨강','red'],['노랑','yellow'],['초록','green'],['끄기','off']]}],previousStatement:null,nextStatement:null,colour:290},
 {type:'output_buzzer',message0:'부저 %1',args0:[{type:'field_dropdown',name:'MODE',options:[['연속','continuous'],['간헐','pulse'],['끄기','off']]}],previousStatement:null,nextStatement:null,colour:290},
 {type:'serial_print',message0:'모니터 출력 %1',args0:[{type:'input_value',name:'VALUE'}],previousStatement:null,nextStatement:null,colour:290},
 {type:'rtos_task',message0:'태스크 %1 주기 ms %2 우선순위 %3 실행비용 ms %4',args0:[{type:'field_input',name:'NAME',text:'sensor'},{type:'field_number',name:'PERIOD',value:50,min:1},{type:'field_number',name:'PRIORITY',value:4,min:1,max:9},{type:'field_number',name:'COST',value:6,min:1}],previousStatement:null,nextStatement:null,colour:30},
 {type:'rtos_delay',message0:'대기 %1 ms',args0:[{type:'field_number',name:'MS',value:50,min:0}],previousStatement:null,nextStatement:null,colour:30},
 {type:'rtos_queue',message0:'큐 %1 용량 %2',args0:[{type:'field_input',name:'NAME',text:'samples'},{type:'field_number',name:'SIZE',value:8,min:1,max:128}],previousStatement:null,nextStatement:null,colour:30},
 {type:'rtos_send',message0:'큐 %1 전송 %2',args0:[{type:'field_input',name:'NAME',text:'samples'},{type:'input_value',name:'VALUE'}],previousStatement:null,nextStatement:null,colour:30},
 {type:'rtos_receive',message0:'큐 %1 수신',args0:[{type:'field_input',name:'NAME',text:'samples'}],output:null,colour:30},
 {type:'rtos_mutex',message0:'뮤텍스 %1 %2',args0:[{type:'field_dropdown',name:'ACTION',options:[['잠금','lock'],['해제','unlock']]},{type:'field_input',name:'NAME',text:'I2C1'}],previousStatement:null,nextStatement:null,colour:30}
]);
const g=javascriptGenerator;
g.forBlock.serial_begin=b=>`Serial.begin(${b.getFieldValue('BAUD')});\n`;
g.forBlock.serial_readline=()=>['Serial.readLine()',Order.FUNCTION_CALL];
g.forBlock.serial_available=()=>['Serial.available()',Order.FUNCTION_CALL];
g.forBlock.sensor_read=b=>{const s=b.getFieldValue('SENSOR');return [`hw.${s}(${s==='sound'||s==='analog'?JSON.stringify(activeBoard.adcPin):s==='distance'?'"I2C1", 0x29':'"I2C1", 0x76'})`,Order.FUNCTION_CALL];};
g.forBlock.output_led=b=>`io.led(${JSON.stringify(b.getFieldValue('COLOR'))});\n`;
g.forBlock.output_buzzer=b=>`io.buzzer(${JSON.stringify(b.getFieldValue('MODE'))});\n`;
g.forBlock.serial_print=(b,g)=>`io.print(${g.valueToCode(b,'VALUE',Order.NONE)||'0'});\n`;
g.forBlock.rtos_task=b=>`rtos.task(${JSON.stringify(b.getFieldValue('NAME'))}, ${b.getFieldValue('PERIOD')}, ${b.getFieldValue('PRIORITY')}, ${b.getFieldValue('COST')});\n`;
g.forBlock.rtos_delay=b=>`rtos.delay(${b.getFieldValue('MS')});\n`;
g.forBlock.rtos_queue=b=>`rtos.queue(${JSON.stringify(b.getFieldValue('NAME'))}, ${b.getFieldValue('SIZE')});\n`;
g.forBlock.rtos_send=(b,g)=>`rtos.send(${JSON.stringify(b.getFieldValue('NAME'))}, ${g.valueToCode(b,'VALUE',Order.NONE)||'0'});\n`;
g.forBlock.rtos_receive=b=>[`rtos.receive(${JSON.stringify(b.getFieldValue('NAME'))})`,Order.FUNCTION_CALL];
g.forBlock.rtos_mutex=b=>`rtos.${b.getFieldValue('ACTION')}(${JSON.stringify(b.getFieldValue('NAME'))});\n`;
g.STATEMENT_PREFIX='// block:%1\n';
export function createBlocks(parent){
 const category=(name,colour,types)=>({kind:'category',name,colour,contents:types.map(type=>({kind:'block',type}))});
 const workspace=Blockly.inject(parent,{media:'./vendor/blockly/',sounds:false,trashcan:true,scrollbars:true,zoom:{controls:true,wheel:true},toolbox:{kind:'categoryToolbox',contents:[category('센서',190,['sensor_read']),category('출력',290,['output_led','output_buzzer','serial_print']),category('시리얼',180,['serial_begin','serial_available','serial_readline','serial_print']),category('RTOS',30,['rtos_task','rtos_delay','rtos_queue','rtos_send','rtos_receive','rtos_mutex']),category('조건',210,['controls_if','logic_compare','logic_operation','logic_boolean']),category('계산',230,['math_number','math_arithmetic']),category('반복',120,['controls_whileUntil','controls_repeat_ext']),{kind:'category',name:'변수',colour:330,custom:'VARIABLE'}]}});
 const xml='<xml xmlns="https://developers.google.com/blockly/xml"><block type="rtos_task" x="35" y="30"><next><block type="controls_if"><value name="IF0"><block type="logic_compare"><field name="OP">LTE</field><value name="A"><block type="sensor_read"/></value><value name="B"><block type="math_number"><field name="NUM">100</field></block></value></block></value><statement name="DO0"><block type="output_led"><next><block type="output_buzzer"/></next></block></statement><next><block type="serial_print"><value name="VALUE"><block type="sensor_read"/></value><next><block type="rtos_delay"/></next></block></next></block></next></block></xml>';
 Blockly.Xml.domToWorkspace(Blockly.utils.xml.textToDom(xml),workspace);
 let themeRevision=0;
 const appearance=()=>{const dark=document.documentElement.dataset.theme==='dark',scale=Number(document.documentElement.dataset.fontSize||100)/100;workspace.setTheme(Blockly.Theme.defineTheme('embedlab'+themeRevision++,{base:Blockly.Themes.Classic,fontStyle:{family:'Noto Sans KR, Malgun Gothic, sans-serif',size:Math.round(12*scale)},componentStyles:{workspaceBackgroundColour:dark?'#152231':'#ffffff',toolboxBackgroundColour:dark?'#203047':'#f1f5f9',toolboxForegroundColour:dark?'#dbe5f2':'#334155',flyoutBackgroundColour:dark?'#26394f':'#e8edf4',flyoutForegroundColour:dark?'#dbe5f2':'#334155'}}));Blockly.svgResize(workspace);};
 window.addEventListener('embedlab-appearance-change',appearance);appearance();
 return {workspace,generate:()=>g.workspaceToCode(workspace),resize:()=>Blockly.svgResize(workspace),highlight:id=>workspace.highlightBlock(id||null),save:()=>Blockly.serialization.workspaces.save(workspace),load:data=>Blockly.serialization.workspaces.load(data,workspace)};
}
