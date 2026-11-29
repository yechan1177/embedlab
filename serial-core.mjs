const encoder=new TextEncoder();
export const BAUD_RATES=[9600,19200,38400,57600,115200,230400];
export const CONSOLE_ROUTES=Object.freeze({
 'nucleo-h743zi2':{bus:'USART3',tx:'PD8',rx:'PD9',bridge:'ST-LINK USB VCP'},
 'nucleo-f446re':{bus:'USART2',tx:'PA2',rx:'PA3',bridge:'ST-LINK USB VCP'}
});
export class SerialInbox{
 constructor(input=''){this.bytes=Array.from(typeof input==='string'?encoder.encode(input):input).slice(0,4096);}
 available(){return this.bytes.length;}
 read(){return this.bytes.length?this.bytes.shift():-1;}
 readLine(){const index=this.bytes.indexOf(10);if(index<0)return null;const bytes=this.bytes.splice(0,index+1);bytes.pop();if(bytes.at(-1)===13)bytes.pop();return new TextDecoder().decode(new Uint8Array(bytes));}
 remainder(){return new TextDecoder().decode(new Uint8Array(this.bytes));}
}
export class SerialLog{
 constructor(limit=1200){this.limit=limit;this.rows=[];this.seq=0;this.dropped=0;}
 append({text='',source='SIM',direction='SYS',boardId='',port='',time=Date.now(),partial=false}={}){text=String(text);const prior=this.rows.at(-1);if(partial&&prior?.partial&&prior.source===source&&prior.direction===direction&&prior.boardId===boardId&&prior.port===port&&prior.text.length+text.length<=4096){prior.text+=text;return prior;}const row={id:++this.seq,time,source,direction,boardId,port,text:text.slice(0,4096),partial};this.rows.push(row);if(this.rows.length>this.limit){this.rows.shift();this.dropped++;}return row;}
 clear(){this.rows=[];this.dropped=0;}
 format(filter=''){return this.rows.filter(r=>r.text.toLowerCase().includes(filter.toLowerCase())).map(r=>`[${new Date(r.time).toISOString()}] [${r.source}] [${r.direction}] [${r.boardId}/${r.port}] ${r.text}`).join('\n');}
}
export function parseHardwareCommand(line){
 const input=line.trim();if(/^STATUS$/i.test(input))return {kind:'status'};if(/^HELP$/i.test(input))return {kind:'help'};
 const match=input.match(/^(distance|sound|temperature|person)\s*=\s*(-?\d+(?:\.\d+)?)$/i);if(!match)return {kind:'error',message:'명령 오류: STATUS / distance=72 / sound=0.9 / temperature=41 / person=1 / HELP'};
 const key=match[1].toLowerCase(),value=Number(match[2]),ranges={distance:[20,500],sound:[0,1],temperature:[-10,60],person:[0,1]};const [min,max]=ranges[key];if(value<min||value>max||(key==='person'&&![0,1].includes(value)))return {kind:'error',message:`${key} 범위: ${min}~${max}`};return {kind:'input',field:{distance:'distanceCm',sound:'soundLevel',temperature:'temperatureC',person:'person'}[key],value:key==='person'?!!value:value};
}
// Real hardware transport. Tests inject streams; production uses navigator.serial.
export class WebSerialTransport{
 constructor({serialAPI=globalThis.navigator?.serial,onData=()=>{},onState=()=>{},onError=()=>{}}={}){this.api=serialAPI;this.onData=onData;this.onState=onState;this.onError=onError;this.port=null;this.reader=null;this.state='disconnected';this.closing=false;this.writeTask=Promise.resolve();this.disconnectHandler=e=>{if(this.port&&(e.target===this.port||e.port===this.port))void this.disconnect();};this.api?.addEventListener?.('disconnect',this.disconnectHandler);}
 setState(state){this.state=state;this.onState(state);}
 async connect(baudRate=115200){if(!this.api)throw Error('이 브라우저는 Web Serial을 지원하지 않습니다. 데스크톱 Chrome/Edge에서 열어주세요.');if(this.state==='connecting'||this.port)throw Error('이미 연결 중이거나 연결되어 있습니다.');if(!BAUD_RATES.includes(baudRate))throw Error('지원하는 baud를 선택하세요.');this.closing=false;let openedHere=false;this.setState('connecting');try{this.port=await this.api.requestPort();await this.port.open({baudRate,dataBits:8,stopBits:1,parity:'none',flowControl:'none'});openedHere=true;if(!this.port.readable)throw Error('수신 스트림이 없습니다.');this.reader=this.port.readable.getReader();this.setState('connected');this.readTask=this.readLoop();}catch(error){if(this.port&&openedHere){try{await this.port.close();}catch{}}this.port=null;this.setState('disconnected');throw error;}}
 async readLoop(){const decoder=new TextDecoder();try{while(!this.closing){const {value,done}=await this.reader.read();if(done)break;if(value){const text=decoder.decode(value,{stream:true});if(text)this.onData(text);}}const tail=decoder.decode();if(tail)this.onData(tail);}catch(error){if(!this.closing)this.onError(error);}finally{this.reader?.releaseLock();this.reader=null;if(!this.closing){const port=this.port;this.port=null;try{await this.writeTask.catch(()=>{});await port?.close();}catch(error){this.onError(error);}this.setState('disconnected');}}}
 send(text){if(this.state!=='connected'||!this.port?.writable)return Promise.reject(Error('USB 포트를 먼저 연결하세요.'));const port=this.port;const task=this.writeTask.catch(()=>{}).then(async()=>{if(this.state!=='connected')throw Error('연결이 해제되었습니다.');const writer=port.writable.getWriter();try{await writer.write(encoder.encode(text));}finally{writer.releaseLock();}});this.writeTask=task;return task;}
 async disconnect(){if(this.state==='connecting')throw Error('포트 선택 창을 먼저 완료하거나 취소하세요.');if(this.closing)return this.closeTask;if(!this.port)return;this.closing=true;this.setState('disconnecting');this.closeTask=(async()=>{try{await this.reader?.cancel();await this.readTask;await this.writeTask.catch(()=>{});await this.port?.close();}catch(error){this.onError(error);}finally{this.port=null;this.closing=false;this.setState('disconnected');}})();return this.closeTask;}
 dispose(){this.api?.removeEventListener?.('disconnect',this.disconnectHandler);return this.disconnect();}
}
