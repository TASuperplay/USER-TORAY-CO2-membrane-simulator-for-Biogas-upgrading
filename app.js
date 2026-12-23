(()=>{'use strict';
const $=id=>document.getElementById(id);
const size=v=>v==='large'?'大型':'中型';
const num=(id)=>{const node=$(id),s=node.value.trim();if(s==='')throw Error(node.closest('label')?.textContent.trim()+'を入力してください。');const v=Number(s);if(!Number.isFinite(v))throw Error('数値を確認してください。');return v;};
let job=null,jobId=0,last=null,latestP=null;
function params(){
 const p={};for(const k of ['flow','water','co2','o2','ch4','p1f','p1p','p2f','p2p','n1','n2','purityTarget','recoveryTarget'])p[k]=num(k);
 p.t1=$('t1').value;p.t2=$('t2').value;
 if([p.purityTarget,p.recoveryTarget].some(x=>x<0||x>100))throw Error('目標値は0～100%で入力してください。');
 if(p.n1<0||p.n2<0||!Number.isInteger(p.n1)||!Number.isInteger(p.n2)||p.n1>5000||p.n2>5000)throw Error('各段の本数は0～5000の整数で指定してください。');
 if(!(p.p1f>p.p1p&&p.p2f>p.p2p&&p.p1p>=0&&p.p2p>=0))throw Error('供給側圧力を透過側より高く設定してください。');
 if(p.flow<=0||p.flow>1e7)throw Error('供給流量を確認してください。');
 if([p.water,p.co2,p.o2,p.ch4].some(x=>x<0||x>100)||Math.abs(p.water+p.co2+p.o2+p.ch4-100)>1e-6)throw Error('組成の合計を100%にしてください。');
 return p;
}
const fmt=(v,d=5)=>Number.isFinite(v)?v.toFixed(d):'—';
function setStatus(t){$('status').textContent=t;}
function busy(on){$('calc').disabled=on;$('opt').disabled=on;$('cancel').disabled=!on;}
function stop(message='計算を中止しました。'){if(job){job.terminate();job=null;}jobId++;busy(false);if(message)setStatus(message);}
function show(r,p,note=''){
 last=r;latestP=p;$('results').hidden=false;$('csv').disabled=false;
 const labels=[['CH₄純度（Wet）',fmt(r.wetPurity)+' %'],['CH₄純度（Dry）',fmt(r.dryPurity)+' %'],['CH₄回収率',fmt(r.recovery)+' %'],['製品流量（Wet）',fmt(r.wetFlow,4)+' Nm³/h'],['製品流量（Dry）',fmt(r.dryFlow,4)+' Nm³/h'],['製品H₂O',fmt(r.water,5)+' Nm³/h']];
 $('metrics').replaceChildren(...labels.map(([a,b])=>{const c=document.createElement('div');c.className='card';const t=document.createElement('span');t.textContent=a;const d=document.createElement('strong');d.className='value';d.textContent=b;c.append(t,d);return c;}));
 const names=['H₂O','CO₂','O₂','CH₄'];$('rows').replaceChildren(...names.map((name,i)=>{
  const tr=document.createElement('tr');for(const data of [name,fmt(r.fresh[i],5),fmt(r.vent[i],5),fmt(r.product[i],5)]){const td=document.createElement('td');td.textContent=data;tr.appendChild(td);}return tr;
 }));
 $('balance').textContent='物質収支の最大残差：'+fmt(r.maxResidual,8)+' Nm³/h ／ リサイクル収束：'+r.iterations+'回';
 $('caveat').textContent=(r.feasible?'設定した目標条件：達成':'設定した目標条件：未達')+(note?' ／ '+note:'');
}
function start(type){
 let p,max,mode;
 try{p=params();max=num('max');mode=$('mode').value;if(type==='opt'&&(!Number.isInteger(max)||max<1||max>350))throw Error('探索上限は1～350の整数にしてください。');}
 catch(e){setStatus('入力エラー：'+e.message);return;}
 stop('');last=null;latestP=null;$('csv').disabled=true;$('results').hidden=true;
 const id=jobId;busy(true);setStatus(type==='calc'?'計算中…':'本数を探索中…（最大本数を大きくすると時間がかかります）');
 try{
  job=new Worker('./engine-worker.js');
  job.onerror=(evt)=>{if(id!==jobId)return;stop('計算エンジンの読み込みに失敗しました。ページを再読み込みしてください。');console.error(evt);};
  job.onmessage=({data:d})=>{
   if(d.id!==jobId)return;
   if(d.kind==='progress'){setStatus('探索中：'+d.checked+'条件評価（計算エラー '+d.failed+'件）');return;}
   stop('');
   if(d.kind==='error'){setStatus('計算エラー：'+d.message);return;}
   if(d.kind==='result'){show(d.result,p);setStatus('計算が完了しました。');return;}
   if(d.kind==='optimized'){
    if(!d.result){setStatus('探索終了：この範囲で達成条件が見つかりませんでした。評価 '+d.checked+'件、計算不成立 '+d.failed+'件。');return;}
    const r=d.result;$('n1').value=r.n1;$('n2').value=r.n2;
    show(r,{...p,n1:r.n1,n2:r.n2},'探索方式：'+d.scope+(d.proof?'（計算失敗なし）':''));
    let message='候補を発見：第1段 '+r.n1+'本／第2段 '+r.n2+'本、評価 '+d.checked+'件。';
    if(d.verified){
      const a=Math.abs(d.verified.dryPurity-r.dryPurity),b=Math.abs(d.verified.recovery-r.recovery);
      if(a>0.05||b>0.05)message+=' 分割数を変えると結果に差があるため精密確認が必要です。';
    }else message+=' 精密再計算は確認できませんでした。';
    if(d.failed)message+=' 計算不成立 '+d.failed+'件。';
    setStatus(message);
   }
  };
  job.postMessage({type,p,max,mode,id});
 }catch(e){stop('計算エンジンを起動できません：'+e.message);}
}
function exportCSV(){if(!last||!latestP)return;const r=last,p=latestP;
 const lines=[['CONFIDENTIAL'],['項目','値'],['第1段 サイズ',size(p.t1)],['第1段 本数',p.n1],['第2段 サイズ',size(p.t2)],['第2段 本数',p.n2],['CH4 Wet純度 (%)',r.wetPurity],['CH4 Dry純度 (%)',r.dryPurity],['CH4 回収率 (%)',r.recovery],['製品 Wet流量 (Nm3/h)',r.wetFlow],['製品 Dry流量 (Nm3/h)',r.dryFlow],['製品水分 (Nm3/h)',r.water],['最大物質収支残差 (Nm3/h)',r.maxResidual],[],['成分','新規供給 (Nm3/h)','第1段排気 (Nm3/h)','製品 (Nm3/h)']];
 ['H2O','CO2','O2','CH4'].forEach((name,i)=>lines.push([name,r.fresh[i],r.vent[i],r.product[i]]));
 lines.push([],['CONFIDENTIAL']);
 const csv='\ufeff'+lines.map(row=>row.map(val=>'"'+String(val??'').replaceAll('"','""')+'"').join(',')).join('\r\n');
 const url=URL.createObjectURL(new Blob([csv],{type:'text/csv;charset=utf-8;'}));
 const a=document.createElement('a');a.href=url;a.download='membrane_result_confidential.csv';document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),3000);
}
$('calc').addEventListener('click',()=>start('calc'));
$('opt').addEventListener('click',()=>start('opt'));
$('cancel').addEventListener('click',()=>stop());
$('csv').addEventListener('click',exportCSV);
$('controls').addEventListener('submit',e=>e.preventDefault());
if('serviceWorker' in navigator){navigator.serviceWorker.getRegistrations().then(list=>list.forEach(reg=>reg.unregister())).catch(()=>{});}
})();
