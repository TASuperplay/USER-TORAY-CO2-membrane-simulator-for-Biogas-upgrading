/* CONFIDENTIAL: engineering calculation constants. */
(function(g){'use strict';
const AREA={medium:3.1,large:150};
const K=[500,14,2,0.3].map(v=>v*1e-9);
const NM=101325/(8.314462618*273.15)/3600;
const total=a=>a[0]+a[1]+a[2]+a[3];
const vec=(a,b,scale=1)=>a.map((x,i)=>x+scale*b[i]);
function validate(p){
 const v=['flow','p1f','p1p','p2f','p2p','water','co2','o2','ch4','n1','n2'].map(x=>Number(p[x]));
 if(v.some(x=>!Number.isFinite(x)))throw Error('入力値が数値ではありません。');
 if(p.flow<=0||p.flow>1e7)throw Error('供給流量を確認してください。');
 if(!(p.p1f>p.p1p&&p.p2f>p.p2p&&p.p1p>=0&&p.p2p>=0))throw Error('各段の供給圧力は透過圧力より高くしてください。');
 const composition=[p.water,p.co2,p.o2,p.ch4];
 if(composition.some(x=>x<0||x>100)||Math.abs(total(composition)-100)>1e-6)throw Error('ガス組成の合計を100%にしてください。');
 if(!(p.n1>=0&&p.n2>=0&&Number.isInteger(p.n1)&&Number.isInteger(p.n2)&&p.n1<=5000&&p.n2<=5000))throw Error('本数は0～5000の整数にしてください。');
 if(!AREA[p.t1]||!AREA[p.t2])throw Error('サイズを選択してください。');
}
// Local crossflow: each element has a gas phase with composition set by its instantaneous flux.
// Scalar bisection solves sum_i K_i*pf*x_i/(S+K_i*pp)=1; S is total molar membrane flux.
function stage(feed,n,kind,pf,pp,mesh){
 const live=feed.slice(),per=[0,0,0,0], A=n*AREA[kind];
 if(A===0||total(live)<=0)return {ret:live,perm:per};
 const count=Math.min(900,Math.max(35,mesh||Math.ceil(A/7)));
 const da=A/count;
 for(let j=0;j<count;j++){
  let f=total(live);if(f<=1e-16)break;
  const x=live.map(z=>Math.max(0,z/f)),a=x.map((v,i)=>K[i]*pf*v),high=total(a);
  if(high<=1e-22)break;
  let lo=0,hi=high;
  for(let iter=0;iter<35;iter++){
    const mid=(lo+hi)/2;
    let z=0;for(let i=0;i<4;i++)z+=a[i]/(mid+K[i]*pp);
    if(z>1)lo=mid;else hi=mid;
  }
  const s=(lo+hi)/2;
  const d=Array(4);let frac=1;
  for(let i=0;i<4;i++){
   d[i]=(a[i]*s/(s+K[i]*pp))*da;
   if(d[i]>0)frac=Math.min(frac,0.65*live[i]/d[i]);
  }
  for(let i=0;i<4;i++){const q=Math.max(0,d[i]*frac);live[i]-=q;per[i]+=q;}
 }
 return {ret:live,perm:per};
}
function solve(p,mesh=0){
 validate(p);
 const fresh=[p.water,p.co2,p.o2,p.ch4].map(v=>v*p.flow*NM/100);
 let recycle=[0,0,0,0],s1,s2,conv=false,iter=0,err=Infinity;
 for(let k=0;k<150;k++){
  iter=k+1;
  s1=stage(vec(fresh,recycle),p.n1,p.t1,p.p1f*1e6,p.p1p*1e6,mesh);
  s2=stage(s1.ret,p.n2,p.t2,p.p2f*1e6,p.p2p*1e6,mesh);
  const next=s2.perm;
  err=total(next.map((v,i)=>Math.abs(v-recycle[i])))/(total(fresh)+1e-25);
  if(err<1e-9){recycle=next;conv=true;break;}
  const alpha=0.7;
  recycle=vec(recycle,next.map((v,i)=>v-recycle[i]),alpha);
  if(!Number.isFinite(total(recycle))||total(recycle)>1e5*total(fresh))break;
 }
 if(!conv)throw Error('リサイクル計算が収束しません。条件を変更してください。');
 // Recalculate once for internal balance (recycle difference below tolerance).
 s1=stage(vec(fresh,recycle),p.n1,p.t1,p.p1f*1e6,p.p1p*1e6,mesh);
 s2=stage(s1.ret,p.n2,p.t2,p.p2f*1e6,p.p2p*1e6,mesh);
 const prod=s2.ret,vent=s1.perm,wet=total(prod),dry=wet-prod[0];
 const residual=fresh.map((v,i)=>(v-vent[i]-prod[i])/NM);
 const maxResidual=Math.max(...residual.map(Math.abs));
 const wetPurity=wet>0 ? 100*prod[3]/wet : 0;
 const dryPurity=dry>0 ? 100*prod[3]/dry : 0;
 const recovery=fresh[3]>0 ? 100*prod[3]/fresh[3] : 0;
 return {n1:p.n1,n2:p.n2,t1:p.t1,t2:p.t2,wetPurity,dryPurity,recovery,wetFlow:wet/NM,dryFlow:dry/NM,water:prod[0]/NM,
 fresh:fresh.map(v=>v/NM),vent:vent.map(v=>v/NM),product:prod.map(v=>v/NM),recycle:s2.perm.map(v=>v/NM),maxResidual,iterations:iter,
 feasible:dryPurity>=Number(p.purityTarget)&&recovery>=Number(p.recoveryTarget),mesh:mesh||'auto'};
}
g.Membrane={solve,validate,AREA};
})(typeof self==='undefined'?globalThis:self);
