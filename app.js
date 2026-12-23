(()=>{'use strict';
const $=id=>document.getElementById(id), names=['H₂O','CO₂','O₂','CH₄','合計'];
let worker=null,last=null,lastCfg=null;
const num=id=>{const v=$(id).value.trim();if(v==='')throw Error('未入力項目があります：'+id);const x=Number(v);if(!Number.isFinite(x))throw Error('入力値を確認してください：'+id);return x;};
function getCfg(){return {flow:num('flow'), comp:['h2o','co2','o2','ch4'].map(num),type1:$('type1').value,type2:$('type2').value,n1:num('n1'),n2:num('n2'),pf1:num('pf1'),pf2:num('pf2'),pp1:num('pp1'),pp2:num('pp2')};}
function validate(c){if(c.flow<=0)throw Error('供給流量は正数にしてください。');if(c.comp.some(x=>x<0)||Math.abs(c.comp.reduce((a,b)=>a+b,0)-100)>1e-6)throw Error('供給組成の合計は100%にしてください。');for(let s of [1,2]){if(!Number.isInteger(c['n'+s])||c['n'+s]<0||c['n'+s]>10000)throw Error('本数は0～10000の整数で指定してください。');if(c['pf'+s]<=c['pp'+s]||c['pp'+s]<0)throw Error('圧力を確認してください。');}}
function status(msg){$('status').textContent=msg;}
function busy(on){$('run').disabled=on;$('opt').disabled=on;$('cancel').disabled=!on;}
function fmt(x){return Number.isFinite(x)?x.toFixed(6):'計算不可';}
function table(title,b){let rows=names.map((name,i)=>{const v=(arr)=>i===4?arr.reduce((a,x)=>a+x,0):arr[i];return `<tr><th scope="row">${name}</th><td>${fmt(v(b.feed))}</td><td>${fmt(v(b.retentate))}</td><td>${fmt(v(b.permeate))}</td><td>${fmt(v(b.residual))}</td></tr>`;}).join('');return `<h3>${title}</h3><div class="tablewrap"><table><thead><tr><th>成分</th><th>入力（Nm³/h）</th><th>非透過側（Nm³/h）</th><th>透過側（Nm³/h）</th><th>残差（Nm³/h）</th></tr></thead><tbody>${rows}</tbody></table></div>`;}
function show(r,c,optimized){last=r;lastCfg=c;$('results').hidden=false;$('csv').disabled=false;
 let cards=[['CH₄純度（Wet）',fmt(r.wet)+'%'],['CH₄純度（Dry）',fmt(r.dry)+'%'],['CH₄回収率',fmt(r.recovery)+'%'],['製品流量（Wet）',fmt(r.wetFlow)+' Nm³/h'],['製品流量（Dry）',fmt(r.dryFlow)+' Nm³/h'],['製品中H₂O',fmt(r.product[0])+' Nm³/h'],['第1段本数',String(c.n1)],['第2段本数',String(c.n2)]];
 $('metrics').innerHTML=cards.map(([n,v])=>`<div class="card">${n}<b>${v}</b></div>`).join('');
 $('balances').innerHTML=table('第1段：供給（新規＋循環） / 非透過側（第2段へ） / 透過側（排気）',r.stage1)+table('第2段：供給（第1段非透過側） / 非透過側（製品） / 透過側（循環）',r.stage2);
 $('external').innerHTML=table('全系：新規供給 / 製品 / 排気',r.external);
 if(optimized){$('n1').value=c.n1;$('n2').value=c.n2;}
 status((optimized?'本数探索完了。':'計算完了。')+' 全系の最大成分残差：'+fmt(r.maxResidual)+' Nm³/h / 循環収束誤差：'+fmt(r.loopResidual)+' Nm³/h');}
function start(job){try{
 if(worker){worker.terminate();worker=null;}
 let c=getCfg();validate(c);const data={action:job,cfg:c};
 if(job==='opt'){const max=num('maxModules'),step=num('stepModules'),purity=num('targetPurity'),recovery=num('targetRecovery');if(!Number.isInteger(max)||max<1||max>100||!Number.isInteger(step)||step<1||step>25||purity<0||purity>100||recovery<0||recovery>100)throw Error('探索設定に誤りがあります。');Object.assign(data,{max,step,purity,recovery});}
 $('results').hidden=true;$('csv').disabled=true;last=null;busy(true);status('計算中…');
 worker=new Worker('./engine-worker.js?v=13');
 worker.onmessage=e=>{const m=e.data;if(m.kind==='progress'){status('探索中… '+m.checked+' 条件を評価。収束失敗：'+m.fail+' 条件');return;}
 busy(false);worker.terminate();worker=null;
 if(m.kind==='result')show(m.result,m.cfg,!!m.optimization);
 else if(m.kind==='none')status('指定した探索範囲で達成条件が見つかりませんでした。評価数：'+m.checked+'／数値収束失敗：'+m.fail);
 else status('エラー：'+m.message);};
 worker.onerror=e=>{busy(false);status('計算エラー：'+(e.message||'ファイルの読込みを確認してください。'));worker.terminate();worker=null;};
 worker.postMessage(data);
 }catch(e){busy(false);status('入力エラー：'+e.message);}}
$('form').addEventListener('submit',e=>{e.preventDefault();start('run');});
$('opt').addEventListener('click',()=>start('opt'));
$('cancel').addEventListener('click',()=>{if(worker){worker.terminate();worker=null;}busy(false);status('計算を中止しました。');});
$('csv').addEventListener('click',()=>{if(!last)return;const r=last,c=lastCfg;
 const rows=[['CONFIDENTIAL'],['膜2段分離シミュレーター 物質収支'],['単位','Nm3/h'],['第1段サイズ',c.type1==='medium'?'中型':'大型'],['第1段本数',c.n1],['第2段サイズ',c.type2==='medium'?'中型':'大型'],['第2段本数',c.n2],['CH4純度 Wet (%)',r.wet],['CH4純度 Dry (%)',r.dry],['CH4回収率 (%)',r.recovery],['製品流量 Wet (Nm3/h)',r.wetFlow],['製品流量 Dry (Nm3/h)',r.dryFlow],[]];
 for(const [label,b] of [['第1段',r.stage1],['第2段',r.stage2],['全系',r.external]]){
 rows.push([label],['成分','入力 Nm3/h','非透過側 Nm3/h','透過側 Nm3/h','残差 Nm3/h']);
 for(let i=0;i<5;i++){const v=a=>i===4?a.reduce((s,x)=>s+x,0):a[i];rows.push([names[i],v(b.feed),v(b.retentate),v(b.permeate),v(b.residual)]);}rows.push([]);
 }rows.push(['CONFIDENTIAL']);
 const quote=v=>'"'+String(v??'').replaceAll('"','""')+'"';const text='\uFEFF'+rows.map(a=>a.map(quote).join(',')).join('\r\n');
 const url=URL.createObjectURL(new Blob([text],{type:'text/csv;charset=utf-8'})),a=document.createElement('a');a.href=url;a.download='membrane_material_balance_confidential.csv';a.click();setTimeout(()=>URL.revokeObjectURL(url),3000);});
})();