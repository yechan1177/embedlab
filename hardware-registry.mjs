// Board capabilities and sensor descriptors are independent of presentation.
// New devices require a signal adapter and contract tests in addition to metadata.
export const DEFAULT_BOARD_ID='nucleo-h743zi2';
const pin=(label,sub,kind)=>({label,sub,kind});
const shared={'tof.VCC':'3V3','tof.GND':'GND','tof.SCL':'PB8','tof.SDA':'PB9','mic.VCC':'3V3','mic.GND':'GND','env.VCC':'3V3','env.GND':'GND','env.SCL':'PB8','env.SDA':'PB9','camera.GND':'GND'};
export const BOARD_PROFILES=Object.freeze({
 'nucleo-h743zi2':{id:'nucleo-h743zi2',name:'NUCLEO-H743ZI2',chip:'STM32H743ZIT6',family:'STM32H7',adcPin:'PA3',adcChannel:'ADC1/2 · INP15',uartPin:'PD6',uartBus:'USART2',art:'./studio-board.svg',source:'https://www.st.com/resource/en/user_manual/um2407-stm32h7-nucleo144-board-stmicroelectronics.pdf',outputNote:'보드 LED PB0 / PE1 / PB14 · PE11 → 외부 부저 드라이버',outputs:{green:'PB0 녹색 LD1',yellow:'PE1 황색 LD2',red:'PB14 적색 LD3'},pins:{'3V3':pin('3V3','CN8 · 전원','power'),GND:pin('GND','CN8 · 공통접지','ground'),PB8:pin('PB8','CN7 D15 · I²C1 SCL','i2c'),PB9:pin('PB9','CN7 D14 · I²C1 SDA','i2c'),PA3:pin('PA3','CN9 A0 · ADC1/2 INP15','adc'),PD6:pin('PD6','CN9 D52 · USART2 RX','uart')},wires:{...shared,'mic.OUT':'PA3','camera.TX':'PD6'}},
 'nucleo-f446re':{id:'nucleo-f446re',name:'NUCLEO-F446RE',chip:'STM32F446RET6',family:'STM32F4',adcPin:'PA0',adcChannel:'ADC1/2/3 · IN0',uartPin:'PA10',uartBus:'USART1',art:'./board-f446re.svg',source:'https://www.st.com/resource/en/user_manual/dm00105823.pdf',outputNote:'외부 LED PB0 / PB1 / PB2 · PB10 → 부저 드라이버 설계안 (보드 내장 LD2는 PA5 단색)',outputs:{green:'PB0 외부 녹색 LED',yellow:'PB1 외부 황색 LED',red:'PB2 외부 적색 LED'},pins:{'3V3':pin('3V3','CN6 pin4 · 전원','power'),GND:pin('GND','CN6 pin6 · 공통접지','ground'),PB8:pin('PB8','CN5 D15 · I²C1 SCL / AF4','i2c'),PB9:pin('PB9','CN5 D14 · I²C1 SDA / AF4','i2c'),PA0:pin('PA0','CN8 A0 · ADC123 IN0','adc'),PA10:pin('PA10','CN9 D2 · USART1 RX / AF7','uart')},wires:{...shared,'mic.OUT':'PA0','camera.TX':'PA10'}}
});
export function getBoard(id=DEFAULT_BOARD_ID){if(!Object.hasOwn(BOARD_PROFILES,id))throw Error(`지원하지 않는 보드 ID: ${String(id)}`);return BOARD_PROFILES[id];}
export function selectedBoardId(){try{const id=localStorage.getItem('embedlab-board-v1');return Object.hasOwn(BOARD_PROFILES,id)?id:DEFAULT_BOARD_ID;}catch{return DEFAULT_BOARD_ID;}}
export function persistBoard(id){getBoard(id);try{localStorage.setItem('embedlab-board-v1',id);}catch{}}
export const SENSOR_CATALOG=Object.freeze([
 {id:'tof',name:'VL53L5CX',owner:'mcu',interface:'I²C',address:0x29,ports:['VCC','GND','SCL','SDA'],adapter:'tof-frame-8x8',status:'simulation'},
 {id:'mic',name:'MAX9814',owner:'mcu',interface:'ADC',ports:['VCC','GND','OUT'],adapter:'adc-rms-feature',status:'simulation'},
 {id:'env',name:'BME688',owner:'mcu',interface:'I²C',address:0x76,ports:['VCC','GND','SCL','SDA'],adapter:'environment-sample',status:'simulation'},
 {id:'camera',name:'Camera Module 3',owner:'raspberry-pi',interface:'CSI-2',ports:['CSI'],adapter:'pi-person-packet',status:'packet-simulation'}
]);
export function validateSensorDescriptor(d){return !!d&&typeof d.id==='string'&&/^[a-z][a-z0-9-]{1,40}$/.test(d.id)&&typeof d.name==='string'&&d.name.length<80&&['mcu','raspberry-pi'].includes(d.owner)&&['ADC','I²C','SPI','GPIO','UART','CSI-2'].includes(d.interface)&&Array.isArray(d.ports)&&d.ports.length>0&&d.ports.every(p=>typeof p==='string'&&p.length<24)&&typeof d.adapter==='string'&&d.adapter.length>0;}
export function validateBoardProfile(b){return !!b&&typeof b.id==='string'&&typeof b.name==='string'&&!!b.pins&&!!b.wires&&Object.values(b.wires).every(p=>Object.hasOwn(b.pins,p))&&b.pins[b.adcPin]?.kind==='adc'&&b.pins[b.uartPin]?.kind==='uart';}
