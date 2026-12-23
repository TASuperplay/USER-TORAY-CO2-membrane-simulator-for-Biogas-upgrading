importScripts('./model.js');
onmessage=e=>{
 const {action,cfg,max,step,purity,recovery}=e.data;
 try{
  if(action==='run'){postMessage({kind:'result',result:calculate(cfg,300),cfg});return;}
  if(action==='opt'){
   const vals=[];for(let n=1;n<=max;n+=step)vals.push(n);
   const candidates=[];for(const n1 of vals)for(const n2 of vals)candidates.push([n1,n2]);
   candidates.sort((a,b)=>a[0]+a[1]-b[0]-b[1]);
   let best=null,checked=0,fail=0;
   for(const [n1,n2] of candidates){
    if(best && n1+n2>best.n1+best.n2)break;
    try{const r=calculate({...cfg,n1,n2},120);if(r.dry>=purity && r.recovery>=recovery){best={...r,n1,n2};break;}}catch(ex){fail++;}
    checked++;if(checked%8===0)postMessage({kind:'progress',checked,total:candidates.length,fail});
   }
   if(best){let r=calculate({...cfg,n1:best.n1,n2:best.n2},300);postMessage({kind:'result',result:r,cfg:{...cfg,n1:best.n1,n2:best.n2},optimization:true,checked,fail});}
   else postMessage({kind:'none',checked,fail,total:candidates.length});
  }
 }catch(err){postMessage({kind:'error',message:err.message||String(err)});}
};