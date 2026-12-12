import * as T from 'three';
import {OrbitControls} from 'three/addons/controls/OrbitControls.js';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {RoundedBoxGeometry} from 'three/addons/geometries/RoundedBoxGeometry.js';

const colors = {green:0x2cf78a,yellow:0xffc53b,red:0xff4241};
const point = (x,y,z) => new T.Vector3(x,y,z);
const material = (color,roughness=.6,metalness=.04) => new T.MeshStandardMaterial({color,roughness,metalness});
function place(parent,geometry,finish,x,y,z) {
  const mesh=new T.Mesh(geometry,finish);
  mesh.position.set(x,y,z);
  mesh.castShadow=true;
  mesh.receiveShadow=true;
  parent.add(mesh);
  return mesh;
}
function box(parent,finish,w,h,d,x,y,z,r=0) {
  return place(parent,r?new RoundedBoxGeometry(w,h,d,2,r):new T.BoxGeometry(w,h,d),finish,x,y,z);
}
function cylinder(parent,finish,radius,depth,x,y,z) {
  const mesh=place(parent,new T.CylinderGeometry(radius,radius,depth,28),finish,x,y,z);
  mesh.rotation.x=Math.PI/2;
  return mesh;
}

function makeWorkshop(scene) {
  const floorCanvas=document.createElement('canvas');
  floorCanvas.width=floorCanvas.height=256;
  const draw=floorCanvas.getContext('2d');
  const pixels=draw.createImageData(256,256);
  let seed=53;
  for(let i=0;i<pixels.data.length;i+=4) {
    seed=(Math.imul(1664525,seed)+1013904223)>>>0;
    const v=137+(seed>>>27);
    pixels.data[i]=v;pixels.data[i+1]=v+1;pixels.data[i+2]=v+1;pixels.data[i+3]=255;
  }
  draw.putImageData(pixels,0,0);
  const concrete=new T.CanvasTexture(floorCanvas);
  concrete.wrapS=concrete.wrapT=T.RepeatWrapping;
  concrete.repeat.set(24,16);
  concrete.colorSpace=T.SRGBColorSpace;
  const ground=place(scene,new T.PlaneGeometry(24,16),new T.MeshStandardMaterial({map:concrete,roughness:.84}),0,-.006,0);
  ground.rotation.x=-Math.PI/2;
  ground.castShadow=false;

  const pillar=material(0x50616e,.63,.3), wall=material(0x586771), line=material(0xebae31,.8);
  box(scene,wall,24,5,.16,0,2.5,-4.3);
  for(const x of [-8,-4,0,4,8]) {
    box(scene,pillar,.18,5,.26,x,2.5,-4.13);
    box(scene,material(0x243643),.12,1.18,.02,x,3.75,-3.99);
  }
  box(scene,pillar,24,.18,.26,0,3.05,-4.15);
  const windows=material(0x99afbb,.42,.25);
  for(const x of [-6,-2,2,6])box(scene,windows,3.76,1.18,.02,x,3.75,-4.20);

  const trench=material(0x797b78,.91);
  for(const x of [-7,-4,-1,2,5,8])box(scene,trench,.012,.003,16,x,0,0).castShadow=false;
  for(const z of [-3,-.5,2.1,4.8])box(scene,trench,24,.003,.012,0,0,z).castShadow=false;
  for(const z of [-.58,1.04])box(scene,line,6.7,.004,.038,2.73,.006,z).castShadow=false;
  for(let i=0;i<10;i++) {
    const stripe=box(scene,line,.21,.003,.032,.27,.007,-.50+i*.156);
    stripe.rotation.y=-.5;
    stripe.castShadow=false;
  }
}

function makeMachine(scene) {
  const machine=new T.Group();
  machine.position.set(-2.14,0,-.31);
  scene.add(machine);
  const ivory=material(0xe1e5e1,.51,.19), steel=material(0x243444,.45,.36);
  const rubber=material(0x11191f,.9), aluminum=material(0x9faeaf,.49,.65);
  const dark=material(0x10252d,.65,.19), blackPaint=material(0x15232c,.43,.27);
  box(machine,steel,3.03,.34,2.12,0,.28,0,.025);
  box(machine,ivory,3,.43,2.10,0,2.55,0,.031);
  box(machine,ivory,.32,2.06,2.09,-1.34,1.40,0,.025);
  box(machine,ivory,.33,2.06,2.09,1.335,1.40,0,.025);
  box(machine,ivory,2.80,2.18,.18,0,1.45,-.93,.023);
  box(machine,dark,2.44,1.94,.025,0,1.40,-.822);
  box(machine,steel,2.45,.39,2.02,0,.67,-.02,.028);
  for(const x of [-1.30,1.30])for(const z of [-.85,.85])cylinder(machine,rubber,.12,.16,x,.08,z).rotation.x=0;
  box(machine,aluminum,2.08,.09,.91,0,.90,.07,.008);
  for(let i=0;i<10;i++)box(machine,dark,.026,.003,.82,-.94+i*.205,.947,.07);
  box(machine,steel,.65,.77,.49,-.06,1.94,-.36,.032);
  cylinder(machine,aluminum,.158,.34,-.06,1.48,-.13).rotation.x=0;
  cylinder(machine,rubber,.048,.20,-.06,1.26,-.13).rotation.x=0;
  box(machine,blackPaint,2.77,.10,.07,0,2.325,1.069,.013);
  box(machine,blackPaint,2.77,.08,.07,0,.86,1.069,.013);
  const pane=new T.MeshStandardMaterial({color:0x44707b,metalness:.27,roughness:.19,transparent:true,opacity:.29,depthWrite:false});
  for(const x of [-.64,.64]) {
    for(const side of [-.605,.605])box(machine,steel,.076,1.4,.066,x+side,1.60,1.064,.008);
    for(const y of [1.00,2.22])box(machine,ivory,1.25,.16,.066,x,y,1.066,.012);
    const window=box(machine,pane,1.14,1.06,.015,x,1.61,1.081);
    window.castShadow=false;
    box(machine,rubber,.047,.39,.07,x*.26,1.45,1.12,.011);
  }
  box(machine,ivory,.34,.69,.11,-1.31,1.54,1.12,.02);
  box(machine,blackPaint,.255,.31,.041,-1.31,1.67,1.193,.008);
  box(machine,material(0x568b9e),.214,.263,.014,-1.31,1.67,1.219,.006);
  for(let i=0;i<4;i++)box(machine,material(0x9eb5b2),.14,.012,.002,-1.31,1.75-i*.044,1.228);
  cylinder(machine,material(0xdeb830),.046,.037,-1.31,1.34,1.20);
  cylinder(machine,material(0xb52724),.029,.041,-1.31,1.34,1.222);
  for(let i=0;i<10;i++)box(machine,dark,.013,.016,.63,1.503,.67+i*.045,-.54,.005);

  const device=new T.Group();
  device.position.set(-.605,1.57,.23);
  device.rotation.y=Math.PI/2;
  scene.add(device);
  box(device,aluminum,.36,.63,.024,0,.02,-.041,.013);
  box(device,blackPaint,.319,.49,.11,0,0,.025,.027);
  box(device,steel,.284,.45,.019,0,0,.083,.018);
  box(device,material(0x172727),.242,.335,.012,0,.014,.096,.013);
  for(const x of [-.119,.119])for(const y of [-.192,.192]) {
    cylinder(device,aluminum,.012,.011,x,y,.098);
    box(device,dark,.013,.003,.003,x,y,.106);
  }
  cylinder(device,aluminum,.059,.04,-.047,.088,.11);
  cylinder(device,blackPaint,.048,.038,-.047,.088,.135);
  cylinder(device,material(0x235b65,.15,.38),.033,.009,-.047,.088,.156);
  cylinder(device,material(0x4d7880,.14,.3),.015,.006,-.055,.099,.163);
  box(device,aluminum,.066,.055,.021,.067,.081,.113,.009);
  box(device,rubber,.047,.036,.006,.067,.081,.126,.005);
  for(const x of [.055,.078])box(device,material(0x644965,.34),.009,.024,.004,x,.081,.131,.003);
  for(let i=0;i<5;i++)cylinder(device,blackPaint,.004,.004,-.074+i*.012,-.065,.107);
  const cable=new T.CatmullRomCurve3([point(0,-.232,.02),point(0,-.31,.022),point(-.017,-.41,.004),
    point(-.08,-.50,-.042),point(-.235,-.55,-.046),point(-.33,-.68,-.047)]);
  place(device,new T.TubeGeometry(cable,26,.013,10,false),rubber,0,0,0);
  const lamps={};
  const towerY=.28;
  cylinder(device,steel,.034,.125,.012,towerY,.013).rotation.x=0;
  for(const [index,color] of ['green','yellow','red'].entries()) {
    const y=.351+index*.078;
    const finish=material(colors[color],.31,.09);
    const diffuser=cylinder(device,finish,.051,.073,.012,y,.013);
    diffuser.rotation.x=0;
    cylinder(device,rubber,.052,.013,.012,y-.04,.013).rotation.x=0;
    const light=new T.PointLight(colors[color],0,.85,2);
    light.position.set(.012,y,.09);
    device.add(light);
    lamps[color]={finish,light};
  }
  cylinder(device,steel,.054,.018,.012,.548,.013).rotation.x=0;
  return {device,lamps,origin:point(-.45,1.65,.23)};
}

export function createFieldScene(stage,onFailure) {
  const scene=new T.Scene();
  scene.background=new T.Color(0x61717e);
  scene.fog=new T.FogExp2(0x61717e,.035);
  const renderer=new T.WebGLRenderer({antialias:true,alpha:false,powerPreference:'high-performance'});
  renderer.setPixelRatio(Math.min(window.devicePixelRatio,1.5));
  renderer.shadowMap.enabled=true;
  renderer.shadowMap.type=T.PCFSoftShadowMap;
  renderer.toneMapping=T.ACESFilmicToneMapping;
  renderer.toneMappingExposure=1.22;
  renderer.domElement.setAttribute('aria-label','작업장에 설치한 작업자 안전 장치의 3D 시뮬레이션');
  stage.prepend(renderer.domElement);

  const camera=new T.PerspectiveCamera(43,1,.025,44);
  const controls=new OrbitControls(camera,renderer.domElement);
  controls.enableDamping=true;
  controls.dampingFactor=.12;
  controls.minDistance=.38;
  controls.maxDistance=15;
  controls.maxPolarAngle=Math.PI*.49;
  const hemi=new T.HemisphereLight(0xd8ebff,0x5f635d,2.2);
  scene.add(hemi);
  const sun=new T.DirectionalLight(0xfff0dc,3.2);
  sun.position.set(1,8,4.3);
  sun.target.position.set(-.4,.1,.2);
  sun.castShadow=true;
  sun.shadow.mapSize.set(1536,1536);
  Object.assign(sun.shadow.camera,{left:-6,right:6,bottom:-6,top:6,near:.1,far:18});
  sun.shadow.normalBias=.024;
  const fill=new T.DirectionalLight(0xb9deff,.95);
  fill.position.set(3,3,-4);
  scene.add(sun,sun.target,fill);
  makeWorkshop(scene);
  const {device,lamps,origin}=makeMachine(scene);
  const worker=new T.Group();
  worker.position.set(origin.x+3.5,0,origin.z);
  worker.visible=false;
  scene.add(worker);

  const measureMat=material(0xf5dc8f,.68);
  const tape=box(scene,measureMat,1,.005,.027,0,.009,origin.z-.34);
  tape.castShadow=false;
  const index=box(scene,measureMat,.022,.006,.17,0,.010,origin.z-.34);
  index.castShadow=false;

  const cameras={
    wide:{eye:point(6.1,3.45,6.75),at:point(-.18,1.08,.05)},
    device:{eye:point(1.18,2.10,1.29),at:device.position.clone().add(point(0,.12,0))},
    top:{eye:point(2,8.65,2.1),at:point(.50,.15,.02)},
  };
  let perspective='wide', manual=false;
  function setCamera(view) {
    perspective=view;
    manual=false;
    moveCamera();
  }
  function moveCamera() {
    const {eye,at}=cameras[perspective];
    const factor=camera.aspect<1?Math.min(1.8,1+(1-camera.aspect)*(perspective==='device'?.36:1.14)):1;
    camera.position.copy(eye).sub(at).multiplyScalar(factor).add(at);
    controls.target.copy(at);
    controls.update();
    queue();
  }
  let mixer, walk, failed=false, enabled=false, intersecting=true, frame=0, last=0, target=worker.position.x;
  let activeLamps;
  function queue() {
    if(!failed&&enabled&&intersecting&&!frame)frame=requestAnimationFrame(draw);
  }
  function draw(time) {
    frame=0;
    if(failed||!enabled||!intersecting)return;
    const dt=Math.min(.05,last?(time-last)/1000:.016);
    last=time;
    const change=target-worker.position.x;
    if(Math.abs(change)>.014) {
      worker.rotation.y=change>0?Math.PI/2:-Math.PI/2;
      worker.position.x+=Math.sign(change)*Math.min(Math.abs(change),dt*2.55);
      if(walk) {walk.paused=false;mixer.update(dt);}
    } else {
      worker.position.x=target;
      worker.rotation.y=-Math.PI/2;
      if(walk&&!walk.paused) {walk.time=0;mixer.update(0);walk.paused=true;}
    }
    tape.scale.x=worker.position.x-origin.x;
    tape.position.x=(worker.position.x+origin.x)/2;
    index.position.x=worker.position.x;
    const moved=controls.update();
    renderer.render(scene,camera);
    if(moved||Math.abs(target-worker.position.x)>.014)queue();
  }
  function size() {
    if(!stage.clientWidth||!stage.clientHeight||failed)return;
    renderer.setSize(stage.clientWidth,stage.clientHeight,false);
    camera.aspect=stage.clientWidth/stage.clientHeight;
    camera.updateProjectionMatrix();
    if(!manual)moveCamera();
    queue();
  }
  const resize=new ResizeObserver(size);
  const intersection=new IntersectionObserver(entries=>{
    intersecting=entries[0].isIntersecting;
    last=0;
    queue();
  });
  function fail() {
    if(failed)return;
    failed=true;
    cancelAnimationFrame(frame);
    resize.disconnect();
    intersection.disconnect();
    controls.dispose();
    renderer.dispose();
    onFailure();
  }
  renderer.domElement.addEventListener('webglcontextlost',event=>{event.preventDefault();fail();});
  controls.addEventListener('start',()=>{manual=true;});
  controls.addEventListener('change',queue);
  resize.observe(stage);
  intersection.observe(stage);
  size();
  const onReady=new GLTFLoader().loadAsync(new URL('./assets/field/worker.glb',import.meta.url).href);
  onReady.then(({scene:avatar,animations})=>{
    if(failed)return;
    const wrapper=new T.Group();
    wrapper.add(avatar);
    const bounds=new T.Box3().setFromObject(avatar);
    const size=bounds.getSize(new T.Vector3());
    const scale=1.76/Math.max(size.y,.01);
    wrapper.scale.setScalar(scale);
    const center=bounds.getCenter(new T.Vector3());
    wrapper.position.set(-center.x*scale,-bounds.min.y*scale,-center.z*scale);
    avatar.traverse(item=>{if(item.isMesh){item.castShadow=true;item.receiveShadow=true;}});
    worker.add(wrapper);
    worker.visible=true;
    mixer=new T.AnimationMixer(avatar);
    const clip=animations.find(({name})=>name.toLowerCase()==='walk');
    if(clip) {walk=mixer.clipAction(clip);walk.play();}
    queue();
  },fail);
  return {
    camera:setCamera,
    visible(value) {enabled=value;last=0;if(value){size();queue();}},
    update({distance,lamps:active}) {
      if(failed)return;
      const nextTarget=origin.x+distance/100;
      const nextLamps=active.join(',');
      if(nextTarget===target&&nextLamps===activeLamps)return;
      target=nextTarget;
      activeLamps=nextLamps;
      for(const [color,{finish,light}] of Object.entries(lamps)) {
        const lit=active.includes(color);
        finish.color.setHex(lit?colors[color]:{green:0x135235,yellow:0x72520d,red:0x6a2020}[color]);
        finish.emissive.setHex(lit?colors[color]:0);
        finish.emissiveIntensity=lit?1.36:0;
        light.intensity=lit?.62:0;
      }
      queue();
    },
  };
}
