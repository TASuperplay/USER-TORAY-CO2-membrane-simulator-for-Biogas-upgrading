(()=>{
 const $=id=>document.getElementById(id), form=$('form');let running=false,stop=false,saved=null;
 const get=()=>Object.fromEntries(new FormData(form).entries());
 const fmt=x=>Number.isFinite(x)?Number(x).toFixed(5):'計算不能';
 const setStatus=t=>$('status').textContent=t;
 let worker,sequence=0,wait=new Map();
 function startWorker(){
   worker=new Worker('./engine-worker.js',{type:'module'});
   worker.onmessage=({data})=>{const q=wait.get(data.id);if(!q)return;wait.delete(data.id);data.error?q.reject(Error(data.error)):q.resolve(data.result)};
   worker.onerror=(e)=>{for(const x of wait.values())x.reject(Error('計算エンジンの実行エラー'));wait.clear();setStatus('計算エンジンの読み込みに失敗しました。HTTPSで開いてください。')};
 }
 startWorker();
 function api(route,data){return new Promise((resolve,reject)=>{let id=++sequence;wait.set(id,{resolve,reject});worker.postMessage({id,route,input:data});});}

 const locked=y=>{running=y;$('calc').disabled=y;$('opt').disabled=y;$('stop').disabled=!y;};
 function show(v,label='指定条件'){
  if(!v.ok){setStatus('計算失敗: '+v.reason);return;}
  saved=v;$('csv').disabled=false;$('results').hidden=false;
  const fields=[['条件',label],['第1段本数',v.n1],['第2段本数',v.n2],['CH₄純度（Wet）',fmt(v.purityWet)+' %'],['CH₄純度（Dry）',fmt(v.purityDry)+' %'],['CH₄回収率',fmt(v.recovery)+' %'],['製品流量（Wet）',fmt(v.productWet)+' Nm³/h'],['製品流量（Dry）',fmt(v.productDry)+' Nm³/h'],['製品H₂O',fmt(v.water)+' Nm³/h'],['最大外部収支残差',v.maxResidual.toExponential(3)+' Nm³/h']];
  $('metrics').replaceChildren(...fields.map(([k,x])=>{let e=document.createElement('div'),s=document.createElement('span'),b=document.createElement('b');s.textContent=k;b.textContent=x;e.append(s,b);return e;}));
  $('streams').replaceChildren(...['H₂O','CO₂','O₂','CH₄'].map((k,i)=>{let tr=document.createElement('tr');[k,fmt(v.vent[i]),fmt(v.product[i])].forEach(t=>{let td=document.createElement('td');td.textContent=t;tr.appendChild(td)});return tr;}));
 }
 $('calc').addEventListener('click',async()=>{if(!form.reportValidity())return;locked(true);try{setStatus('計算中…');let r=await api('evaluate',get());if(r.ok){show(r);setStatus('計算完了');}else setStatus(r.reason);}catch(e){setStatus('エラー: '+e.message);}finally{locked(false);}});
 $('stop').addEventListener('click',()=>{stop=true;setStatus('中断要求を受付けました。進行中の要求が戻り次第終了します。')});
 $('opt').addEventListener('click',async()=>{
  if(!form.reportValidity())return;
  let v=get(),limit=Number(v.maxN);if(!Number.isInteger(limit)||limit<0||limit>40){setStatus('探索上限は0～40本です');return;}
  const whole=(limit+1)**2;let done=0,failed=0,best=null,candidates=[],refined=null;stop=false;locked(true);saved=null;$('csv').disabled=true;
  try{
   for(let total=0;total<=2*limit&&!stop;total++){
    let pairs=[];for(let n1=0;n1<=limit;n1++){let n2=total-n1;if(n2>=0&&n2<=limit)pairs.push([n1,n2]);}
    for(let i=0;i<pairs.length&&!stop;i+=5){let subset=pairs.slice(i,i+5), b=await api('batch',{...v,pairs:subset});
      b.results.forEach(result=>{done++;if(!result.ok){failed++;return;}if(result.purityDry>=Number(v.purityTarget)&&result.recovery>=Number(v.recoveryTarget))candidates.push(result);});
      setStatus(`探索中: ${done} / ${whole} 条件、収束失敗 ${failed} 件`);
      if(candidates.length){candidates.sort((a,b)=>a.n1+a.n2-b.n1-b.n2);best=candidates[0];break;}
    }
    if(best)break;
   }
   if(best&&!stop){refined=await api('evaluate',{...v,n1:best.n1,n2:best.n2,segments:640});
     if(refined.ok&&refined.purityDry>=Number(v.purityTarget)&&refined.recovery>=Number(v.recoveryTarget)){
       show(refined,'予備探索で発見した条件');setStatus(`候補発見: ${best.n1} + ${best.n2} 本。探索 ${done}/${whole}、失敗 ${failed} 件。未評価または収束失敗の条件があれば大域最適性は未保証。`);
     }else{setStatus('予備候補が高精度再計算で基準未達または計算不能。探索を続ける必要があります。');}
   }else if(stop){setStatus(`ユーザーが中断しました (${done}/${whole} 条件)。`);}else{setStatus(`指定範囲で達成条件を確認できませんでした (${done}/${whole} 条件、失敗 ${failed} 件)。`)}
  }catch(e){setStatus('探索エラー: '+e.message)}finally{locked(false);}
 });
 $('csv').addEventListener('click',()=>{if(!saved)return;const r=saved;const lines=[['CONFIDENTIAL','膜2段分離計算'],['指標','値'],['第1段本数',r.n1],['第2段本数',r.n2],['Wet純度(%)',r.purityWet],['Dry純度(%)',r.purityDry],['CH4回収率(%)',r.recovery],['製品流量Wet(Nm3/h)',r.productWet],['製品流量Dry(Nm3/h)',r.productDry],['製品H2O(Nm3/h)',r.water],['最大収支残差(Nm3/h)',r.maxResidual]];let data='\ufeff'+lines.map(row=>row.join(',')).join('\r\n');let u=URL.createObjectURL(new Blob([data],{type:'text/csv;charset=utf-8'}));let a=document.createElement('a');a.href=u;a.download='confidential_membrane_results.csv';a.click();setTimeout(()=>URL.revokeObjectURL(u),1000);});
})();
