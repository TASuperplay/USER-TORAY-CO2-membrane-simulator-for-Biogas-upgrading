importScripts('./model.js');
let job=0;
self.onmessage=e=>{
 const {action,p,mode}=e.data;
 try{
  if(action==='run') {postMessage({kind:'result',result:MembraneModel.compute(p)});return;}
  if(action!=='search')return;
  MembraneModel.validate(p);
  // 高速探索は1～上限を粗探索し、候補周辺を精査。全組み合わせの最適性は保証しない。
  let step=mode==='all'?1:Math.max(1,Math.ceil(p.max/45));
  let nums=[];
  for(let n=1;n<=p.max;n+=step)nums.push(n);
  if(nums[nums.length-1]!==p.max)nums.push(p.max);
  let best=null, evaluated=0, total=nums.length**2;
  for(const n1 of nums)for(const n2 of nums){
   try{
    let r=MembraneModel.compute({...p,n1,n2});
    if(r.dryPurity>=p.dryGoal&&r.recovery>=p.recGoal&&(!best||n1+n2<best.n1+best.n2)){best={n1,n2,...r};}
   }catch{}
   evaluated++;
   if(evaluated%Math.max(1,Math.floor(total/100))===0)postMessage({kind:'progress',evaluated,total,best});
  }
  if(mode!=='all'&&best){
   let a=Math.max(1,best.n1-step*2),b=Math.min(p.max,best.n1+step*2),c=Math.max(1,best.n2-step*2),d=Math.min(p.max,best.n2+step*2);
   total+=(b-a+1)*(d-c+1);
   for(let n1=a;n1<=b;n1++)for(let n2=c;n2<=d;n2++){
    try{let r=MembraneModel.compute({...p,n1,n2});if(r.dryPurity>=p.dryGoal&&r.recovery>=p.recGoal&&(!best||n1+n2<best.n1+best.n2))best={n1,n2,...r};}catch{}
    evaluated++;if(evaluated%60===0)postMessage({kind:'progress',evaluated,total,best});
   }
  }
  postMessage({kind:'done',best,evaluated,total,method:mode});
 }catch(err){postMessage({kind:'error',message:String(err.message||err)});}
};
