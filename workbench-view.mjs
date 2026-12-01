import {extraSensors} from './sensor-catalog.mjs';

const adafruit = (image, product) => ({
  image:'https://www.adafruit.com/images/480x360/'+image+'.jpg',
  url:'https://www.adafruit.com/product/'+product,
  credit:'Adafruit 제품 사진',
});
const sensorPhotos = {
  tof:adafruit('6503-00',6503),
  mic:adafruit('1713-03',1713),
  env:adafruit('5046-05',5046),
  camera:adafruit('5657-04',5657),
  ...Object.fromEntries(Object.entries(extraSensors).map(([id,sensor])=>[id,sensor.photo])),
  pi:{
    image:'https://assets.raspberrypi.com/static/c671804c05a51efc4e3c2a1bdcbafbcf/e58b5/raspberry-pi-5.png',
    url:'https://www.raspberrypi.com/products/raspberry-pi-5/',
    credit:'Raspberry Pi 제품 사진',
  },
};

export function mountSensorPhotos(ui,modules,onShow) {
  const dialog=ui['sensor-photo'], image=ui['sensor-photo-image'], status=ui['sensor-photo-status'];
  image.onerror=()=>{image.hidden=true;status.hidden=false;};
  image.onload=()=>{image.hidden=false;status.hidden=true;};
  function show(id) {
    const photo=sensorPhotos[id];
    if(!photo)return;
    const name=modules[id].name;
    ui['sensor-photo-title'].textContent=name;
    ui['sensor-photo-ports'].textContent='작업대에서 쓰는 단자 · '+modules[id].ports.join(' · ');
    ui['sensor-photo-source'].textContent=photo.credit+' 원본 보기';
    ui['sensor-photo-source'].href=photo.url;
    image.alt=name+' 제품 실물 사진';
    if(image.getAttribute('src')!==photo.image) {
      image.hidden=true;
      status.hidden=true;
      image.src=photo.image;
    }
    onShow(id);
    if(!dialog.open)dialog.showModal();
  }
  return {show,ids:Object.keys(sensorPhotos),button(id,small=false) {
    const photo=sensorPhotos[id];
    if(!photo)return null;
    const name=modules[id].name;
    const button=document.createElement('button');
    button.type='button';
    button.className=small?'module-photo':'field-sensor-photo';
    button.setAttribute('aria-label',name+' 사진 보기');
    button.title=name+' 사진 보기';
    const thumbnail=new Image();
    thumbnail.alt='';
    thumbnail.loading='lazy';
    thumbnail.decoding='async';
    thumbnail.src=photo.image;
    thumbnail.onerror=()=>{thumbnail.hidden=true;button.dataset.imageFailed='true';};
    button.append(thumbnail);
    if(!small)button.append(name);
    button.onclick=()=>show(id);
    return button;
  }};
}

export function mountFieldPanel(ui,photos,stateNames,refresh) {
  const view=ui['field-view'], stage=ui['field-stage'], loading=ui['field-loading'];
  const fallback=ui['field-fallback'];
  const angles=[...view.querySelectorAll('[data-field-camera]')];
  const scenario=ui['field-scenario'], distance=ui['field-distance'];
  const run=ui['field-run'], stop=ui['field-stop'], result=ui['field-result'];
  const controls=ui['field-controls'], open=ui['field-open-example'];
  scenario.replaceChildren(...[...ui['bench-scenario'].options].map(option=>option.cloneNode(true)));
  scenario.onchange=()=>{
    ui['bench-scenario'].value=scenario.value;
    ui['bench-scenario'].dispatchEvent(new Event('change'));
  };
  distance.oninput=()=>{
    ui['bench-distance'].value=distance.value;
    ui['bench-distance'].dispatchEvent(new Event('input'));
  };
  run.onclick=()=>ui['run-sketch'].click();
  stop.onclick=()=>ui['stop-sketch'].click();
  open.onclick=()=>{
    ui.preset.value='sensor';
    ui.preset.dispatchEvent(new Event('change'));
  };
  let scene, loadingScene, fallbackMode=false, model, shownModules='';
  function useFallback() {
    fallbackMode=true;
    loading.hidden=true;
    stage.querySelector('canvas')?.remove();
    for(const button of angles)button.hidden=true;
    fallback.hidden=false;
    showFallback();
    ui['field-caption'].textContent='이 환경에서는 3D를 열 수 없어 현장 참고 이미지를 표시합니다.';
  }
  function showFallback() {
    const file=model?.lamps.includes('red')?'near':model?.lamps.includes('yellow')?'fault':'normal';
    const source='./assets/field/'+file+'.webp';
    if(fallback.getAttribute('src')!==source)fallback.src=source;
  }
  function selectField(enabled) {
    view.hidden=!enabled;
    ui['wiring-view'].hidden=enabled;
    ui['show-field'].setAttribute('aria-pressed',enabled);
    ui['show-wiring'].setAttribute('aria-pressed',!enabled);
    ui['workbench-desk'].classList.toggle('field-open',enabled);
    scene?.visible(enabled);
    if(!enabled)return;
    scenario.value=ui['bench-scenario'].value;
    refresh();
    loadingScene??=import('./field-scene.mjs?v=29').then(({createFieldScene})=>{
      scene=createFieldScene(stage,useFallback);
      if(model)scene.update(model);
      scene.visible(!view.hidden);
      loading.hidden=true;
    }).catch(useFallback);
  }
  ui['show-wiring'].onclick=()=>selectField(false);
  ui['show-field'].onclick=()=>selectField(true);
  angles.forEach(button=>button.onclick=()=>scene?.camera(button.dataset.fieldCamera));
  return {update(next) {
    model=next;
    scene?.update(next);
    if(fallbackMode)showFallback();
    controls.hidden=!next.ready;
    ui['field-sensors'].hidden=!next.ready;
    open.hidden=next.ready||Boolean(ui.preset.querySelector('[value=sensor]')?.disabled);
    if(!next.ready)return;
    distance.value=next.distance;
    const distanceLabel=next.distance+' cm';
    if(ui['field-distance-value'].value!==distanceLabel)ui['field-distance-value'].value=distanceLabel;
    if(scenario.value!==ui['bench-scenario'].value)scenario.value=ui['bench-scenario'].value;
    ui['field-wiring-test'].hidden=!next.route;
    if(next.route) {
      const picker=ui['field-uart-route'];
      picker.value=next.route.mode;
      picker.disabled=!next.route.canChange;
      const route=next.route;
      const label=route.mode==='correct'?'Pi TX → '+route.expected:route.actual?'오배선 · Pi TX → '+route.actual:'Pi TX 미연결';
      if(ui['field-uart-info'].textContent!==label)ui['field-uart-info'].textContent=label;
    }
    run.disabled=next.running||!next.powered;
    stop.disabled=!next.running;
    const colors={green:'초록',yellow:'노랑',red:'빨강'};
    const outputs=next.lamps.length?'표시등 '+[...new Set(next.lamps)].map(color=>colors[color]).join('·')+' 켜짐':'표시등 꺼짐';
    const diagnosis=next.state?'코드 판정 '+stateNames[next.state]+' · ':next.running?'코드 판정 대기 · ':'코드 정지 · ';
    const message=next.powered?diagnosis+outputs+' · 부저 '+(next.buzzer?'울림':'꺼짐'):'작업대 전원 차단';
    result.dataset.state=next.powered?next.state??'':'FAULT';
    if(result.textContent!==message)result.textContent=message;
    const moduleKey=next.modules.join(',');
    if(shownModules!==moduleKey) {
      shownModules=moduleKey;
      ui['field-sensors'].replaceChildren(...next.modules.map(id=>photos.button(id)).filter(Boolean));
    }
  }};
}

export function mountWorkbenchResize(desk,reset) {
  const key='embedlab-workbench-size-v1';
  let size={};
  try {size=JSON.parse(localStorage.getItem(key))??{};} catch {}
  const handles=[...desk.querySelectorAll('[data-resize]')];
  const panel=desk.querySelector('.circuit');
  const clamp=(value,min,max)=>Math.max(min,Math.min(max,value));
  const bounds=dimension=>dimension==='width'?[295,Math.max(295,desk.clientWidth-300)]:[260,1000];
  const measure=(handle,dimension)=>dimension==='width'?panel.offsetWidth:document.getElementById(handle.getAttribute('aria-controls')).offsetHeight;
  function save() {try {localStorage.setItem(key,JSON.stringify(size));} catch {}}
  function apply() {
    if(Number.isFinite(size.width)) {
      const pixels=clamp(Math.round(desk.clientWidth*size.width),...bounds('width'));
      desk.style.setProperty('--workspace-width',pixels+'px');
    } else desk.style.removeProperty('--workspace-width');
    if(Number.isFinite(size.height))desk.style.setProperty('--workspace-height',clamp(size.height,...bounds('height'))+'px');
    else desk.style.removeProperty('--workspace-height');
    for(const handle of handles) {
      const dimension=handle.dataset.resize;
      const [min,max]=bounds(dimension);
      handle.setAttribute('aria-valuemin',min);
      handle.setAttribute('aria-valuemax',max);
      handle.setAttribute('aria-valuenow',clamp(measure(handle,dimension),min,max));
    }
  }
  function set(dimension,value) {
    const pixels=clamp(value,...bounds(dimension));
    size[dimension]=dimension==='width'?pixels/Math.max(1,desk.clientWidth):pixels;
    apply();
  }
  for(const handle of handles) {
    const {resize:dimension}=handle.dataset;
    const point=event=>dimension==='width'?event.clientX:event.clientY;
    let drag=null;
    handle.onpointerdown=event=>{
      if(event.button!==0)return;
      drag={id:event.pointerId,point:point(event),size:measure(handle,dimension)};
      handle.setPointerCapture(event.pointerId);
    };
    handle.onpointermove=event=>{
      if(drag?.id===event.pointerId)set(dimension,drag.size+point(event)-drag.point);
    };
    handle.onlostpointercapture=()=>{drag=null;save();};
    handle.onkeydown=event=>{
      const negative=dimension==='width'?'ArrowLeft':'ArrowUp';
      const positive=dimension==='width'?'ArrowRight':'ArrowDown';
      const [min,max]=bounds(dimension);
      const current=measure(handle,dimension);
      const values={[negative]:current-24,[positive]:current+24,Home:min,End:max};
      if(!Object.hasOwn(values,event.key))return;
      event.preventDefault();
      set(dimension,values[event.key]);
      save();
    };
  }
  reset.onclick=()=>{size={};apply();save();};
  new ResizeObserver(apply).observe(desk);
  apply();
}
