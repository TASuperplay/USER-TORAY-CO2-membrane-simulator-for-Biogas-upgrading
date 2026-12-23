// 研究用定常近似モデル。外部との収支を厳密に構成する。
const COMPONENTS=['H2O','CO2','O2','CH4'];
const MODULE_AREA={medium:3.1,large:150};
const PERMEANCE=[500,14,2,0.3]; // nmol / (m² s Pa)
const CONVERT=1e-9*3600*0.022414; // nmol-to-Nm³/h conversion
const sum=a=>a.reduce((x,y)=>x+y,0);
const vec=(a,b,scale=1)=>a.map((x,i)=>x+b[i]*scale);
function stage(feed,pressure,permp,area,steps=56){
  // Local permeate partial pressures and averaged permeate from fixed-point iteration.
  let feedTotal=sum(feed); if(feedTotal<=1e-16) return {ret:[0,0,0,0],perm:[0,0,0,0]};
  let y=feed.map(x=>x/feedTotal),permeate=[0,0,0,0],ret=feed.slice();
  for(let outer=0;outer<20;outer++){
    let r=feed.slice(),p=[0,0,0,0],da=area/steps;
    for(let j=0;j<steps;j++){
      const f=sum(r);if(f<=1e-14)break;
      const raw=r.map((n,i)=>Math.max(0,PERMEANCE[i]*CONVERT*da*(pressure*1e6*n/f-permp*1e6*y[i])));
      // Flux is bounded by molecule availability within segment.
      const transfer=raw.map((v,i)=>Math.min(v,r[i]*.65));
      r=r.map((v,i)=>Math.max(0,v-transfer[i]));p=vec(p,transfer);
    }
    let ps=sum(p);
    permeate=p;ret=r;
    if(ps<=1e-15)break;
    let candidate=p.map(v=>v/ps);
    const delta=Math.max(...candidate.map((v,i)=>Math.abs(v-y[i])));
    y=candidate.map((v,i)=>.5*v+.5*y[i]);
    if(delta<1e-9)break;
  }
  return {ret,perm:permeate};
}
function simulate(c,mesh=56){
 const fresh=[c.flow*c.water/100,c.flow*c.co2/100,c.flow*c.o2/100,c.flow*c.ch4/100];
 let recycle=[0,0,0,0],s1,s2,changed=Infinity,iterations=0;
 for(let j=0;j<220;j++){
   s1=stage(vec(fresh,recycle),c.p1,c.q1,c.count1*MODULE_AREA[c.size1],mesh);
   s2=stage(s1.ret,c.p2,c.q2,c.count2*MODULE_AREA[c.size2],mesh);
   let next=s2.perm;
   changed=Math.max(...next.map((v,i)=>Math.abs(v-recycle[i])));
   recycle=next.map((x,i)=>.55*x+.45*recycle[i]);iterations=j+1;
   if(changed<1e-7)break;
 }
 // Re-evaluate with the converged recycle for consistency.
 s1=stage(vec(fresh,recycle),c.p1,c.q1,c.count1*MODULE_AREA[c.size1],mesh);
 s2=stage(s1.ret,c.p2,c.q2,c.count2*MODULE_AREA[c.size2],mesh);
 const product=s2.ret,prodTotal=sum(product),dryTotal=prodTotal-product[0];
 const exp=vec(s1.perm,product),residual=Math.max(...exp.map((v,i)=>Math.abs(fresh[i]-v)));
 const recovery=fresh[3]>0?100*product[3]/fresh[3]:0;
 return {product,exhaust:s1.perm,wet:prodTotal?100*product[3]/prodTotal:0,dry:dryTotal?100*product[3]/dryTotal:0,recovery,wetflow:prodTotal,dryflow:dryTotal,waterflow:product[0],residual,iterations,converged:changed<1e-7};
}
function validate(c){
 if(!Number.isFinite(c.flow)||c.flow<=0||c.flow>100000)throw Error('供給流量を確認してください。');
 let vals=['water','co2','o2','ch4'].map(k=>c[k]);if(vals.some(v=>!Number.isFinite(v)||v<0||v>100)||Math.abs(sum(vals)-100)>1e-6)throw Error('供給組成の合計を100%にしてください。');
 for(let i of [1,2]){
   if(!(c['p'+i]>c['q'+i]&&c['q'+i]>0))throw Error('各段の供給圧力は透過側圧力より大きくしてください。');
   if(!Number.isSafeInteger(c['count'+i])||c['count'+i]<1||c['count'+i]>5000)throw Error('本数は1～5000の整数にしてください。');
   if(!MODULE_AREA[c['size'+i]])throw Error('モジュールサイズを選択してください。');
 }
 if(c.ch4===0)throw Error('CH₄を0%より大きく設定してください。');
}
self.onmessage=async({data:msg})=>{
  let {id,kind,c}=msg;
  try{
    validate(c);
    if(kind==='calc'){
      let result=simulate(c,72);self.postMessage({id,type:'result',result,counts:[c.count1,c.count2],evaluated:1,complete:true});return;
    }
    if(kind!=='opt')return;
    const max=msg.max,countMode=msg.countMode,purity=msg.purity,recovery=msg.recovery;
    let candidates=[];
    if(countMode==='full'){
      for(let n1=1;n1<=max;n1++)for(let n2=1;n2<=max;n2++)candidates.push([n1,n2]);
    }else{
      const step=Math.max(1,Math.floor(max/24));const v=new Set([1,max,c.count1,c.count2].filter(x=>x>=1&&x<=max));
      for(let n=1;n<=max;n+=step)v.add(n);
      const ns=[...v].sort((a,b)=>a-b);
      for(let n1 of ns)for(let n2 of ns)candidates.push([n1,n2]);
      // Refine around grid hits after first pass.
    }
    candidates.sort((a,b)=>(a[0]+a[1])-(b[0]+b[1]));
    let best=null,bestCounts=null,done=0,invalid=0;
    async function assess(n1,n2){
      try{
        const r=simulate({...c,count1:n1,count2:n2},32);done++;
        if(!r.converged){invalid++;return;}
        if(r.dry>=purity&&r.recovery>=recovery&&(!bestCounts||n1+n2<sum(bestCounts))){best=r;bestCounts=[n1,n2];}
      }catch(e){invalid++;done++;}
    }
    for(let k=0;k<candidates.length;k++){
      if(k%16===0){self.postMessage({id,type:'progress',done,total:candidates.length,invalid});await new Promise(r=>setTimeout(r,0));}
      const pair=candidates[k];if(bestCounts&&sum(pair)>=sum(bestCounts))break;
      await assess(...pair);
    }
    if(countMode==='fast'&&bestCounts){
      let [a,b]=bestCounts;
      for(let n1=Math.max(1,a-16);n1<=Math.min(max,a+16);n1++)for(let n2=Math.max(1,b-16);n2<=Math.min(max,b+16);n2++){
        if(n1+n2>=sum(bestCounts))continue;
        await assess(n1,n2);
      }
    }
    if(bestCounts){
     best=simulate({...c,count1:bestCounts[0],count2:bestCounts[1]},96);
     self.postMessage({id,type:'result',result:best,counts:bestCounts,evaluated:done,complete:countMode==='full'&&invalid===0,invalid});
    }else self.postMessage({id,type:'noresult',done,invalid});
  }catch(e){self.postMessage({id,type:'error',message:e.message||String(e)});}
};
