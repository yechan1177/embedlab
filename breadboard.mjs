export const terminalRows = 'abcdefghij';
export const terminalColumns = 30;
export const railRows = ['tp','tn','bp','bn'];
export const railColumns = 25;

export const holeId = (row,column) => 'bb.'+row+column;

export function readHole(id) {
  const match = /^bb\.([a-j]|[tb][pn])([1-9]\d?)$/.exec(id);
  if (!match) return null;
  const [,row,number] = match;
  const column = Number(number);
  const rail = row.length===2;
  if (column>(rail ? railColumns : terminalColumns)) return null;
  return {row,column,rail};
}

export function breadboardNode(id) {
  const hole = readHole(id);
  if (!hole) return '';
  if (hole.rail) return 'bbnet.'+hole.row;
  return 'bbnet.'+(hole.row<'f' ? 'upper' : 'lower')+hole.column;
}

export function holeLabel(id) {
  const {row,column,rail} = readHole(id);
  return rail ? (row[0]==='t'?'위쪽':'아래쪽')+' '+(row[1]==='p'?'+':'−')+' 레일 '+column : row.toUpperCase()+column;
}

export function footprint(kind, anchor, angle=0) {
  const hole = readHole(anchor);
  if (!hole || hole.rail) return null;
  const span=kind==='resistor'?3:1;
  const direction=((angle%360)+360)%360;
  const rows='abcde fghij';
  const row=rows[rows.indexOf(hole.row)+(direction===90?span:direction===270?-span:0)];
  const column=hole.column+(direction===0?span:direction===180?-span:0);
  if (!row||row===' '||column<1||column>terminalColumns) return null;
  return [anchor,holeId(row,column)];
}
