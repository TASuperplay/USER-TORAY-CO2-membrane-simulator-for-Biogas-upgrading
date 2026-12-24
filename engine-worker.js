importScripts('./model.js?v=17');
const model=MembraneModel;
self.onmessage=ev=>{
 const {action,p}=ev.data;
 try{
  if(action==='run'){self.postMessage({kind:'done',p,result:model.run(p),search:false});return;}
  if(action!=='search')return;
  const u1=model.units[p.size1],u2=model.units[p.size2];
  const m1=p.max*u1,m2=p.max*u2;
  const detailed=p.searchMode==='all';
  const grid=detailed?23:15, extras=detailed?320:120, rounds=detailed?12:8;
  const feasible=x=>x.dryPurity+1e-8>=p.targetPurity && x.recovery+1e-8>=p.targetRecovery;
  const obj=(a,b)=>a+b;
  let best=null,closest=null,fail=0,evaluated=0;
  const memo=new Map();
  function evaluate(a,b){
   a=Math.max(0.0001,Math.min(m1,a));b=Math.max(0.0001,Math.min(m2,b));
   const key=a.toPrecision(11)+','+b.toPrecision(11);if(memo.has(key))return memo.get(key);
   let x;try{x=model.runAreas(p,a,b);if(!x.converged||!Number.isFinite(x.dryPurity)||!Number.isFinite(x.recovery))throw Error('invalid');}
   catch(_){fail++;memo.set(key,null);return null;}
   evaluated++;
   const miss=Math.max(0,(p.targetPurity-x.dryPurity)/100)+Math.max(0,(p.targetRecovery-x.recovery)/100);
   const e={a,b,x,miss};memo.set(key,e);
   if(!closest||miss<closest.miss-1e-9||(Math.abs(miss-closest.miss)<1e-9&&obj(a,b)<obj(closest.a,closest.b)))closest=e;
   if(feasible(x)&&(!best||obj(a,b)<obj(best.a,best.b)))best=e;
   return e;
  }
  const points=[];
  for(let i=0;i<grid;i++)for(let j=0;j<grid;j++)points.push([m1*Math.max(.000001,i/(grid-1)),m2*Math.max(.000001,j/(grid-1))]);
  // Deterministic low-discrepancy sampling improves coverage of narrow feasible regions.
  for(let k=1;k<=extras;k++){
   const fract=x=>x-Math.floor(x);
   points.push([m1*fract(k*0.618033988749895),m2*fract(k*0.754877666246693)]);
  }
  const elite=[];
  let idx=0,phase='coarse',step=0,anchor=0;
  function rank(e){return e.miss*10000+(e.a/m1+e.b/m2)*0.2;}
  function ingest(e){if(!e)return;
   if(elite.some(v=>Math.abs(v.a-e.a)<1e-7&&Math.abs(v.b-e.b)<1e-7))return;
   elite.push(e);elite.sort((x,y)=>rank(x)-rank(y));if(elite.length>12)elite.length=12;
  }
  function refine(){
   const seed=elite[anchor%Math.max(1,elite.length)]||closest;
   if(!seed)return;
   const radius=Math.pow(.58,step+1), offsets=[-1,-.4,0,.4,1];
   for(const x of offsets)for(const y of offsets)ingest(evaluate(seed.a+x*m1*radius,seed.b+y*m2*radius));
   // Also explore around detected feasible solutions to reduce installed capacity.
   if(best){for(const f of [.97,.9,.8])ingest(evaluate(best.a*f,best.b));for(const f of [.97,.9,.8])ingest(evaluate(best.a,best.b*f));}
   anchor++;
   if(anchor>=8){anchor=0;step++;}
  }
  function finalize(){
   if(!best){let reason=evaluated===0?'計算が収束しません。':fail>evaluated*2?'計算未収束が多発しています。':'連続値探索範囲内で目標を満たす候補がありません。';
    self.postMessage({kind:'none',reason,evals:evaluated,fail,bestMetrics:closest?{dry:closest.x.dryPurity,recovery:closest.x.recovery}:null});return;}
   let n1=Math.max(1,Math.ceil(best.a/u1-1e-12)),n2=Math.max(1,Math.ceil(best.b/u2-1e-12));
   if(n1>p.max||n2>p.max){self.postMessage({kind:'none',reason:'換算本数が設定上限を超えました。'});return;}
   // Re-evaluate with the area implied by actual whole module counts, not with continuous areas.
   let installed=null;
   try{installed=model.run({...p,n1,n2});}catch(_){/* handled by neighborhood verification */}
   let improved=false;
   if(!installed||!feasible(installed)){
    let chosen=null;
    // nonmonotonic pressure/recycle responses: test a local integer neighborhood rather than assuming rounding preserves feasibility
    for(let i=Math.max(1,n1-2);i<=Math.min(p.max,n1+20);i++)for(let j=Math.max(1,n2-2);j<=Math.min(p.max,n2+20);j++){
     try{const x=model.run({...p,n1:i,n2:j});
      if(feasible(x)&&(!chosen||i*u1+j*u2<chosen.n1*u1+chosen.n2*u2))chosen={n1:i,n2:j,x};}
     catch(_){/* convergence failures not accepted */}
    }
    if(chosen){n1=chosen.n1;n2=chosen.n2;installed=chosen.x;improved=true;}
   }
   // If rounding does not preserve both targets, report it unambiguously.
   if(!installed){self.postMessage({kind:'none',reason:'本数換算後の計算が収束しません。',evals:evaluated});return;}
   self.postMessage({kind:'done',search:true,p:{...p,n1,n2},result:installed,evaluated,fail,
     continuousFeasible:true,installedFeasible:feasible(installed),adjusted:improved,mode:detailed?'detail':'standard',
     continuousMetrics:{dry:best.x.dryPurity,recovery:best.x.recovery}});
  }
  function tick(){try{
    if(phase==='coarse'){
     const end=Math.min(idx+10,points.length);for(;idx<end;idx++)ingest(evaluate(...points[idx]));
     if(idx===points.length)phase='refine';
    }else{
     for(let j=0;j<2&&step<rounds;j++)refine();
     if(step>=rounds){finalize();return;}
    }
    const done=phase==='coarse'?idx:points.length+step*8+anchor;
    self.postMessage({kind:'progress',done,total:points.length+rounds*8,best:best?{a:Math.ceil(best.a/u1),b:Math.ceil(best.b/u2)}:null});
    setTimeout(tick,0);
   }catch(e){self.postMessage({kind:'error',message:e.message});}}
  tick();
 }catch(e){self.postMessage({kind:'error',message:e.message});}
};
