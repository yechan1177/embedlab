export const GROUND = 'board.gnd';
export const SUPPLY = 'board.3v3';
export const PWM = 'board.pwm';
export const REF_VOLTAGE = 3.3;

export const BOARD_PINS = [
  {id: SUPPLY, label: '3.3V', header: 'CN8.7', role: '전원', color: '#dc686e'},
  {id: GROUND, label: 'GND', header: 'CN8.11', role: '접지', color: '#768193'},
  {id: PWM, label: 'PWM', header: 'CN10.6', role: 'PE11 · 출력', color: '#ffbd66'},
  {id: 'board.adc', label: 'A0', header: 'CN9.1', role: 'PA3 · 입력', color: '#6bd3a2'},
];

export const PARTS = {
  resistor: {label: '저항', symbol: 'R', initial: 330, unit: 'Ω', min: 10, max: 1000000, pins: ['1','2']},
  led: {label: 'LED', symbol: 'D', initial: 1.9, unit: 'V', min: 1, max: 3, pins: ['+','−']},
  capacitor: {label: '커패시터', symbol: 'C', initial: 1, unit: 'µF', min: 0.01, max: 100, pins: ['1','2']},
};

export const pinId = (part, end) => part.id + '.' + end;
const component = (id, kind, value, x, y) => ({id, kind, value, x, y});
const wire = (a, b) => ({a,b});
const LED = component('D1','led',1.9,80,50);
const R = component('R1','resistor',330,57,22);
export const PRESETS = {
  led: {label:'LED 켜기', parts:[R,LED], wires:[wire(SUPPLY,'R1.a'),wire('R1.b','D1.a')]},
  pwm: {label:'PWM 파형', parts:[R,LED], wires:[wire(PWM,'R1.a'),wire('R1.b','D1.a'),wire('D1.b',GROUND)]},
  rc: {label:'RC 필터', parts:[component('R1','resistor',1000,57,22),component('C1','capacitor',1,80,49)], wires:[wire(PWM,'R1.a'),wire('R1.b','C1.a'),wire('C1.b',GROUND)]},
  blank: {label:'빈 회로', parts:[], wires:[]},
};

export function createProject(preset = 'led') {
  const {parts,wires} = PRESETS[preset];
  return {parts:parts.map(part=>({...part})), wires:wires.map(link=>({...link})), power:true, duty:50, frequency:1000};
}

// Collapse ideal wires before solving Kirchhoff's current equations.
function compile(project,ammeter) {
  const ids = [...BOARD_PINS.map(pin=>pin.id), ...project.parts.flatMap(part=>[pinId(part,'a'),pinId(part,'b')])];
  const parent = new Map(ids.map(id=>[id,id]));
  function root(id) {
    let node = id;
    while (parent.get(node) !== node) node = parent.get(node);
    return node;
  }
  for (const {a,b} of project.wires) {
    if (parent.has(a) && parent.has(b)) parent.set(root(a),root(b));
  }
  const common = root(GROUND);
  const nodes = [...new Set(ids.map(root))].filter(id=>id!==common);
  const lookup = new Map(nodes.map((id,index)=>[id,index]));
  const map = Object.fromEntries(ids.map(id=>[id,lookup.get(root(id)) ?? -1]));
  const branches = project.parts.map(part=>({...part,a:map[pinId(part,'a')],b:map[pinId(part,'b')]}));
  const supply = map[SUPPLY], pwm = map[PWM];
  const measured=ammeter?.map(pin=>map[pin]);
  const gauge=measured?.every(Number.isInteger) ? {a:measured[0],b:measured[1],value:.25} : null;
  if (gauge) branches.push({...gauge,kind:'resistor'});
  const fault = project.power && supply===-1 ? 'supply-short' :
    project.power && pwm===supply ? 'output-to-supply' :
    project.power && pwm===-1 && project.duty>0 ? 'output-short' : null;
  return {map, branches, count:nodes.length, supply, pwm, fault, gauge};
}

const LEAK = 1e-10;
function matrix(count) {
  return Array.from({length:count},(_,i)=>Float64Array.from({length:count+1},(_,j)=>i===j?LEAK:0));
}
function stamp(system, a, b, g, voltage = 0) {
  if (a === b) return;
  const rhs = system.length;
  if (a >= 0) {
    system[a][a] += g;
    system[a][rhs] += g * voltage;
    if (b >= 0) system[a][b] -= g;
  }
  if (b >= 0) {
    system[b][b] += g;
    system[b][rhs] -= g * voltage;
    if (a >= 0) system[b][a] -= g;
  }
}
function solve(system) {
  const n = system.length;
  for (let i=0;i<n;i++) {
    let pivot=i;
    for (let j=i+1;j<n;j++) if (Math.abs(system[j][i])>Math.abs(system[pivot][i])) pivot=j;
    [system[i],system[pivot]]=[system[pivot],system[i]];
    for (let j=i+1;j<n;j++) {
      const scale=system[j][i]/system[i][i];
      if (!scale) continue;
      for (let k=i;k<=n;k++) system[j][k]-=system[i][k]*scale;
    }
  }
  const answer = new Float64Array(n);
  for (let i=n-1;i>=0;i--) {
    let residual=system[i][n];
    for (let j=i+1;j<n;j++) residual-=system[i][j]*answer[j];
    answer[i]=residual/system[i][i];
  }
  return answer;
}
const v = (solution, node) => node === -1 ? 0 : solution[node];

// Each LED is a threshold voltage and a 12 Ω dynamic resistance, with an open
// reverse branch. Backward Euler uses the charge state from the prior step.
function step(net, project, time, dt, memory, prev, staticAverage) {
  const powered = project.power && !net.fault;
  const high = (time * project.frequency % 1) < project.duty/100;
  const level = REF_VOLTAGE * (staticAverage ? project.duty/100 : Number(high));
  let result = prev;
  let ledOn = net.branches.map(p=>p.kind==='led' && v(prev,p.a)-v(prev,p.b)>=p.value);
  for (let iteration=0;iteration<12;iteration++) {
    const system=matrix(net.count);
    if (powered) {
      stamp(system,net.supply,-1,1,REF_VOLTAGE);
      stamp(system,net.pwm,-1,1/40,level);
    }
    net.branches.forEach((part,i)=>{
      if (part.kind==='resistor') stamp(system,part.a,part.b,1/part.value);
      if (part.kind==='led' && ledOn[i]) stamp(system,part.a,part.b,1/12,part.value);
      if (part.kind==='capacitor' && dt) stamp(system,part.a,part.b,part.value*1e-6/dt,memory[i]);
    });
    result=solve(system);
    const next=net.branches.map((p,i)=>{
      if (p.kind!=='led') return false;
      // Retain the last state at zero current to prevent numerical chatter.
      const overdrive=v(result,p.a)-v(result,p.b)-p.value;
      return Math.abs(overdrive)<1e-7 ? ledOn[i] : overdrive>0;
    });
    if (next.every((on,i)=>on===ledOn[i])) break;
    ledOn=next;
  }
  const linked = new Set([-1]);
  if (powered) {linked.add(net.supply);linked.add(net.pwm);}
  if (dt) net.branches.forEach((part,i)=>{
    if (part.kind==='capacitor') memory[i]=v(result,part.a)-v(result,part.b);
  });
  let expand=true;
  while (expand) {
    expand=false;
    net.branches.forEach((part,i)=>{
      if (part.kind==='led' && (!ledOn[i] || v(result,part.a)-v(result,part.b)-part.value<1e-7) || part.kind==='capacitor' && !dt) return;
      if (linked.has(part.a) === linked.has(part.b)) return;
      linked.add(part.a);linked.add(part.b);expand=true;
    });
  }
  return {
    solution:result, current:net.gauge ? (v(result,net.gauge.a)-v(result,net.gauge.b))/net.gauge.value : null,
    snapshot:Object.fromEntries(Object.entries(net.map).map(([id,node])=>[id,linked.has(node)?v(result,node):null])),
    led:Object.fromEntries(net.branches.filter(p=>p.kind==='led').map(p=>[p.id,Math.max(0,(v(result,p.a)-v(result,p.b)-p.value)/12)])),
  };
}

export function simulateCircuit(project,{seconds=0,points=321,ammeter}={}) {
  const net=compile(project,ammeter);
  const charge=new Float64Array(net.branches.length);
  let prev=new Float64Array(net.count);
  let sample;
  const frames=[], currents=[], ledSum={};
  if (!seconds) {
    sample=step(net,project,0,0,charge,prev,true);
    frames.push(sample.snapshot); currents.push(sample.current);
  } else {
    const spacing=seconds/(points-1);
    const dutyCycle=1/project.frequency;
    const smallestCapTime=net.branches.filter(p=>p.kind==='capacitor').reduce((min,p)=>Math.min(min,40*p.value*1e-6),Infinity);
    const substeps=Math.max(1,Math.min(16,Math.ceil(spacing/Math.min(dutyCycle/96,smallestCapTime/4))));
    const dt=spacing/substeps;
    // Start with discharged capacitors. Capture the powered circuit from t=0.
    for (let i=0;i<points;i++) {
      const interval = i===0 ? 1 : substeps;
      for (let j=0;j<interval;j++) {
        const t = i===0 ? 0 : ((i-1)*substeps+j+1)*dt;
        sample=step(net,project,t,i===0?dt*1e-5:dt,charge,prev,false);
        prev=sample.solution;
      }
      frames.push(sample.snapshot); currents.push(sample.current);
      if (i>=Math.floor(points/2) && i<points-1) {
        for (const [id, amps] of Object.entries(sample.led)) ledSum[id]=(ledSum[id]??0)+amps;
      }
    }
  }
  const averagingCount=points-1-Math.floor(points/2);
  const led=seconds ? Object.fromEntries(Object.entries(ledSum).map(([id,sum])=>[id,sum/averagingCount])) : sample.led;
  return {frames,currents,led,fault:net.fault};
}

export function voltage(frame, red, black) {
  if (frame?.[red] == null || frame?.[black] == null) return null;
  return frame[red]-frame[black];
}

export function resistance(project, red, black) {
  if (!red || !black) return null;
  if (project.power) return 'live';
  const net=compile(project);
  if (!Object.hasOwn(net.map,red) || !Object.hasOwn(net.map,black)) return null;
  const a=net.map[red], b=net.map[black];
  if (a===b) return 0;
  const resistors=net.branches.filter(p=>p.kind==='resistor');
  const reachable=new Set([b]);
  let expand=true;
  while (expand) {
    expand=false;
    for (const p of resistors) {
      if (reachable.has(p.a)===reachable.has(p.b)) continue;
      reachable.add(p.a);reachable.add(p.b);expand=true;
    }
  }
  if (!reachable.has(a)) return Infinity;
  const nodes=[...reachable].filter(id=>id!==b);
  const relative=id=>nodes.indexOf(id);
  const system=matrix(nodes.length);
  for (const p of resistors) {
    if (reachable.has(p.a) && reachable.has(p.b)) stamp(system,relative(p.a),relative(p.b),1/p.value);
  }
  system[relative(a)][nodes.length]+=1;
  return solve(system)[relative(a)];
}
