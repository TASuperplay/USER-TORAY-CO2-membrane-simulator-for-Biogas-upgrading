/* 研究用近似モデル。外部の物性検証は未実施。 */
(function(g){'use strict';
const AREA={medium:3.1,large:150}, PERM=[500,14,2,0.3], FAC=0.022414e-9*3600;
const sum=a=>a.reduce((x,y)=>x+y,0);
const add=(a,b)=>a.map((v,i)=>v+b[i]);
const sub=(a,b)=>a.map((v,i)=>v-b[i]);
function stage(feed,area,high,low){
 const A=area/24;let ret=feed.slice(),per=[0,0,0,0];
 for(let seg=0;seg<24;seg++){
  const total=sum(ret);if(total<1e-14)break;
  // counter side partial pressure estimated self-consistently from current permeation
  let y=[0,0,0,0],d=[0,0,0,0];
  for(let it=0;it<9;it++){
   const flux=ret.map((x,i)=>Math.max(0,PERM[i]*Math.max(0,high*1e6*x/total-low*1e6*y[i])*A*FAC));
   const fraction=Math.min(1,0.995*total/(sum(flux)||Infinity));
   d=flux.map((v,i)=>Math.min(ret[i],v*fraction));
   const ds=sum(d); if(ds<=0)break;
   const z=d.map(v=>v/ds);y=y.map((v,i)=>0.5*v+0.5*z[i]);
  }
  ret=sub(ret,d);per=add(per,d);
 }
 return {feed:feed.slice(),ret,per};
}
function runAreas(p,area1,area2){
 const fresh=p.comp.map(v=>p.flow*v/100);let recycle=[0,0,0,0],one,two,converged=false;
 for(let it=0;it<250;it++){
  one=stage(add(fresh,recycle),area1,p.pf1,p.pp1);
  two=stage(one.ret,area2,p.pf2,p.pp2);
  const newR=two.per,delta=sum(newR.map((v,i)=>Math.abs(v-recycle[i])));
  recycle=recycle.map((v,i)=>0.5*v+0.5*newR[i]);
  if(delta<Math.max(1e-9,p.flow*1e-10)){converged=true;break;}
 }
 if(!converged)throw Error('リサイクル計算が収束しません。条件を見直してください。');
 one=stage(add(fresh,recycle),area1,p.pf1,p.pp1);
 two=stage(one.ret,area2,p.pf2,p.pp2);
 const product=two.ret,wet=sum(product),dry=wet-product[0];
 const wetPurity=wet>0?100*product[3]/wet:0,dryPurity=dry>0?100*product[3]/dry:0;
 const recovery=fresh[3]>0?100*product[3]/fresh[3]:0;
 const rows=[
  {name:'第1段',feed:one.feed,ret:one.ret,per:one.per},
  {name:'第2段',feed:two.feed,ret:two.ret,per:two.per},
  {name:'全系',feed:fresh,ret:product,per:one.per}
 ];
 for(const r of rows)r.error=r.feed.map((v,i)=>v-r.ret[i]-r.per[i]);
 const recycleError=sum(two.per.map((v,i)=>Math.abs(v-recycle[i])));
 return {wetPurity,dryPurity,recovery,wet,dry,water:product[0],rows,recycleError,converged};
}
function run(p){return runAreas(p,p.n1*AREA[p.size1],p.n2*AREA[p.size2]);}
g.MembraneModel={run,runAreas,units:AREA};
})(typeof self!=='undefined'?self:globalThis);
