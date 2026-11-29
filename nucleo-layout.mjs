import {HEADERS, PINS} from './board-pinmap.mjs';

export const boardSize = {width: 700, height: 1334};
const pitch = 25.4;
const connectorOrigins = {
  CN8: [85.7, 390], CN7: [588.9, 296],
  CN9: [85.7, 630], CN10: [588.9, 567],
  CN11: [31.75, 317], CN12: [642.85, 317],
};
export const connectors = Object.entries(connectorOrigins).map(([name, [x, y]]) => ({
  name, x, y, rows: HEADERS[name].length / 2, pitch,
  style: ['CN11', 'CN12'].includes(name) ? 'morpho' : 'zio',
}));

export const physicalPads = connectors.flatMap(({name, x, y, style}) => HEADERS[name].map(pin => ({
  ...pin, style, x: x + (1 - pin.number % 2) * pitch,
  y: y + Math.floor((pin.number - 1) / 2) * pitch,
})));

export const practicePads = {
  'CN8.7': {label:'3V3', className:'supply-pad'},
  'CN8.11': {label:'GND', className:'ground-pad'},
  'CN10.6': {label:'D5 · PWM', className:'signal-pad'},
  'CN9.1': {label:'A0 · ADC', className:'input-pad'},
};

export function mountNucleo(overlay, makePad) {
  for (const header of connectors) {
    const housing = document.createElement('span');
    housing.className = 'pcb-header ' + header.style;
    housing.dataset.headerLabel = header.name;
    housing.setAttribute('aria-hidden', 'true');
    housing.style.cssText = `left:${(header.x-13)/7}%;top:${(header.y-13)/13.34}%;width:${(pitch+26)/7}%;height:${(header.rows*pitch+1)/13.34}%`;
    overlay.append(housing);
  }
  for (const pad of physicalPads) {
    const button = makePad(pad, practicePads[pad.id]);
    button.style.left = (pad.x / boardSize.width * 100) + '%';
    button.style.top = (pad.y / boardSize.height * 100) + '%';
    button.dataset.padStyle = pad.style;
    overlay.append(button);
  }
}

export function describePad(id) {
  const {name, net} = PINS[id];
  return name === net ? `${id} ${name}` : `${id} ${name} / ${net}`;
}
