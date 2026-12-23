// 計算用モデル：体積流量を同一標準状態で統一
const GAS=['H2O','CO2','O2','CH4'];
const AREAS={medium:3.1,large:150};
const PERM=[500,14,2,0.3]; // nmol/m2/s/Pa
const GAIN=3.6e-6*0.022414; // nmol -> Nm3/h
const sum=v=>v.reduce((a,b)=>a+b,0), sub=(a,b)=>a.map((x,i)=>x-b[i]), add=(a,b)=>a.map((x,i)=>x+b[i]);
function validate(p){
 for(const k of ['q','p1','v1','p2','v2','n1','n2','max','dryGoal','recGoal',...['h2o','co2','o2','ch4']])if(!Number.isFinite(+p[k]))throw Error('入力値を確認してください: '+k);
 if(p.q<=0||p.p1<=p.v1||p.p2<=p.v2||p.v1<=0||p.v2<=0)throw Error('流量・圧力の入力が不適切です');
 if(p.n1<1||p.n2<1||p.n1>500||p.n2>500||!Number.isInteger(p.n1)||!Number.isInteger(p.n2))throw Error('膜本数は各段1～500本の整数にしてください');
 if(p.max<1||p.max>500||!Number.isInteger(p.max))throw Error('探索上限は1～500本の整数にしてください');
 if(GAS.some((_,i)=>[p.h2o,p.co2,p.o2,p.ch4][i]<0)||Math.abs(p.h2o+p.co2+p.o2+p.ch4-100)>1e-6)throw Error('組成の合計を100%にしてください');
 if(!AREAS[p.s1]||!AREAS[p.s2])throw Error('モジュールサイズが不適切です');
}
function stage(feed,n,type,high,low){
 let r=feed.slice(), perm=[0,0,0,0], A=AREAS[type]*n, dt=A/32;
 for(let j=0;j<32;j++){
  let total=sum(r); if(total<1e-12)break;
  let y=r.map(x=>x/total), flux=y.map((x,i)=>Math.max(0,PERM[i]*(high*x-low*(perm[i]+1e-12)/(sum(perm)+1e-12))*1e6*GAIN*dt));
  // flux in Nm3/h from permeability; never remove more than available
  let scale=Math.min(1,...flux.map((f,i)=>f>0?0.90*r[i]/f:1));
  for(let i=0;i<4;i++){let moved=flux[i]*scale; r[i]-=moved;perm[i]+=moved;}
 }
 return {feed:feed.slice(),r,perm,res:sub(feed,add(r,perm))};
}
function compute(p){
 validate(p);
 let fresh=[p.h2o,p.co2,p.o2,p.ch4].map(v=>v*p.q/100);
 let recycle=[0,0,0,0],st1,st2,err=Infinity;
 for(let k=0;k<150;k++){
  st1=stage(add(fresh,recycle),p.n1,p.s1,p.p1,p.v1);
  st2=stage(st1.r,p.n2,p.s2,p.p2,p.v2);
  let next=st2.perm;err=Math.max(...sub(next,recycle).map(Math.abs));
  recycle=add(recycle,next).map(x=>x/2);
  if(err<1e-8)break;
 }
 st1=stage(add(fresh,recycle),p.n1,p.s1,p.p1,p.v1);
 st2=stage(st1.r,p.n2,p.s2,p.p2,p.v2);
 let product=st2.r,vent=st1.perm,wet=sum(product),dry=wet-product[0];
 return {fresh,recycle:st2.perm,s1:st1,s2:st2,overall:{feed:fresh,r:product,perm:vent,res:sub(fresh,add(product,vent))},wetPurity:wet?100*product[3]/wet:0,dryPurity:dry?100*product[3]/dry:0,recovery:fresh[3]?100*product[3]/fresh[3]:0,wetFlow:wet,dryFlow:dry,waterFlow:product[0],recycleError:err};
}
self.MembraneModel={GAS,compute,validate,sum};
