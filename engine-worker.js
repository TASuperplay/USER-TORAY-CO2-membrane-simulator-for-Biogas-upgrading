importScripts('./model.js');
self.onmessage=function(ev){
 const {type,p,max=60,mode='fast',id}=ev.data;
 try{
  if(type==='calc'){
   const r=Membrane.solve(p);
   self.postMessage({kind:'result',result:r,id});return;
  }
  if(type==='opt'){
   if(!Number.isInteger(max)||max<1||max>350)throw Error('最大本数は1～350を指定してください。');
   const base={...p},candidates=[];let checked=0,failed=0,best=null,earlyUnknown=false;
   let tested=new Set();
   const evalPair=(a,b)=>{
    if(a<0||b<0||a>max||b>max)return;
    const key=a+','+b;if(tested.has(key))return;tested.add(key);checked++;
    try{const r=Membrane.solve({...base,n1:a,n2:b});if(r.feasible&&(!best||a+b<best.n1+best.n2||((a+b===best.n1+best.n2)&&r.dryPurity>best.dryPurity)))best=r;}
    catch(e){failed++;earlyUnknown=true;}
   };
   if(mode==='exact'){
    // Exhaustive evaluation in ascending total units. Zero-unit candidates included.
    outer:for(let sum=0;sum<=2*max;sum++){
     for(let a=Math.max(0,sum-max);a<=Math.min(max,sum);a++)evalPair(a,sum-a);
     if(sum%3===0)self.postMessage({kind:'progress',checked,failed,now:sum,total:2*max,id});
     if(best)break outer;
    }
   }else{
    const step=Math.max(1,Math.floor(max/12));
    for(let a=0;a<=max;a+=step){for(let b=0;b<=max;b+=step)evalPair(a,b);
     self.postMessage({kind:'progress',checked,failed,now:a,total:max,id});}
    for(let a=Math.max(0,(best?best.n1:Math.round(max/2))-step);a<=Math.min(max,(best?best.n1:Math.round(max/2))+step);a++){
     for(let b=Math.max(0,(best?best.n2:Math.round(max/2))-step);b<=Math.min(max,(best?best.n2:Math.round(max/2))+step);b++)evalPair(a,b);
     if(a%5===0)self.postMessage({kind:'progress',checked,failed,now:a,total:max,id});
    }
   }
   let verified=null;
   if(best){
    try {verified=Membrane.solve({...base,n1:best.n1,n2:best.n2},600);}
    catch(e){failed++;earlyUnknown=true;}
   }
   self.postMessage({kind:'optimized',result:best,verified,checked,failed,
    scope:mode==='exact'?'指定範囲で総本数の昇順に探索':'粗探索と周辺探索（全域保証なし）',
    proof:mode==='exact'&&best!==null&&!earlyUnknown,id});
  }
 }catch(e){self.postMessage({kind:'error',message:e.message||String(e),id});}
};
