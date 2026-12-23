/* 固定膜透過度: nmol/(m2 s Pa) をSIへ変換。画面には表示しない。 */
'use strict';
const PERM = new Float64Array([500,14,2,0.3].map(v=>v*1e-9));
const TO_MOLS=101325/(8.314462618*273.15)/3600;
function total(v){return v[0]+v[1]+v[2]+v[3];}
// 各段: 非透過側を膜面積方向に逐次積分、透過側は平均組成の自己無撞着近似。
function stage(feed,n,pf,pp,cells){
 if(n<=0)return {ret:feed.slice(),perm:new Float64Array(4)};
 const area=n*3.1,da=area/cells,yp=new Float64Array(4),ret=new Float64Array(4),per=new Float64Array(4);
 const fin=total(feed);if(!(fin>0))return {ret:feed.slice(),perm:per};
 for(let i=0;i<4;i++)yp[i]=feed[i]/fin;
 let err=1;
 for(let outer=0;outer<35;outer++){
  ret.set(feed);per.fill(0);
  for(let j=0;j<cells;j++){
   const f=total(ret);if(f<1e-15)break;
   const d=new Float64Array(4);let alpha=1;
   for(let i=0;i<4;i++){
    d[i]=Math.max(0,PERM[i]*(pf*ret[i]/f-pp*yp[i]))*da;
    if(d[i]>0)alpha=Math.min(alpha,0.4*ret[i]/d[i]);
   }
   for(let i=0;i<4;i++){const q=d[i]*alpha;ret[i]-=q;per[i]+=q;}
  }
  const q=total(per);if(q<1e-15)break;
  err=0;for(let i=0;i<4;i++){const yy=per[i]/q;err=Math.max(err,Math.abs(yy-yp[i]));yp[i]=0.45*yp[i]+0.55*yy;}
  if(err<2e-7)break;
 }
 return {ret,perm:per};
}
function solve(p,n1,n2,cells){
 const fresh=Float64Array.from(p.c,v=>v*p.flow*TO_MOLS/100);
 const rec=new Float64Array(4),feed=new Float64Array(4);let a,b,converged=false;
 for(let k=0;k<150;k++){
  for(let i=0;i<4;i++)feed[i]=fresh[i]+rec[i];
  a=stage(feed,n1,p.p1f*1e6,p.p1p*1e6,cells);b=stage(a.ret,n2,p.p2f*1e6,p.p2p*1e6,cells);
  let err=0;for(let i=0;i<4;i++)err+=Math.abs(rec[i]-b.perm[i]);
  if(err/(total(fresh)+total(b.perm)+1e-15)<2e-8){converged=true;break;}
  for(let i=0;i<4;i++)rec[i]=0.35*rec[i]+0.65*b.perm[i];
  if(total(rec)>total(fresh)*1e5)return null;
 }
 if(!converged)return null;
 for(let i=0;i<4;i++)feed[i]=fresh[i]+b.perm[i];
 a=stage(feed,n1,p.p1f*1e6,p.p1p*1e6,cells);b=stage(a.ret,n2,p.p2f*1e6,p.p2p*1e6,cells);
 const product=b.ret,wet=total(product),dry=wet-product[0];
 const wetPurity=wet>1e-13?product[p.target]/wet:0;
 // Dry は水を除く。対象成分が水自身の場合 Dry 純度は定義できない。
 const dryPurity=dry>1e-13&&p.target!==0?product[p.target]/dry:null;
 const recovery=fresh[p.target]>1e-13?product[p.target]/fresh[p.target]:null;
 let balance=0;for(let i=0;i<4;i++)balance=Math.max(balance,Math.abs(fresh[i]-a.perm[i]-product[i])/TO_MOLS);
 return {n1,n2,wetPurity,dryPurity,recovery,balance,feasible:dryPurity!==null&&recovery!==null&&dryPurity>=p.purity/100&&recovery>=p.recovery/100, streams:[Array.from(fresh),Array.from(feed),Array.from(a.perm),Array.from(a.ret),Array.from(b.perm),Array.from(product)]};
}
async function yieldUI(){await new Promise(resolve=>setTimeout(resolve,0));}
self.onmessage=async({data:msg})=>{
 const p=msg.p;try{
 if(msg.action==='single'){self.postMessage({kind:'single',result:solve(p,msg.n1,msg.n2,480)});return;}
 const max=p.max,full=msg.mode==='full',cache=new Map();let best=null,closest=null,checked=0,failed=0;
 // 収束済みの数値解について目的制約を判定する。粗い近似は「最適性」の証明に使わない。
 function score(r){if(!r||r.dryPurity===null||r.recovery===null)return -Infinity;return Math.min(r.dryPurity/(p.purity/100||1),r.recovery/(p.recovery/100||1));}
 function test(a,b,mesh=76){a=Math.round(a);b=Math.round(b);if(a<0||b<0||a>max||b>max)return null;const key=a+','+b;let r=cache.get(key);if(r!==undefined)return r;
  r=solve(p,a,b,mesh);checked++;if(!r)failed++;cache.set(key,r);
  if(r&&(!closest||score(r)>score(closest)))closest=r;
  if(r&&r.feasible&&(!best||r.n1+r.n2<best.n1+best.n2)){best=r;}
  return r;
 }
 const t0=performance.now();let lastUpdate=0;
 async function report(phase,percent){let now=performance.now();if(now-lastUpdate>100){self.postMessage({kind:'progress',phase,percent,checked,failed,rate:Math.round(checked/Math.max(.001,(now-t0)/1000)),best:best?best.n1+best.n2:null,closest:closest?closest.dryPurity*100:null});lastUpdate=now;await yieldUI();}}
 if(full){
  // すべての整数ペアを総本数増加順で評価。総本数が小さい順に走査しても、解の精密再評価が必須。
  const count=(max+1)*(max+1);let seen=0;let foundAt=null;let finelyConfirmed=null;
  for(let s=0;s<=2*max;s++){
   const lo=Math.max(0,s-max),hi=Math.min(max,s);
   for(let n1=lo;n1<=hi;n1++){
    const n2=s-n1, r=test(n1,n2,160);seen++;
    if(r&&r.feasible){let hiRes=solve(p,n1,n2,480);if(!hiRes){failed++;}else if(hiRes.feasible){finelyConfirmed=hiRes;foundAt=s;break;}}
    if(seen%15===0)await report('全整数組合せの列挙',100*seen/count);
   }
   if(foundAt!==null)break;
  }
  if(finelyConfirmed){const precise=solve(p,finelyConfirmed.n1,finelyConfirmed.n2,750);finelyConfirmed=precise&&precise.feasible?precise:null;}
  self.postMessage({kind:'done',mode:'full',best:finelyConfirmed,closest,checked,failed,globalCertified:false});return;
 }
 // 高速候補探索: 広域→有望集合周辺→精密再評価。厳密な大域最適化ではない。
 let vals=new Set([0,1,2,3,5,8,13,max]);for(let i=0;i<=28;i++){vals.add(Math.round(max*i/28));vals.add(Math.round(Math.exp(Math.log(max+1)*i/28)-1));}
 vals=[...vals].filter(v=>v>=0&&v<=max).sort((a,b)=>a-b);
 let pairs=[];for(const a of vals)for(const b of vals)pairs.push([a,b]);
 for(let k=0;k<pairs.length;k++){test(...pairs[k]);if(k%12===0)await report('広域探索',35*(k+1)/pairs.length);}
 let seeds=[...cache.values()].filter(Boolean).sort((a,b)=>score(b)-score(a));if(best)seeds.unshift(best);seeds=seeds.slice(0,12);
 const step=Math.max(1,Math.floor(max/80));let near=new Set();for(const r of seeds){for(let a=Math.max(0,r.n1-8*step);a<=Math.min(max,r.n1+8*step);a+=step)for(let b=Math.max(0,r.n2-8*step);b<=Math.min(max,r.n2+8*step);b+=step)near.add(a+','+b);}
 let v=[...near];for(let k=0;k<v.length;k++){test(...v[k].split(',').map(Number));if(k%12===0)await report('有望領域の探索',35+35*(k+1)/v.length);}
 seeds=[...cache.values()].filter(Boolean).sort((a,b)=>score(b)-score(a)).slice(0,7);if(best)seeds.unshift(best);
 near=new Set();for(const r of seeds){const radius=Math.max(8,Math.ceil(max/25));for(let a=Math.max(0,r.n1-radius);a<=Math.min(max,r.n1+radius);a++)for(let b=Math.max(0,r.n2-radius);b<=Math.min(max,r.n2+radius);b++)if(!best||a+b<=best.n1+best.n2+15)near.add(a+','+b);}
 v=[...near];for(let k=0;k<v.length;k++){test(...v[k].split(',').map(Number));if(k%12===0)await report('整数本数の精密探索',70+25*(k+1)/v.length);}
 let nearBest=null;
 if(best){ // 精密計算が制約を満たさない場合は達成と表示しない。
  const possibles=[...cache.values()].filter(r=>r&&r.feasible).sort((a,b)=>a.n1+a.n2-b.n1-b.n2).slice(0,25);
  for(const c of possibles){const accurate=solve(p,c.n1,c.n2,640);if(accurate&&accurate.feasible&&(!nearBest||c.n1+c.n2<nearBest.n1+nearBest.n2))nearBest=accurate;}
 }
 const reference=nearBest||closest;
 if(reference&&!nearBest){const accurate=solve(p,reference.n1,reference.n2,640);if(accurate)closest=accurate;}
 self.postMessage({kind:'done',mode:'fast',best:nearBest,closest,checked,failed,globalCertified:false});
 }catch(e){self.postMessage({kind:'error',message:String(e)});}
};