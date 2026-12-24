(()=>{'use strict';const $=id=>document.getElementById(id);let worker=null,last=null,lastP=null;
const names=['H₂O','CO₂','O₂','CH₄'],f=x=>Number.isFinite(x)?x.toFixed(6):'—';
function numeric(id){const s=$(id).value;if(!s.trim())throw Error(id+'を入力してください。');const v=Number(s);if(!Number.isFinite(v))throw Error(id+'の数値が不正です。');return v;}
function integer(id,max=500){let x=numeric(id);if(!Number.isInteger(x)||x<1||x>max)throw Error(id+'は1～'+max+'の整数を入力してください。');return x;}
function read(){const p={flow:numeric('flow'),comp:['h2o','co2','o2','ch4'].map(numeric),n1:integer('n1'),n2:integer('n2'),max:integer('max'),size1:$('size1').value,size2:$('size2').value,pf1:numeric('pf1'),pp1:numeric('pp1'),pf2:numeric('pf2'),pp2:numeric('pp2'),searchMode:$('searchMode').value,targetPurity:numeric('targetPurity'),targetRecovery:numeric('targetRecovery')};
 if(p.flow<=0||p.flow>1e7)throw Error('供給流量は0より大きく、10,000,000以下にしてください。');
 if(p.comp.some(x=>x<0||x>100)||Math.abs(p.comp.reduce((a,b)=>a+b,0)-100)>1e-6)throw Error('成分の合計を100%としてください。');
 for(const k of ['pf1','pp1','pf2','pp2'])if(p[k]<=0||p[k]>20)throw Error('圧力は0より大きく20 MPaA以下にしてください。');
 if(p.pf1<=p.pp1||p.pf2<=p.pp2)throw Error('各段の供給側圧力は透過側圧力より高くしてください。');
 if([p.targetPurity,p.targetRecovery].some(x=>x<0||x>100))throw Error('目標値は0～100%で指定してください。');return p;}
function status(msg){$('status').textContent=msg;}
function busy(on){$('run').disabled=on;$('search').disabled=on;$('stop').disabled=!on;}
function stop(){if(worker){worker.terminate();worker=null;busy(false);status('計算を中止しました。');}}
function start(action){let p;try{p=read();}catch(e){status('入力エラー: '+e.message);return;}
 if(worker)stop();busy(true);$('progress').value=0;status(action==='run'?'計算中…':'探索中…');
 try{worker=new Worker('./engine-worker.js?v=17');}catch(e){busy(false);status('計算の開始に失敗しました: '+e.message);return;}
 let w=worker;
 w.onerror=e=>{if(worker===w){status('計算エラー: '+e.message);end();}};
 w.onmessage=e=>{if(worker!==w)return;const m=e.data;
  if(m.kind==='progress'){$('progress').value=100*m.done/Math.max(1,m.total);status('探索中 '+m.done.toLocaleString()+' / '+m.total.toLocaleString()+' 件'+(m.best?'｜候補 第1段 '+m.best.a+'本、第2段 '+m.best.b+'本':''));return;}
  if(m.kind==='done'){$('progress').value=100;last=m.result;lastP=m.p;
   $('n1').value=m.p.n1;$('n2').value=m.p.n2;show(m.result);
   const achieved=m.result.dryPurity+1e-8>=m.p.targetPurity && m.result.recovery+1e-8>=m.p.targetRecovery;
   status(m.search?('連続値探索後に本数換算し、換算本数による再計算を完了｜第1段 '+m.p.n1+'本・第2段 '+m.p.n2+'本｜'+(achieved?'最終結果：目標達成':'最終結果：目標未達成')+'｜評価 '+m.evaluated+' 件'+(m.adjusted?'（換算後に本数微調整）':'')): '計算完了（指定した本数で計算）');end();return;}
  if(m.kind==='none'){status(m.reason||'本数換算後の条件を確定できませんでした。');end();return;}
  if(m.kind==='error'){status('計算エラー: '+m.message);end();}
 };w.postMessage({action,p});}
function end(){worker?.terminate();worker=null;busy(false);}
function show(result){$('results').hidden=false;$('csv').disabled=false;
 const labels=[['CH₄純度 (Wet)',result.wetPurity,'%'],['CH₄純度 (Dry)',result.dryPurity,'%'],['CH₄回収率',result.recovery,'%'],['製品流量 (Wet)',result.wet,' Nm³/h'],['製品流量 (Dry)',result.dry,' Nm³/h']];
 $('metrics').replaceChildren(...labels.map(([label,val,unit])=>{const c=document.createElement('div');c.className='card';const l=document.createElement('div');l.textContent=label;const s=document.createElement('strong');s.textContent=(Number.isFinite(val)?val.toFixed(3):'—')+unit;c.append(l,s);return c;}));
 $('balances').replaceChildren(...result.rows.map(row=>makeTable(row)));}
function makeTable(row){const box=document.createElement('div');const title=document.createElement('h3');title.textContent=row.name;const scroll=document.createElement('div');scroll.className='scroll';const table=document.createElement('table');
 const head=document.createElement('tr');for(const col of ['成分','入口','非透過側','透過側','収支残差']){const th=document.createElement('th');th.textContent=col;head.append(th);}table.append(head);
 const totals=r=>r.reduce((a,b)=>a+b,0);
 for(let j=0;j<5;j++){const tr=document.createElement('tr');let cells=j===4?['合計',...[row.feed,row.ret,row.per,row.error].map(a=>f(totals(a)))]:[names[j],...[row.feed,row.ret,row.per,row.error].map(a=>f(a[j]))];for(const cell of cells){const td=document.createElement('td');td.textContent=cell;tr.append(td);}table.append(tr);}scroll.append(table);box.append(title,scroll);return box;}
function csv(){if(!last||!lastP)return;const p=lastP,r=last;
 let lines=[['CONFIDENTIAL'],['東レ（株）先端材料研究所'],['2段膜分離シミュレーター'],['最終計算','指定したモジュール本数に換算後の再計算結果'],['項目','値','単位'],['第1段モジュールサイズ',p.size1==='large'?'大型':'中型',''],['第1段本数',p.n1,'本'],['第2段モジュールサイズ',p.size2==='large'?'大型':'中型',''],['第2段本数',p.n2,'本'],['第1段供給側圧力',p.pf1,'MPaA'],['第1段透過側圧力',p.pp1,'MPaA'],['第2段供給側圧力',p.pf2,'MPaA'],['第2段透過側圧力',p.pp2,'MPaA'],['CH4純度 Wet',r.wetPurity,'%'],['CH4純度 Dry',r.dryPurity,'%'],['CH4回収率',r.recovery,'%'],['製品流量 Wet',r.wet,'Nm3/h'],['製品流量 Dry',r.dry,'Nm3/h']];
 for(const row of r.rows){lines.push([], [row.name,'入口','非透過側','透過側','収支残差','単位']);for(let j=0;j<5;j++)lines.push(j===4?['合計',...[row.feed,row.ret,row.per,row.error].map(a=>a.reduce((a,b)=>a+b,0)),'Nm3/h']:[names[j],row.feed[j],row.ret[j],row.per[j],row.error[j],'Nm3/h']);}
 const payload='﻿'+lines.map(a=>a.map(x=>'"'+String(x??'').replaceAll('"','""')+'"').join(',')).join('\r\n');const url=URL.createObjectURL(new Blob([payload],{type:'text/csv;charset=utf-8'}));let a=document.createElement('a');a.href=url;a.download='membrane_balance_confidential.csv';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
}
$('run').addEventListener('click',()=>start('run'));$('search').addEventListener('click',()=>start('search'));$('stop').addEventListener('click',stop);$('csv').addEventListener('click',csv);
for(let el of document.querySelectorAll('input,select'))el.addEventListener('change',()=>{if(last){last=null;lastP=null;$('csv').disabled=true;$('results').hidden=true;status('条件を変更しました。再計算してください。');}});
})();
