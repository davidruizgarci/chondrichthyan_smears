// 0. Identify dark exterior connected to the image boundary on a coarse grid.
export function createFieldMask({data,width,height},{step=8,darkThreshold=60,rimMargin=8}={}){
  const columns=Math.ceil(width/step),rows=Math.ceil(height/step),size=columns*rows;
  const dark=new Uint8Array(size),outside=new Uint8Array(size),queue=new Int32Array(size);
  for(let y=0;y<rows;y++)for(let x=0;x<columns;x++){
    const px=Math.min(width-1,x*step+Math.floor(step/2)),py=Math.min(height-1,y*step+Math.floor(step/2)),i=4*(py*width+px);
    dark[y*columns+x]=(data[i]+data[i+1]+data[i+2])/3<darkThreshold?1:0;
  }

  // Flood only from image edges, keeping dark internal objects separate.
  let head=0,tail=0;
  const add=i=>{if(dark[i]&&!outside[i]){outside[i]=1;queue[tail++]=i;}};
  for(let x=0;x<columns;x++){add(x);add((rows-1)*columns+x);}
  for(let y=0;y<rows;y++){add(y*columns);add(y*columns+columns-1);}
  while(head<tail){const i=queue[head++],x=i%columns,y=Math.floor(i/columns);if(x>0)add(i-1);if(x+1<columns)add(i+1);if(y>0)add(i-columns);if(y+1<rows)add(i+columns);}

  // Approximate distance to exterior with forward/backward chamfer passes.
  const distance=new Float32Array(size);distance.fill(1e6);
  for(let i=0;i<size;i++)if(outside[i])distance[i]=0;
  for(let y=0;y<rows;y++)for(let x=0;x<columns;x++){const i=y*columns+x;if(x)distance[i]=Math.min(distance[i],distance[i-1]+1);if(y)distance[i]=Math.min(distance[i],distance[i-columns]+1);if(x&&y)distance[i]=Math.min(distance[i],distance[i-columns-1]+1.4142);}
  for(let y=rows-1;y>=0;y--)for(let x=columns-1;x>=0;x--){const i=y*columns+x;if(x+1<columns)distance[i]=Math.min(distance[i],distance[i+1]+1);if(y+1<rows)distance[i]=Math.min(distance[i],distance[i+columns]+1);if(x+1<columns&&y+1<rows)distance[i]=Math.min(distance[i],distance[i+columns+1]+1.4142);}
  const clearance=(x,y)=>x<0||y<0||x>=width||y>=height?0:distance[Math.floor(y/step)*columns+Math.floor(x/step)]*step;
  return {clearance,parameters:{step,darkThreshold,rimMargin},exteriorSamples:tail};
}

// 1. Experimental stain-aware, neighbour-constrained closed boundary search.
function searchBoundary({data,width,height},seed,{radius=120,rays=64,minRadius=12,minGradient=9,cls=0,neighbours=[],cytoplasm=false,fieldMask=null}={}){
  // Reject invalid geometry before accessing image pixels.
  if(!Number.isInteger(radius)||radius<24||radius>250)throw Error('Radio de búsqueda: 24–250 px');
  if(data.length!==width*height*4||!seed?.every(Number.isFinite))throw Error('Imagen o semilla inválida');
  const [sx,sy]=seed;
  const rgb=(x,y)=>{x=Math.round(x);y=Math.round(y);if(x<1||y<1||x>=width-1||y>=height-1)return null;const c=[0,0,0];for(let dy=-1;dy<=1;dy++)for(let dx=-1;dx<=1;dx++){const i=4*((y+dy)*width+x+dx);for(let j=0;j<3;j++)c[j]+=data[i+j]/9;}return c;};
  const grey=c=>c?(c[0]+c[1]+c[2])/3:0;
  const stained=c=>c&&c[0]-c[1]>15&&c[2]-c[1]>22;

  // Locate a nearby stained pixel; colour is a proxy and does not establish a nucleus.
  let nuclearSeed=null,bestDistance=Infinity;
  for(let dy=-30;dy<=30;dy+=2)for(let dx=-30;dx<=30;dx+=2){const distance=dx*dx+dy*dy;if(distance<bestDistance&&stained(rgb(sx+dx,sy+dy))){nuclearSeed=[Math.round(sx+dx),Math.round(sy+dy)];bestDistance=distance;}}

  // Flood the connected stain proxy while limiting spread towards neighbouring seeds.
  const nucleus=[],seen=new Set(),queue=nuclearSeed?[nuclearSeed]:[];
  for(let at=0;at<queue.length&&queue.length<20000;at++){
    const [x,y]=queue[at],key=x+','+y;if(seen.has(key))continue;seen.add(key);
    if(Math.hypot(x-sx,y-sy)>radius*.85||neighbours.some(p=>Math.hypot(x-p[0],y-p[1])+3<Math.hypot(x-sx,y-sy))||!stained(rgb(x,y)))continue;
    nucleus.push([x,y]);for(const [dx,dy]of [[2,0],[-2,0],[0,2],[0,-2]])queue.push([x+dx,y+dy]);
  }
  const nuclearRadius=Array(rays).fill(0);
  for(const [x,y]of nucleus){const a=(Math.atan2(y-sy,x-sx)+2*Math.PI)%(2*Math.PI),k=Math.round(a*rays/(2*Math.PI))%rays;nuclearRadius[k]=Math.max(nuclearRadius[k],Math.hypot(x-sx,y-sy));}

  // Score membrane-like dark ridges outside the connected nucleus, bounded by neighbours.
  const profiles=[],limits=[],evidence=[],fieldLimits=[],contactLimits=[];
  const nuclearEquivalentRadius=Math.sqrt(nucleus.length*4/Math.PI);
  const nuclearMargin=cytoplasm?Math.max(6,nuclearEquivalentRadius*(cls===0?.8:.35)):(cls===0?3:-4);

  // Compare local texture on either side of a candidate pale membrane.
  const texture=(x,y)=>{const values=[];for(let oy=-4;oy<=4;oy+=4)for(let ox=-4;ox<=4;ox+=4){const c=rgb(x+ox,y+oy);if(c)values.push(grey(c));}const mean=values.reduce((a,b)=>a+b,0)/(values.length||1);return Math.sqrt(values.reduce((sum,v)=>sum+(v-mean)**2,0)/(values.length||1));};
  for(let k=0;k<rays;k++){
    const angle=2*Math.PI*k/rays,dx=Math.cos(angle),dy=Math.sin(angle);
    let limit=radius-4;
    let fieldLimit=radius-4;
    if(fieldMask)for(let r=1;r<radius-4;r++){if(fieldMask.clearance(sx+r*dx,sy+r*dy)<=fieldMask.parameters.rimMargin||fieldMask.clearance(sx+(r+9)*dx,sy+(r+9)*dy)===0){fieldLimit=r;break;}}
    for(const p of neighbours){const nx=p[0]-sx,ny=p[1]-sy,projection=nx*dx+ny*dy;if(projection>0){const bisector=(nx*nx+ny*ny)/(2*projection);limit=Math.min(limit,bisector+8);}}
    contactLimits.push(limit);fieldLimits.push(fieldLimit);limit=Math.min(limit,fieldLimit);
    limits.push(limit);const profile=Array(radius).fill(-1e6),ev=Array(radius).fill(0);
    const lower=Math.min(limit-5,Math.max(minRadius,...[-2,-1,0,1,2].map(d=>nuclearRadius[(k+d+rays)%rays]+nuclearMargin)));
    for(let r=Math.ceil(lower);r<limit;r++){
      const inside=rgb(sx+(r-5)*dx,sy+(r-5)*dy),edge=rgb(sx+r*dx,sy+r*dy),outside=rgb(sx+(r+5)*dx,sy+(r+5)*dy);
      if(!inside||!edge||!outside)continue;
      const ridge=(grey(inside)+grey(outside))/2-grey(edge),rise=grey(outside)-grey(edge);
      ev[r]=Math.max(0,Math.min(ridge,rise));
      let outerEvidence=0;
      if(cytoplasm){
        const innerFar=rgb(sx+(r-9)*dx,sy+(r-9)*dy),outerFar=rgb(sx+(r+9)*dx,sy+(r+9)*dy);
        const broadRidge=(grey(innerFar)+grey(outerFar))/2-grey(edge);
        const textureDrop=texture(sx+(r-8)*dx,sy+(r-8)*dy)-texture(sx+(r+8)*dx,sy+(r+8)*dy);
        const backgroundTransition=outerFar&&innerFar?((outerFar[1]-outerFar[0])-(innerFar[1]-innerFar[0])):0;
        outerEvidence=.4*broadRidge+(cls===0?.65:.4)*Math.max(-12,Math.min(18,textureDrop))+(cls===1?.6:0)*backgroundTransition;
        ev[r]=Math.max(ev[r],outerEvidence);
      }
      // At a potential contact, test a dark ridge across the seed-to-seed direction.
      let contactRidge=0;
      const x=sx+r*dx,y=sy+r*dy;
      const nearest=neighbours.reduce((best,p)=>!best||Math.hypot(x-p[0],y-p[1])<Math.hypot(x-best[0],y-best[1])?p:best,null);
      if(nearest){
        const distance=Math.hypot(nearest[0]-sx,nearest[1]-sy),nx=(nearest[0]-sx)/distance,ny=(nearest[1]-sy)/distance;
        const otherDistance=Math.hypot(x-nearest[0],y-nearest[1]);
        if(otherDistance+4<r&&stained(edge))contactRidge-=35;
        if(Math.abs(otherDistance-r)<16){
          const left=rgb(x-5*nx,y-5*ny),right=rgb(x+5*nx,y+5*ny);
          if(left&&right)contactRidge+=.35*((grey(left)+grey(right))/2-grey(edge));
        }
      }
      profile[r]=ridge*.7+rise*.3+outerEvidence+contactRidge-(cytoplasm?(cls===1?-.12:0):.08)*r-(stained(edge)?20:0)-(stained(outside)?12:0);
    }
    profiles.push(profile);evidence.push(ev);
  }

  // Dynamic programming finds a closed, continuous path instead of independent spikes.
  let best=null;
  const starts=profiles[0].map((score,r)=>({score,r})).filter(c=>c.score>-1e5).sort((a,b)=>b.score-a.score).filter((c,i,a)=>a.slice(0,i).every(p=>Math.abs(p.r-c.r)>3)).slice(0,10);
  for(const start of starts){
    let previous=Array(radius).fill(-Infinity);previous[start.r]=profiles[0][start.r];const back=[];
    for(let k=1;k<rays;k++){
      const current=Array(radius).fill(-Infinity),parent=Array(radius).fill(-1);
      for(let r=1;r<radius;r++){if(profiles[k][r]<-1e5)continue;for(let q=Math.max(1,r-12);q<Math.min(radius,r+13);q++){const score=previous[q]+profiles[k][r]-.65*(r-q)**2;if(score>current[r]){current[r]=score;parent[r]=q;}}}
      back.push(parent);previous=current;
    }
    for(let r=1;r<radius;r++){
      const score=previous[r]-.65*(r-start.r)**2;if(!Number.isFinite(score)||best&&score<=best.score)continue;
      const radii=Array(rays);radii[rays-1]=r;for(let k=rays-1;k>0;k--)radii[k-1]=back[k-1][radii[k]];best={score,radii};
    }
  }

  // Keep failed/ambiguous proposals explicitly unreviewed and never substitute a template.
  const flags=['experimental_stain_neighbour_path','not_validated_segmentation'];
  if(!nucleus.length)flags.push('nucleus_not_resolved');
  const radii=best?.radii||[],contour=radii.map((r,k)=>[sx+r*Math.cos(2*Math.PI*k/rays),sy+r*Math.sin(2*Math.PI*k/rays)]);
  const contourArea=Math.abs(contour.reduce((sum,p,i)=>{const q=contour[(i+1)%contour.length];return sum+p[0]*q[1]-q[0]*p[1];},0))/2;
  const nuclearFraction=contourArea?nucleus.length*4/contourArea:0;
  if(cls===0&&nuclearFraction>.4)flags.push('possible_nuclear_boundary');
  const support=radii.filter((r,k)=>evidence[k][r]>=minGradient).length/rays;
  if(support<.6)flags.push('insufficient_edge_support');
  if(radii.some(r=>r>=radius*.9))flags.push('search_limit_reached');
  if(radii.some((r,k)=>r>=contactLimits[k]-3))flags.push('neighbour_constraint_active');
  const uncertainContacts=radii.map((r,k)=>({k,point:contour[k],reason:'weak_contact'})).filter(({k})=>radii[k]>=contactLimits[k]-5&&evidence[k][radii[k]]<12);
  if(uncertainContacts.length)flags.push('contact_unresolved');
  if(fieldLimits.some(r=>r<radius-4))flags.push('field_rim_nearby');
  const fieldTruncated=radii.some((r,k)=>fieldLimits[k]<radius-4&&r>=fieldLimits[k]-3);
  if(fieldTruncated)flags.push('field_boundary_unresolved');
  if(!radii.length)flags.push('no_closed_path');
  const usable=contour.length===rays&&support>=.6&&!flags.includes('search_limit_reached')&&!flags.includes('possible_nuclear_boundary')&&!flags.includes('field_boundary_unresolved');
  const box=usable?[Math.max(0,Math.floor(Math.min(...contour.map(p=>p[0])))),Math.max(0,Math.floor(Math.min(...contour.map(p=>p[1])))),Math.min(width,Math.ceil(Math.max(...contour.map(p=>p[0])))),Math.min(height,Math.ceil(Math.max(...contour.map(p=>p[1]))))]:null;
  return {algorithm:'stain-neighbour-closed-path/v2',parameters:{radius,rays,minRadius,minGradient,stainRG:15,stainBG:22,nuclearMargin,cls,neighbourMargin:8,continuityPenalty:.65,distancePenalty:cytoplasm?(cls===1?-.12:0):.08,minSupport:.6,maxRbcNuclearFraction:.4},seed:[...seed],neighbours,uncertainContacts,fieldLimits,nucleus,nuclearFraction,box,contour,edgeSupport:support,flags,status:'proposal_only'};
}

// 2. Use v2 only as a diagnostic to distinguish stain-dominant from pale candidates.
// This is a colour heuristic, not a biological subtype or a manual validation.
export function proposeBoundary(image,seed,options={}){
  const fieldMask=createFieldMask(image);
  const settings={...options,fieldMask};
  const initial=searchBoundary(image,seed,settings);
  const cls=options.cls??0,expanded=searchBoundary(image,seed,{...settings,cytoplasm:true});
  // An isolated outer rim can override an initial path captured by the nucleus.
  const isolatedOuterRim=expanded.box&&expanded.edgeSupport>=.85&&expanded.nuclearFraction<.6&&!expanded.flags.includes('neighbour_constraint_active');
  const cytoplasm=cls===0||initial.nuclearFraction<.6||Boolean(isolatedOuterRim);
  const result=cytoplasm?expanded:initial;
  result.algorithm='field-contact-aware-path/v4';
  result.parameters={...result.parameters,fieldMask:fieldMask.parameters,weakContactThreshold:12,contactRidgeWeight:.35,contactBand:16,foreignStainMargin:4,foreignStainPenalty:35,fieldChangeTolerance:8,cytoplasmMode:cytoplasm,stainDominantFraction:.6,isolatedRimSupport:.85,nuclearMarginFactor:cls===0?.8:.35,broadRidgeWeight:.4,textureDropWeight:cls===0?.65:.4,backgroundTransitionWeight:cls===1?.6:0,outwardWeight:cls===1?.12:0,textureDropClamp:[-12,18],farDistance:9,textureDistance:8};
  result.diagnostics={initialNuclearFraction:initial.nuclearFraction,initialBox:initial.box,developmentSetOnly:true,exteriorSamples:fieldMask.exteriorSamples};
  result.flags=result.flags.filter(f=>f!=='experimental_stain_neighbour_path');result.flags.push('experimental_cytoplasm_path');
  if(cytoplasm)result.flags.push('pale_cytoplasm_requires_review');
  // Diagnose paths that substantially change when the dark-field exclusion is applied.
  result.fieldUncertainSegments=[];
  if(result.flags.includes('field_rim_nearby')){
    const unconstrained=searchBoundary(image,seed,{...options,cytoplasm});
    for(let k=0;k<unconstrained.contour.length;k++){
      const p=unconstrained.contour[k],q=result.contour[k];
      if(fieldMask.clearance(...p)<=fieldMask.parameters.rimMargin+9&&(!q||Math.hypot(p[0]-q[0],p[1]-q[1])>8))result.fieldUncertainSegments.push({k,point:q||p,unconstrainedPoint:p,reason:'field_exclusion_changes_boundary'});
    }
    if(result.fieldUncertainSegments.length){result.flags.push('field_boundary_unresolved');result.candidateBox=result.box;result.box=null;}
  }
  return result;
}


