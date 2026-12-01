import {GROUND,SUPPLY,resistance,simulateCircuit,voltage} from './circuit-engine.mjs?v=32';

function scope(circuit, seconds, probes) {
  const {frames}=simulateCircuit(circuit,{seconds,points:161});
  const channels=probes.map(({pin,label})=>{
    const data=frames.map(frame=>voltage(frame,pin,GROUND,circuit.profile));
    const values=data.filter(Number.isFinite);
    const min=values.length?Math.min(...values):null;
    const max=values.length?Math.max(...values):null;
    const edges=data.reduce((total,value,i)=>total+Number(i>0&&value!=null&&data[i-1]!=null&&
      (value>=1.65)!==(data[i-1]>=1.65)),0);
    return {label,data,min,max,edges};
  });
  return {seconds,channels};
}

export function measureDiagnostics(project, hardware, observed, describe) {
  const last=observed?.trace?.at(-1);
  const circuit={...project,gpio:last?.gpio??project.gpio,duty:last?.duty??project.duty,
    analogSignals:hardware.analogSignals,timedSignals:hardware.timedSignals};
  const {frames,fault}=simulateCircuit(circuit);
  const tx=hardware.connections.find(link=>link.present&&link.port==='camera.TX');
  const mic=hardware.connections.find(link=>link.present&&link.port==='mic.OUT');
  const unpowered={...circuit,power:false};
  const continuity=pin=>pin&&tx?resistance(unpowered,tx.id,pin):null;
  const uart=tx?.expected?scope(circuit,.001,[{pin:tx.id,label:'Pi TX'},
    {pin:tx.expected,label:'STM32 RX · '+describe(tx.expected)}]):null;
  const adc=mic?.expected?scope(circuit,.005,[{pin:mic.expected,label:'마이크 ADC · '+describe(mic.expected)}]):null;
  const voltageAt=pin=>project.power&&!fault?voltage(frames[0],pin,GROUND,project.profile):null;
  const micSupply=hardware.connections.find(link=>link.present&&link.port==='mic.VCC');
  return {power:voltageAt(SUPPLY),micPower:micSupply?voltageAt(micSupply.id):null,tx,
    rxLabel:tx?.expected?describe(tx.expected):null,otherLabel:tx?.actual&&!tx.matches?describe(tx.actual):null,
    continuity:continuity(tx?.expected),otherContinuity:tx?.actual&&!tx.matches?continuity(tx.actual):null,
    uart,adc,logs:(observed?.logs??[]).slice(-8)};
}

export const volts=value=>value==null?'측정값 없음':value.toFixed(3)+' V';
export const continuityLabel=value=>value==null?'측정값 없음':value<50?'연결됨 · '+value.toFixed(1)+' Ω':'연결 없음';

export function measurementFacts(result) {
  const facts=['보드 전원 '+volts(result.power)];
  if(result.adc)facts.push('마이크 전원 '+volts(result.micPower));
  if(result.rxLabel)facts.push('무전원 도통 Pi TX → '+result.rxLabel+' · '+continuityLabel(result.continuity));
  if(result.otherLabel)facts.push('무전원 도통 Pi TX → '+result.otherLabel+' · '+continuityLabel(result.otherContinuity));
  for(const channel of [result.uart,result.adc].filter(Boolean).flatMap(trace=>trace.channels)) {
    facts.push(channel.label+' · '+(channel.max==null?'전위가 정해지지 않아 파형 없음':
      channel.min.toFixed(2)+'–'+channel.max.toFixed(2)+' V · 1.65 V 교차 '+channel.edges+'회'));
  }
  return facts;
}

export function waveformBrief(result) {
  if(!result.uart)return '';
  const [tx,rx]=result.uart.channels;
  if(tx.edges>0&&rx.max==null)return 'Pi TX에서 신호가 보이고 STM32 수신 핀에는 파형이 없습니다.';
  if(tx.edges>0&&!rx.edges)return 'Pi TX의 전압 변화가 STM32 수신 핀에서 확인되지 않습니다.';
  if(tx.edges>0&&tx.edges===rx.edges&&tx.data.every((value,index)=>value!=null&&rx.data[index]!=null&&Math.abs(value-rx.data[index])<.1))
    return 'Pi TX와 STM32 수신 핀에서 같은 파형을 확인했습니다.';
  if(!tx.edges)return 'Pi TX에서 전압 변화가 확인되지 않았습니다. 카메라 연결과 Pi 접지를 확인하세요.';
  return '송신과 수신의 파형이 다릅니다. 신호 경로를 확인하세요.';
}

export function drawDiagnosticWaveforms(canvas, result) {
  const charts=[['UART 송신·수신  /  1 ms',result.uart],['마이크 ADC  /  5 ms',result.adc]].filter(([,trace])=>trace);
  const colors=['#50e1ca','#ffc677'];
  canvas.width=840;canvas.height=charts.length?charts.length*236:92;
  const ctx=canvas.getContext('2d');
  ctx.fillStyle='#122638';ctx.fillRect(0,0,canvas.width,canvas.height);
  if(!charts.length) {
    ctx.fillStyle='#e3eef5';ctx.font='20px system-ui';ctx.fillText('계측할 UART·ADC 단자가 없습니다.',24,51);
    return;
  }
  charts.forEach(([title,{seconds,channels}],row)=>{
    const y0=236*row;
    ctx.fillStyle='#e3eef5';ctx.font='bold 20px system-ui';ctx.fillText(title,24,y0+30);
    const left=52,right=814,top=y0+47,bottom=y0+168;
    const y=value=>bottom-value/3.6*(bottom-top);
    ctx.font='14px system-ui';
    for(const volts of [0,1,2,3]) {
      ctx.strokeStyle='#335169';ctx.beginPath();ctx.moveTo(left,y(volts));ctx.lineTo(right,y(volts));ctx.stroke();
      ctx.fillStyle='#bad1e1';ctx.fillText(volts+' V',14,y(volts)+5);
    }
    for(let i=0;i<=5;i++) {
      const x=left+i*(right-left)/5;
      ctx.strokeStyle='#335169';ctx.beginPath();ctx.moveTo(x,top);ctx.lineTo(x,bottom);ctx.stroke();
      ctx.fillStyle='#bad1e1';ctx.fillText(Number((i*seconds*200).toFixed(1))+' ms',x-(i===5?38:0),y0+188);
    }
    channels.forEach(({label,data,max},i)=>{
      const color=colors[i];
      ctx.strokeStyle=color;ctx.lineWidth=i===0?3:2;
      ctx.setLineDash(i===0?[]:[7,5]);ctx.beginPath();
      data.forEach((value,j)=>{
        if(value==null)return;
        const x=left+j*(right-left)/(data.length-1);
        if(j&&data[j-1]!=null)ctx.lineTo(x,y(value));else ctx.moveTo(x,y(value));
      });
      ctx.stroke();ctx.setLineDash([]);ctx.lineWidth=1;
      ctx.fillStyle=color;ctx.font='17px system-ui';ctx.fillText(label+(max==null?' · 파형 없음':''),24+i*238,y0+217);
    });
  });
}
