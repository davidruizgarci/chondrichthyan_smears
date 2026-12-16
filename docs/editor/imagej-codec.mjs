// ImageJ rectangle encoding and CSV output shared with the local editor.
export function encodeRectangleROI(box){
  const b=new Uint8Array(128),v=new DataView(b.buffer);b.set([73,111,117,116]);v.setUint16(4,228);v.setUint8(6,1);v.setUint16(8,Math.floor(box[1]));v.setUint16(10,Math.floor(box[0]));v.setUint16(12,Math.ceil(box[3]));v.setUint16(14,Math.ceil(box[2]));v.setFloat32(18,box[0]);v.setFloat32(22,box[1]);v.setFloat32(26,box[2]-box[0]);v.setFloat32(30,box[3]-box[1]);v.setUint16(50,128);v.setUint32(60,64);return b;
}

export function csv(rows,headers){return '\uFEFF'+[headers,...rows.map(r=>headers.map(k=>r[k]??''))].map(r=>r.map(v=>'"'+String(v).replaceAll('"','""')+'"').join(',')).join('\r\n');}
