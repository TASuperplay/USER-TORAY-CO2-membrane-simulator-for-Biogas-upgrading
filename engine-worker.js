importScripts('./model.js?v=15');
const fmt=x=>Math.round(x*100)/100;
self.onmessage=e=>{
 const {action,p}=e.data;
 try{
  if(action==='run'){self.postMessage({kind:'done',result:MembraneModel.run(p),p});return;}
  if(action!=='search')return;
  const max=p.max,all=p.searchMode==='all';const seen=new Set(),list=[];
  function put(a,b){if(a<1||b<1||a>max||b>max)return;const k=a+':'+b;if(!seen.has(k)){seen.add(k);list.push([a,b]);}}
  if(all){for(let a=1;a<=max;a++)for(let b=1;b<=max;b++)put(a,b);}
  else{
   const step=Math.max(1,Math.floor(max/22));
   const grid=[];for(let k=1;k<=max;k+=step)grid.push(k);if(grid.at(-1)!==max)grid.push(max);
   for(const a of grid)for(const b of grid)put(a,b);
   // refine each of up to eight feasible points from coarse grid, done in second phase
  }
  let at=0,winning=null,coarseBest=[];
  function score(entry){return entry.a+entry.b;}
  function evalPair(a,b){let x;try{x=MembraneModel.run({...p,n1:a,n2:b});}catch(_){return;}
   if(x.dryPurity+1e-9>=p.targetPurity && x.recovery+1e-9>=p.targetRecovery){
    const entry={a,b,x};if(!winning||score(entry)<score(winning))winning=entry;
    if(!all){coarseBest.push(entry);coarseBest.sort((u,v)=>score(u)-score(v));coarseBest=coarseBest.slice(0,8);}
   }
  }
  function next(){const until=Math.min(at+12,list.length);for(;at<until;at++)evalPair(...list[at]);
   self.postMessage({kind:'progress',done:at,total:list.length,best:winning?{a:winning.a,b:winning.b}:null});
   if(at<list.length){setTimeout(next,0);return;}
   if(!all && !next.refined){next.refined=true;const old=list.length;
    for(const v of coarseBest){const step=Math.max(1,Math.floor(max/22));for(let a=Math.max(1,v.a-step);a<=Math.min(max,v.a+step);a++)for(let b=Math.max(1,v.b-step);b<=Math.min(max,v.b+step);b++)put(a,b);}
    if(list.length>old){setTimeout(next,0);return;}
   }
   if(winning){const pp={...p,n1:winning.a,n2:winning.b};self.postMessage({kind:'done',result:MembraneModel.run(pp),p:pp,search:true,exhaustive:all,evaluated:at});}
   else self.postMessage({kind:'none',exhaustive:all,evaluated:at});
  }next();
 }catch(err){self.postMessage({kind:'error',message:err.message||String(err)});}
};
