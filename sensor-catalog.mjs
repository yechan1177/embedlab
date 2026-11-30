const i2c = {VIN:'power',GND:'ground',SCL:'scl',SDA:'sda'};
const photo = (product,image) => ({
  url:'https://www.adafruit.com/product/'+product,
  image:'https://www.adafruit.com/images/480x360/'+image+'.jpg',
  credit:'Adafruit 제품 사진',
});
export const extraSensors=Object.freeze({
  lux:{
    name:'VEML7700 · 조도 센서',photo:photo(4162,'4162-10'),roles:i2c,address:0x10,
    method:'lux',label:'조도',min:0,max:10000,step:1,unit:'lx',base:350,
    cases:[['조명을 끈 방',20],['실내 조명',350],['밝은 작업등',1500]],test:'value < 100',
  },
  humidity:{
    name:'SHT31-D · 습도 센서',photo:photo(2857,'2857-03'),roles:i2c,address:0x44,
    method:'humidity',label:'상대습도',min:0,max:100,step:1,unit:'% RH',base:45,
    cases:[['건조한 실내',22],['보통 실내',45],['습한 공간',85]],test:'value > 70',
  },
  acceleration:{
    name:'LIS3DH · 가속도 센서',photo:photo(2809,'2809-08'),roles:i2c,address:0x18,
    method:'accel',label:'X축 가속도',min:-4,max:4,step:.01,unit:'g',base:0,
    cases:[['수평 정지',0],['기울임',.65],['순간 충격',2.8]],test:'value > 2 || value < -2',range:'±4 g',
  },
  pressure:{
    name:'BMP390 · 기압 센서',photo:photo(4816,'4816-05'),roles:i2c,address:0x77,
    method:'pressure',label:'기압',min:300,max:1250,step:1,unit:'hPa',base:1013,
    cases:[['평지',1013],['기압 하강',980],['고지대',820]],test:'value < 950',
  },
  proximity:{
    name:'VCNL4040 · 근접 센서',photo:photo(4161,'4161-06'),roles:i2c,address:0x60,
    method:'proximity',label:'근접 신호',min:0,max:65535,step:1,unit:'카운트',base:0,
    cases:[['앞에 물체 없음',0],['물체 접근',500],['물체 바로 앞',2800]],test:'value > 1000',
  },
  analogtemp:{
    name:'TMP36 · 아날로그 온도 센서',photo:photo(165,'165-02'),roles:{VS:'power',GND:'ground',VOUT:'adcInput'},
    signal:{type:'analog',offset:.5,scale:.01},method:'analogTemperature',label:'온도',min:-40,max:125,step:1,unit:'°C',base:25,
    cases:[['냉각',-5],['실온',25],['온도 상승',52]],test:'value > 40',
  },
  touch:{
    name:'AT42QT1010 · 터치 센서',photo:photo(1374,'1374-07'),roles:{VDD:'power',GND:'ground',OUT:'gpioInput'},
    signal:{type:'digital',offset:0,scale:3.3,labels:['터치 없음','터치 감지']},method:'touch',label:'터치',min:0,max:1,step:1,unit:'',base:0,
    cases:[['손을 뗌',0],['센서에 손을 댐',1]],test:'value == 1',
  },
});

export const sensorCombinations=Object.freeze({
  ventilation:{name:'환기 상태 · 습도 + 기압',sensors:['humidity','pressure'],condition:'a > 70 || b < 950'},
  darkroom:{name:'어두운 작업대 · 조도 + 터치',sensors:['lux','touch'],condition:'a < 100 && b == 1'},
  equipment:{name:'장비 상태 · 가속도 + 온도',sensors:['acceleration','analogtemp'],condition:'a > 2 || a < -2 || b > 40'},
});

export const sensorReadMethods=Object.fromEntries(Object.entries(extraSensors).map(([id,sensor])=>[sensor.method,id]));
export const sensorAddress=sensor=>'0x'+sensor.address.toString(16).toUpperCase();
export const sensorInterface=sensor=>sensor.address!==undefined?'I²C':
  Object.values(sensor.roles).includes('adcInput')?'ADC':'GPIO';
export function sensorInput(stimulus,id) {
  const sensor=extraSensors[id];
  const value=stimulus.extra?.[id];
  return Number.isFinite(value)&&value>=sensor.min&&value<=sensor.max ? value : sensor.base;
}
export const missingSensorValue=sensor=>sensor.signal?.type==='digital'?-1:-1000;
export function sensorValueLabel(id,value) {
  const sensor=extraSensors[id];
  return sensor.signal?.labels?.[value]??(value+' '+sensor.unit);
}
