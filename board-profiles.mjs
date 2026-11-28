import {HEADERS,PINS,PINMAP_SOURCE} from './board-pinmap.mjs';

export const SIGNAL_ROLES={ '3V3':'power',GND:'ground',PB8:'scl',PB9:'sda',PA3:'adc',PD6:'uartRx' };
const roles=Object.values(SIGNAL_ROLES);
const f446Source='https://www.st.com/resource/en/user_manual/dm00105823-stm32-nucleo64-boards-mb1136-stmicroelectronics.pdf';
const f446Headers={
  CN5:'D8/PA9 D9/PC7 D10/PB6 D11/PA7 D12/PA6 D13/PA5 GND AREF D14/PB9 D15/PB8',
  CN6:'NC IOREF NRST 3V3 5V GND GND VIN',
  CN8:'A0/PA0 A1/PA1 A2/PA4 A3/PB0 A4/PC1 A5/PC0',
  CN9:'D0/PA3 D1/PA2 D2/PA10 D3/PB3 D4/PB5 D5/PB4 D6/PB10 D7/PA8',
};
const f446=[
  ...Object.entries(f446Headers).flatMap(([header,pins])=>pins.split(' ').map((pin,index)=>{
    const [name,net=name]=pin.split('/');
    return {header,number:index+1,name,net};
  })),
];
const limitedText=(v,length)=>typeof v==='string' && v.trim()!=='' && v.length<=length;
const pinPattern=/^[\p{L}\p{N}_+./ -]+$/u;
export function parseBoardProfile(value) {
  if (value?.version!==1 || !limitedText(value.name,64) || !limitedText(value.source,300) ||
      !Array.isArray(value.pins) || value.pins.length<6 || value.pins.length>500) throw Error('보드 이름, 자료 주소, 핀 목록을 확인하세요.');
  let source;
  try{const url=new URL(value.source);if(url.protocol==='https:'&&!url.username&&!url.password)source=url.href;}catch{}
  if(!source)throw Error('제조사 자료의 HTTPS 주소가 필요합니다.');
  const pins=Object.create(null),headers=Object.create(null);
  for(const entry of value.pins){
    if(!entry||!limitedText(entry.header,20)||!/^[A-Za-z0-9_-]+$/.test(entry.header)||
      !Number.isInteger(entry.number)||entry.number<1||entry.number>300||
      !limitedText(entry.name,32)||!limitedText(entry.net,32)||!pinPattern.test(entry.name)||!pinPattern.test(entry.net))
      throw Error('핀은 헤더 이름, 번호, 표시 이름, 신호 이름이 필요합니다.');
    const id=entry.header+'.'+entry.number;
    if (Object.hasOwn(pins,id)) throw Error(id+' 핀이 중복됩니다.');
    const pin=Object.freeze({id,number:entry.number,name:entry.name,net:entry.net,
      note:typeof entry.note==='string'?entry.note.slice(0,180):''});
    pins[id]=pin;
    (headers[entry.header]??=[]).push(pin);
  }
  if(!value.bindings||!roles.every(role=>Object.hasOwn(value.bindings,role)&&Object.hasOwn(pins,value.bindings[role])))
    throw Error('전원, 접지, I²C 2개, ADC, UART 수신 핀을 지정하세요.');
  const bindings=Object.fromEntries(roles.map(role=>[role,value.bindings[role]]));
  if(new Set(Object.values(bindings).map(id=>pins[id].net)).size!==roles.length)throw Error('신호 역할은 서로 다른 신호에 연결해야 합니다.');
  return {name:value.name,source,headers,pins,bindings};
}
export const H743_PROFILE={
  name:'NUCLEO-H743ZI2',source:PINMAP_SOURCE,headers:HEADERS,pins:PINS,
  bindings:{power:'CN8.7',ground:'CN8.11',scl:'CN7.2',sda:'CN7.4',adc:'CN9.1',uartRx:'CN9.4'},
};
export const F446_PROFILE=parseBoardProfile({
  version:1,name:'NUCLEO-F446RE',source:f446Source,pins:f446,
  bindings:{power:'CN6.4',ground:'CN6.6',scl:'CN5.10',sda:'CN5.9',adc:'CN8.1',uartRx:'CN9.3'},
});
export function equivalentPin(profile,role){
  const primary=profile.bindings[role];
  return Object.values(profile.pins).find(pin=>pin.id!==primary&&pin.net===profile.pins[primary].net);
}

