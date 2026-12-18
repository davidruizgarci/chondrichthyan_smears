export const GRID_SIZE=500;
export function* tiles(width,height){
  for(let row=0;row<Math.ceil(height/GRID_SIZE);row++)for(let col=0;col<Math.ceil(width/GRID_SIZE);col++){
    const x=col*GRID_SIZE,y=row*GRID_SIZE;
    yield {key:col+','+row,box:[x,y,Math.min(width,x+GRID_SIZE),Math.min(height,y+GRID_SIZE)]};
  }
}
export function intersects(a,b){return a[0]<b[2]&&a[2]>b[0]&&a[1]<b[3]&&a[3]>b[1];}
export function rect(a,b){return [Math.min(a[0],b[0]),Math.min(a[1],b[1]),Math.max(a[0],b[0]),Math.max(a[1],b[1])];}
export function invalidateTiles(field,boxes){
  if(!field.reviewGrid?.reviewed)return;
  for(const t of tiles(field.width,field.height))if(boxes.some(b=>intersects(b,t.box)))delete field.reviewGrid.reviewed[t.key];
}
export function backupStamp(date){
  const pad=n=>String(n).padStart(2,'0');
  return 'VersionAnterior_'+pad(date.getFullYear()%100)+pad(date.getMonth()+1)+pad(date.getDate())+pad(date.getHours())+pad(date.getMinutes());
}
