export const PINMAP_SOURCE = 'https://www.st.com/resource/en/user_manual/dm00499160-stm32h7-nucleo-144-boards-mb1364-stmicroelectronics.pdf';

// UM2407 Rev 6, Tables 18–22. The label precedes the MCU/default net when it differs.
const headers = {
  CN7: 'D16/PC6 D15/PB8 D17/PB15 D14/PB9 D18/PB13 VREFP D19/PB12 GND D20/PA15 D13/PA5 D21/PC7 D12/PA6 D22/PB5 D11/PA7 D23/PB3 D10/PD14 D24/PA4 D9/PD15 D25/PB4 D8/PF3',
  CN8: 'NC D43/PC8 IOREF D44/PC9 NRST D45/PC10 3V3 D46/PC11 5V D47/PC12 GND D48/PD2 GND D49/PG2 VIN D50/PG3',
  CN9: 'A0/PA3 D51/PD7 A1/PC0 D52/PD6 A2/PC3 D53/PD5 A3/PB1 D54/PD4 A4/PC2 D55/PD3 A5/PF10 GND D72/PB2 D56/PE2 D71/PE9 D57/PE4 D70/PF2 D58/PE5 D69/PF1 D59/PE6 D68/PF0 D60/PE3 GND D61/PF8 D67/PD0 D62/PF7 D66/PD1 D63/PF9 D65/PG0 D64/PG1',
  CN10: 'AVDD D7/PG12 AGND D6/PE9 GND D5/PE11 A6/PF4 D4/PE14 A7/PF5 D3/PE13 A8/PF6 D2/PG14 D26/PG6 D1/PB6 D27/PB2 D0/PB7 GND D42/PE8 D28/PD13 D41/PE7 D29/PD12 GND D30/PD11 D40/PE10 D31/PE2 D39/PE12 GND D38/PE6 D32/PA0 D37/PE15 D33/PB0 D36/PB10 D34/PE0 D35/PB11',
  CN11: 'PC10 PC11 PC12 PD2 3V3_VDD 5V_EXT BOOT0 GND PF6 NC PF7 IOREF PA13 NRST PA14 3V3 PA15 5V GND GND PB7 GND PC13 VIN PC14 NC PC15 PA0 PH0 PA1 PH1 PA4 VBAT PB0 PC2 PC1 PC3 PC0 PD4 PD3 PD5 PG2 PD6 PG3 PD7 PE2 PE3 PE4 GND PE5 PF1 PF2 PF0 PF8 PD1 PF9 PD0 PG1 PG0 GND PE1 PE6 PG9 PG15 PG12 PG10 NC PG13 PD9 PG11',
  CN12: 'PC9 PC8 PB8 PC6 PB9 PC5 VREFP 5V_USB_STLK GND PD8 PA5 PA12 PA6 PA11 PA7 PB12 PB6 PB11 PC7 GND PA9 PB2 PA8 PB1 PB10 PB15 PB4 PB14 PB5 PB13 PB3 AGND PA10 PC4 PA2 PF5 PA3 PF4 GND PE8 PD13 PF10 PD12 PE7 PD11 PD14 PE10 PD15 PE12 PF14 PE14 PE9 PE15 GND PE13 PE11 PF13 PF3 PF12 PF15 PG14 PF11 GND PE0 PD10 PG8 PG7 PG5 PG4 PG6',
};
const notes = {
  'CN7.2': 'I²C1 SCL', 'CN7.4': 'I²C1 SDA',
  'CN7.14': 'UM2407 표 18의 본문 PB5와 각주 PA7이 다릅니다. 이 지도에는 각주의 PA7을 표시합니다. SPI 동작 범위 밖입니다.',
  'CN9.1': 'ADC12_INP15', 'CN9.4': 'USART2 RX', 'CN9.6': 'USART2 TX',
  'CN9.9': '솔더 브리지에 따라 PC2 또는 PB9. 이 실습은 CN7 또는 CN12의 I²C를 사용합니다.',
  'CN9.11': '솔더 브리지에 따라 PF10 또는 PB8. 이 실습은 CN7 또는 CN12의 I²C를 사용합니다.',
  'CN9.14': 'CN10.25와 PE2 공유', 'CN10.25': 'CN9.14와 PE2 공유',
  'CN9.15': 'PE9 라우팅은 솔더 브리지에 따라 달라집니다.',
  'CN10.4': 'PE9 라우팅은 솔더 브리지에 따라 달라집니다.',
  'CN10.6': 'PE11 · 실습의 부저 출력', 'CN10.14': 'LPUART1 TX · 이 실습의 USART2와 다름',
  'CN10.16': 'LPUART1 RX · 이 실습의 USART2와 다름',
  'CN11.13': 'ST-LINK SWD 공유', 'CN11.15': 'ST-LINK SWD 공유',
  'CN11.43': 'USART2 RX',
  'CN11.69': 'USART3 RX · SB81 및 VCP 설정에 따름',
  'CN12.10': 'USART3 TX · SB82 및 VCP 설정에 따름',
  'CN12.3': 'I²C1 SCL', 'CN12.5': 'I²C1 SDA', 'CN12.37': 'ADC12_INP15',
};
export const HEADERS = Object.freeze(Object.fromEntries(Object.entries(headers).map(([header, values]) => [
  header, Object.freeze(values.split(' ').map((token, index) => {
    const [name, net = name] = token.split('/');
    const number = index + 1;
    const id = `${header}.${number}`;
    return Object.freeze({id, number, name, net, note: notes[id] ?? ''});
  })),
])));
export const PINS = Object.freeze(Object.fromEntries(Object.values(HEADERS).flat().map(pin => [pin.id, pin])));

const profileDependent = new Set(['CN9.9', 'CN9.11', 'CN9.15', 'CN10.4', 'CN11.69', 'CN12.10']);
export function isConnectablePad(pin) {
  return Boolean(pin && !profileDependent.has(pin.id) &&
    (['3V3','5V','GND'].includes(pin.net) || /^P[A-K]\d{1,2}$/.test(pin.net)));
}
