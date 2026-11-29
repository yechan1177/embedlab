import {H743_PROFILE,F446_PROFILE,parseBoardProfile} from './board-profiles.mjs';
import {mountNucleo} from './nucleo-layout.mjs';
import {selectedBoardId,persistBoard} from './hardware-registry.mjs';

export function defaultBoardChoice() {
  return selectedBoardId()==='nucleo-f446re'?'f446':'h743';
}
export function rememberBoardChoice(id) {
  if(id==='h743'||id==='f446') persistBoard(id==='h743'?'nucleo-h743zi2':'nucleo-f446re');
}

export const DEFAULT_PROFILES={h743:H743_PROFILE,f446:F446_PROFILE};
const storageKey='embedlab-extra-boards-v2';

export function listBoards() {
  const profiles={...DEFAULT_PROFILES};
  try {
    const entries=JSON.parse(localStorage.getItem(storageKey) ?? '{}');
    for (const [id,json] of Object.entries(entries).slice(0,12)) {
      if(!/^extra-[\da-f-]+$/.test(id)) continue;
      try {profiles[id]=parseBoardProfile(json);} catch {}
    }
  } catch {}
  return profiles;
}

export async function addBoard(file) {
  if (file.size>160000) throw Error('핀 배치 파일은 160 KB 이하여야 합니다.');
  const definition=JSON.parse(await file.text());
  const profile=parseBoardProfile(definition);
  let entries={};
  try {entries=JSON.parse(localStorage.getItem(storageKey) ?? '{}') ?? {};} catch {}
  const id=Object.entries(entries).find(([,item])=>item?.name===definition.name && item?.source===definition.source)?.[0]
    ?? 'extra-'+crypto.randomUUID();
  if(!Object.hasOwn(entries,id) && Object.keys(entries).length>=12) throw Error('가져온 보드는 12개까지 저장할 수 있습니다.');
  entries[id]=definition;
  let saved=true;
  try {localStorage.setItem(storageKey,JSON.stringify(entries));} catch {saved=false;}
  return {id,profile,saved};
}

export function fillBoardChoices(select,profiles,selected) {
  select.replaceChildren(...Object.entries(profiles).map(([id,profile])=>new Option(profile.name,id)));
  select.value=selected;
}
export function describeProfilePad(pin) {
  return pin.name===pin.net ? `${pin.id} ${pin.name}` : `${pin.id} ${pin.name} / ${pin.net}`;
}

const f446Layout={
  CN7:{x:5.5,y:33,columns:2,pitchX:3.8,pitchY:3.3,morpho:true},
  CN10:{x:90.5,y:33,columns:2,pitchX:3.8,pitchY:3.3,morpho:true},
  CN6:{x:17.2,y:43,columns:1,pitchX:0,pitchY:3.3},
  CN8:{x:17.2,y:73,columns:1,pitchX:0,pitchY:3.3},
  CN5:{x:82.8,y:34.6,columns:1,pitchX:0,pitchY:3.3,reverse:true},
  CN9:{x:82.8,y:70,columns:1,pitchX:0,pitchY:3.3,reverse:true},
};
const artByProfile=new Map([
  [H743_PROFILE,'./nucleo-h743zi2-pcb.svg'],[F446_PROFILE,'./nucleo-f446re-pcb.svg'],
]);

// Imported pin assignments have no mechanical dimensions. The generated view
// groups pads by connector at a consistent pitch and exposes them all for wiring.
function genericLayout(profile) {
  const banks=Object.values(profile.headers).flatMap(pins=>{
    const list=[...pins].sort((a,b)=>a.number-b.number);
    return Array.from({length:Math.ceil(list.length/20)},(_,i)=>list.slice(i*20,i*20+20));
  });
  const columns=Math.min(6,Math.max(2,Math.ceil(Math.sqrt(banks.length))));
  const blocks=Math.ceil(banks.length/columns);
  const width=columns*20+8, height=blocks*45+13;
  const segments=banks.map((pins,index)=>({
    pins,x:(8+(index%columns)*20)/width*100,y:(15+Math.floor(index/columns)*45)/height*100,
    columns:2,pitchX:6.8/width*100,pitchY:3.8/height*100,morpho:true,
  }));
  return {ratio:width/height,segments,padWidth:550/width,padHeight:300/height};
}

function drawHeaders(overlay,segments,makePad,padWidth,padHeight) {
  for (const spec of segments) {
    const {pins,x,y,columns,pitchX,pitchY,reverse,morpho}=spec;
    const rows=Math.ceil(pins.length/columns);
    const housing=document.createElement('span');
    housing.className='pcb-header '+(morpho?'morpho':'zio');
    housing.dataset.headerLabel=pins[0].header;
    housing.setAttribute('aria-hidden','true');
    Object.assign(housing.style,{
      left:x-padWidth*.64+'%',top:y-padHeight*.59+'%',
      width:pitchX*(columns-1)+padWidth*1.28+'%',
      height:pitchY*(rows-1)+padHeight*1.18+'%',
    });
    overlay.append(housing);
    pins.forEach((pin,index)=>{
      const button=makePad(pin);
      const row=Math.floor(index/columns);
      button.style.left=x+(index%columns)*pitchX+'%';
      button.style.top=y+(reverse?rows-1-row:row)*pitchY+'%';
      button.style.width=padWidth+'%';
      button.style.height=padHeight+'%';
      button.dataset.padStyle=morpho?'morpho':'zio';
      if(pin.number===1) button.dataset.first='';
      overlay.append(button);
    });
  }
}

export function mountBoardVisual(board,overlay,profile,makePad) {
  const art=board.querySelector('.pcb-image');
  const url=artByProfile.get(profile);
  board.dataset.drawing=url?'manufacturer-layout':'header-layout';
  if(url){art.src=url;art.hidden=false;}else{art.hidden=true;art.removeAttribute('src');}
  board.setAttribute('aria-label',profile.name+' 핀 배치');
  overlay.replaceChildren();
  let ratio;
  if(profile===H743_PROFILE) {
    ratio=700/1334;
    mountNucleo(overlay,makePad);
  } else if(profile===F446_PROFILE) {
    ratio=700/824;
    const segments=Object.entries(f446Layout).map(([name,spec])=>({...spec,pins:profile.headers[name]}));
    drawHeaders(overlay,segments,makePad,3.55,2.9);
  } else {
    const view=genericLayout(profile);
    ratio=view.ratio;
    drawHeaders(overlay,view.segments,makePad,view.padWidth,view.padHeight);
  }
  board.style.aspectRatio=ratio;
  return ratio;
}
