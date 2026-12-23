// 非公開計算定数: このソースは静的配信フォルダーには置かない。
const AREA = {medium:3.1,large:150};
const PERM=[500,14,2,0.3].map(v=>v*1e-9);
const NM=101325/(8.314462618*273.15)/3600;
const sum=a=>a.reduce((s,v)=>s+v,0);
const positive=a=>a.map(v=>Math.max(0,v));
export function validate(v){
  const f=Number(v.flow), fractions=[v.h2o,v.co2,v.o2,v.ch4].map(Number);
  const nums=['feed1','perm1','feed2','perm2','n1','n2','maxN','purityTarget','recoveryTarget'].map(k=>Number(v[k]));
  if(!(f>0&&f<=1e6&&fractions.every(x=>Number.isFinite(x)&&x>=0&&x<=100)&&Math.abs(sum(fractions)-100)<1e-6)) throw Error('組成合計を100%にして、正の供給流量を指定してください。');
  if(nums.some(x=>!Number.isFinite(x))) throw Error('圧力・本数を確認してください。');
  if(!(['medium','large'].includes(v.size1)&&['medium','large'].includes(v.size2)))throw Error('形式を選択してください。');
  if(!(v.feed1>v.perm1&&v.feed2>v.perm2&&v.perm1>=0&&v.perm2>=0&&v.feed1<=10&&v.feed2<=10)) throw Error('各段の圧力は供給側>透過側、0〜10 MPaAとして指定してください。');
  if(![v.n1,v.n2,v.maxN].every(n=>Number.isInteger(Number(n))&&n>=0&&n<=2000))throw Error('本数は0～2000の整数を選択してください。');
  if(!(v.purityTarget>=0&&v.purityTarget<=100&&v.recoveryTarget>=0&&v.recoveryTarget<=100)) throw Error('目標値は0〜100%です。');
  return {flow:f,fractions, size1:v.size1,size2:v.size2,n1:Number(v.n1),n2:Number(v.n2),maxN:Number(v.maxN),feed1:Number(v.feed1)*1e6,perm1:Number(v.perm1)*1e6,feed2:Number(v.feed2)*1e6,perm2:Number(v.perm2)*1e6,purityTarget:Number(v.purityTarget),recoveryTarget:Number(v.recoveryTarget)};
}
function stage(feed,number,area,pf,pp,seg){
  if(!number)return {ret:feed.slice(),perm:[0,0,0,0],converged:true};
  let yp=feed.map(x=>x/(sum(feed)||1)), ret=feed.slice(),perm=[0,0,0,0],last=1;
  const dA=number*area/seg;
  for(let it=0;it<90;it++){
    ret=feed.slice();perm=[0,0,0,0];
    for(let j=0;j<seg;j++){
      let ft=sum(ret);if(ft<1e-20)break;
      let d=ret.map((x,i)=>Math.max(0,PERM[i]*(pf*x/ft-pp*yp[i])*dA));
      let scale=1;
      for(let i=0;i<4;i++)if(d[i]>0)scale=Math.min(scale,0.35*ret[i]/d[i]);
      for(let i=0;i<4;i++){let t=d[i]*scale;ret[i]-=t;perm[i]+=t;}
    }
    const ps=sum(perm);if(ps<1e-20)return {ret,perm,converged:true};
    let next=perm.map(x=>x/ps);
    last=Math.max(...next.map((x,i)=>Math.abs(x-yp[i])));
    yp=yp.map((x,i)=>0.25*x+0.75*next[i]);
    if(last<2e-9) return {ret,perm,converged:true};
  }
  return {ret,perm,converged:false,reason:'膜段の透過組成が収束しません'};
}
export function calculate(v,n1=v.n1,n2=v.n2,seg=180){
 let fresh=v.fractions.map(x=>x*v.flow/100*NM),recycle=[0,0,0,0];
 let a,b,err=Infinity,steps=0;
 for(let it=0;it<150;it++){
   const f=fresh.map((x,i)=>x+recycle[i]);
   a=stage(f,n1,AREA[v.size1],v.feed1,v.perm1,seg);if(!a.converged)return {ok:false,reason:a.reason};
   b=stage(a.ret,n2,AREA[v.size2],v.feed2,v.perm2,seg);if(!b.converged)return {ok:false,reason:b.reason};
   err=sum(b.perm.map((x,i)=>Math.abs(x-recycle[i])))/(sum(fresh)+1e-20);
   steps=it+1;
   if(err<2e-9){recycle=b.perm;break;}
   recycle=recycle.map((x,i)=>0.42*x+0.58*b.perm[i]);
   if(sum(recycle)>sum(fresh)*1e5)break;
 }
 if(err>=2e-9)return {ok:false,reason:'リサイクル収束失敗'};
 const ff=fresh.map((x,i)=>x+recycle[i]);
 a=stage(ff,n1,AREA[v.size1],v.feed1,v.perm1,seg);
 b=stage(a.ret,n2,AREA[v.size2],v.feed2,v.perm2,seg);
 if(!a.converged||!b.converged)return {ok:false,reason:'最終反復失敗'};
 const product=b.ret.map(x=>x/NM),vent=a.perm.map(x=>x/NM),prod=sum(product),dry=prod-product[0];
 let residual=fresh.map((x,i)=>x/NM-vent[i]-product[i]);
 let purityWet=prod>0?100*product[3]/prod:0, purityDry=dry>0?100*product[3]/dry:0;
 return {ok:true,n1,n2,purityWet,purityDry,recovery:fresh[3]>0?100*product[3]/(fresh[3]/NM):0,productWet:prod,productDry:dry,water:product[0],product,vent,maxResidual:Math.max(...residual.map(Math.abs)),iterations:steps};
}
