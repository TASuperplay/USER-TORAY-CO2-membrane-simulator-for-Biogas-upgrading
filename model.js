/* CONFIDENTIAL — calculation core. Component order: H2O, CO2, O2, CH4. */
const G=['H2O','CO2','O2','CH4'];
const PERM=[500,14,2,0.3], MOD={medium:3.1,large:150};
const FACTOR=1e-9*0.022414*3600*1e6;
const sum=a=>a.reduce((s,x)=>s+x,0);
const add=(a,b)=>a.map((x,i)=>x+b[i]);
const sub=(a,b)=>a.map((x,i)=>x-b[i]);
function stage(feed,n,type,pf,pp,segments=200){
 if(!n)return {r:feed.slice(),p:[0,0,0,0]};
 const steps=Math.max(80,segments), da=n*MOD[type]/steps;
 let r=feed.slice(), p=[0,0,0,0];
 for(let j=0;j<steps;j++){
  let tot=sum(r); if(tot<1e-12)break;
  const y=r.map(x=>x/tot), ptotal=sum(p);
  const py=ptotal>1e-10?p.map(x=>x/ptotal):[0,0,0,0];
  // Cross-flow approximation: stage-average permeate pressure, limited by residual component flow.
  for(let i=0;i<4;i++){
   let flux=Math.max(0,PERM[i]*FACTOR*da*(pf*y[i]-pp*py[i]));
   let amount=Math.min(r[i],Math.max(0,flux));
   r[i]-=amount; p[i]+=amount;
  }
 }
 return {r,p};
}
function calculate(cfg,segments=200){
 const flow=+cfg.flow, comp=cfg.comp.map(Number);
 if(!Number.isFinite(flow)||flow<=0||comp.some(x=>!Number.isFinite(x)||x<0)||Math.abs(sum(comp)-100)>1e-5)throw Error('供給組成の合計は100%にしてください。');
 const n1=+cfg.n1,n2=+cfg.n2;
 if(![n1,n2].every(x=>Number.isInteger(x)&&x>=0&&x<=10000))throw Error('本数は0～10000の整数で指定してください。');
 if(!MOD[cfg.type1]||!MOD[cfg.type2])throw Error('膜モジュールのサイズを確認してください。');
 for(let t of [1,2]){let f=+cfg['pf'+t], p=+cfg['pp'+t];if(!Number.isFinite(f)||!Number.isFinite(p)||p<0||f<=p)throw Error('各段の供給圧力は透過圧力より大きくしてください。');}
 const fresh=comp.map(x=>flow*x/100);
 let recycle=[0,0,0,0], A,B,err=Infinity,iterations=0;
 for(let k=0;k<350;k++){
  const input1=add(fresh,recycle);
  A=stage(input1,n1,cfg.type1,+cfg.pf1,+cfg.pp1,segments);
  B=stage(A.r,n2,cfg.type2,+cfg.pf2,+cfg.pp2,segments);
  const newR=B.p;
  err=Math.max(...sub(newR,recycle).map(Math.abs));iterations=k+1;
  recycle=recycle.map((x,i)=>x*0.55+newR[i]*0.45);
  if(err<1e-8)break;
 }
 if(err>=1e-8)throw Error('リサイクル計算が収束しません。膜本数・圧力条件を確認してください。');
 // Re-evaluate with the converged recycle, derive all streams from the same final forward pass.
 const s1in=add(fresh,recycle); A=stage(s1in,n1,cfg.type1,+cfg.pf1,+cfg.pp1,segments);B=stage(A.r,n2,cfg.type2,+cfg.pf2,+cfg.pp2,segments);
 const product=B.r, exhaust=A.p, recycleFinal=B.p;
 const stage1={feed:s1in,retentate:A.r,permeate:A.p},stage2={feed:A.r,retentate:B.r,permeate:B.p};
 function balance(s){const residual=sub(s.feed,add(s.retentate,s.permeate));return {...s,residual,total:{feed:sum(s.feed),retentate:sum(s.retentate),permeate:sum(s.permeate),residual:sum(residual)}};}
 const overallResidual=sub(fresh,add(exhaust,product));
 const dry=sum(product)-product[0],wet=sum(product);
 return {stage1:balance(stage1),stage2:balance(stage2),external:balance({feed:fresh,retentate:product,permeate:exhaust}),
  product,exhaust,recycle:recycleFinal,
  wet:wet>0?100*product[3]/wet:0,dry:dry>0?100*product[3]/dry:0,recovery:fresh[3]>0?100*product[3]/fresh[3]:0,
  wetFlow:wet,dryFlow:dry,iterations,maxResidual:Math.max(...overallResidual.map(Math.abs)),loopResidual:Math.max(...sub(recycleFinal,recycle).map(Math.abs)), n1,n2};
}
