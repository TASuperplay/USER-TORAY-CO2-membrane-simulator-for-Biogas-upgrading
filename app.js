 'use strict';
const G=['H2O','CO2','O2','CH4'],$=id=>document.getElementById(id);
const TO_MOLS=101325/(8.314462618*273.15)/3600;
let currentWorker=null,currentResult=null,currentParams=null,job=0;
$('composition').innerHTML=G.map((gas,i)=>`<div class="field"><label for="c${i}">${gas}（mol%）</label><input type="number" id="c${i}" step="any" min="0" max="100" value="${[4,35,0,61][i]}"></div>`).join('');
$('target').innerHTML=G.map((g,i)=>`<option value="${i}" ${i===3?'selected':''}>${g}</option>`).join('');
function numeric(id){const el=$(id);if(el.value.trim()==='')throw Error(el.previousElementSibling?.textContent+' が未入力です。');const v=Number(el.value);if(!Number.isFinite(v))throw Error(id+' は数値で入力してください。');return v;}
function compsum(){const vals=G.map((_,i)=>Number($('c'+i).value));const tot=vals.reduce((a,b)=>a+b,0);$('sumGas').textContent=`組成合計：${Number.isFinite(tot)?tot.toFixed(4):'入力エラー'} %`;}G.forEach((_,i)=>$('c'+i).addEventListener('input',compsum));compsum();
function params(){const c=G.map((_,i)=>numeric('c'+i)),p={c,flow:numeric('flow'),p1f:numeric('p1f'),p1p:numeric('p1p'),p2f:numeric('p2f'),p2p:numeric('p2p'),purity:numeric('purity'),recovery:numeric('recovery'),max:numeric('max'),target:numeric('target')};
if(c.some(v=>v<0||v>100)||Math.abs(c.reduce((a,b)=>a+b,0)-100)>1e-5)throw Error('組成を0～100%で入力し、合計を100%にしてください。');
if(p.flow<=0||p.flow>1e7)throw Error('供給流量は0より大きく、10,000,000 Nm³/h以下にしてください。');
if(p.p1p<=0||p.p2p<=0||p.p1f<=p.p1p||p.p2f<=p.p2p||p.p2f>p.p1f||p.p1f>100||p.p2f>100)throw Error('供給・透過圧力の関係を確認してください（供給圧＞透過圧）。');
if(p.target===0)throw Error('Dry純度は水分を除外する定義のため、対象ガスにH2Oは指定できません。');
if(c[p.target]===0)throw Error('対象ガスの供給濃度が0%です。');
if(p.purity<0||p.purity>100||p.recovery<0||p.recovery>100)throw Error('純度と回収率は0～100%で入力してください。');
if(!Number.isInteger(p.max)||p.max<1||p.max>1500)throw Error('各段本数上限は1～1500の整数で指定してください。');
return p;}
function setBusy(on){$('opt').disabled=on;$('single').disabled=on;$('stop').disabled=!on;}
function fmt(v,d=5){return typeof v==='number'&&Number.isFinite(v)?v.toLocaleString('ja-JP',{maximumFractionDigits:d}):'計算不可';}
function stop(){if(currentWorker){currentWorker.terminate();currentWorker=null;}setBusy(false);}
$('stop').addEventListener('click',()=>{stop();$('status').textContent='ユーザー操作により計算を中止しました。';});
function run(action){try{const p=params();let n1=numeric('n1'),n2=numeric('n2');if(action==='single'&&(!Number.isInteger(n1)||!Number.isInteger(n2)||n1<0||n2<0||n1>1500||n2>1500))throw Error('指定本数は0～1500の整数にしてください。');
stop();const worker=new Worker('./engine.js');currentWorker=worker;currentParams=p;setBusy(true);$('status').textContent='計算中…';$('output').hidden=true;$('progressSection').hidden=action!=='opt';$('progress').value=0;$('progressInfo').textContent='探索の準備中';const mode=$('mode').value;
worker.onmessage=({data:m})=>{if(worker!==currentWorker)return;
 if(m.kind==='progress'){$('progress').value=Math.min(99,Math.max(0,m.percent));$('progressLabel').textContent='進捗 '+fmt(m.percent,1)+'%';$('progressInfo').textContent=`${m.phase} / 評価 ${fmt(m.checked,0)} 件 / 未収束 ${fmt(m.failed,0)} 件 / ${fmt(m.rate,0)} 件/秒 / 暫定最少本数 ${m.best===null?'未発見':m.best+' 本'} / 参考Dry純度 ${m.closest===null?'未計算':fmt(m.closest,5)+'%'}`;return;}
 if(m.kind==='single'){stop();if(!m.result){$('status').textContent='計算が収束しませんでした。条件と膜本数を変更してください。';return;}$('status').textContent=m.result.feasible?'指定本数ではDry純度・回収率とも目標達成。':'指定本数では目標条件に未達。';render(m.result,p,'指定本数');}
 else if(m.kind==='done'){stop();$('progress').value=100;$('progressLabel').textContent='探索処理終了';$('progressInfo').textContent+=` / 総評価 ${fmt(m.checked,0)} 件・数値未収束 ${fmt(m.failed,0)} 件`;
 if(m.best&&m.best.feasible){$('status').textContent='Dry純度と回収率の目標を満たす候補が見つかりました。大域最適性は未保証です。';render(m.best,p,'目標達成候補');}
 else{$('status').textContent='今回の探索では、Dry純度と回収率を同時に満たす候補を確認できませんでした。これは達成不可能の証明ではありません。参考候補を表示します。';if(m.closest)render(m.closest,p,'目標未達の参考候補');}}
 else if(m.kind==='error'){stop();$('status').textContent='計算エラー: '+m.message;}
};worker.onerror=e=>{if(worker===currentWorker){stop();$('status').textContent='アプリ内部の計算エラー: '+e.message;}};
worker.postMessage({action,p,n1,n2,mode});
}catch(err){$('status').textContent=err.message;}}
$('opt').addEventListener('click',()=>run('opt'));$('single').addEventListener('click',()=>run('single'));
function render(r,p,kind){currentResult=r;currentParams=p;$('output').hidden=false;$('n1').value=r.n1;$('n2').value=r.n2;const stream=r.streams[5],wet=stream.reduce((a,b)=>a+b,0)/TO_MOLS,dry=wet-stream[0]/TO_MOLS;
const metric=[['第1段本数',r.n1+' 本'],['第2段本数',r.n2+' 本'],['総モジュール本数',(r.n1+r.n2)+' 本'],['製品純度（Dry）',fmt(r.dryPurity*100,5)+' %'],['製品純度（Wet）',fmt(r.wetPurity*100,5)+' %'],['回収率',fmt(r.recovery*100,5)+' %'],['製品流量（Dry）',fmt(dry,4)+' Nm³/h'],['製品流量（Wet）',fmt(wet,4)+' Nm³/h'],['製品中H₂O',fmt(stream[0]/TO_MOLS,6)+' Nm³/h']];
$('metrics').innerHTML=metric.map(([label,value])=>`<div class="metric"><small>${label}</small><strong>${value}</strong></div>`).join('');
$('resultNote').textContent=`${kind}。最適化の判定はDry純度 ${fmt(p.purity,4)}%以上、回収率 ${fmt(p.recovery,4)}%以上です。Wet純度は参考表示です。`;
const names=['新規供給','第1段供給（循環含む）','第1段透過（排気）','第1段非透過／第2段供給','第2段透過（循環）','第2段非透過（製品）'];
$('streamTable').innerHTML='<thead><tr><th>流路</th><th>総流量 Wet</th><th>総流量 Dry</th>'+G.map(g=>'<th>'+g+'</th>').join('')+'</tr></thead><tbody>'+r.streams.map((s,i)=>`<tr><td>${names[i]}</td><td>${fmt(s.reduce((a,b)=>a+b,0)/TO_MOLS,6)}</td><td>${fmt((s[1]+s[2]+s[3])/TO_MOLS,6)}</td>${s.map(v=>'<td>'+fmt(v/TO_MOLS,6)+'</td>').join('')}</tr>`).join('')+'</tbody>';
$('balance').textContent='外部成分別収支の最大残差：'+fmt(r.balance,9)+' Nm³/h （新規供給＝第1段排気＋製品）。数値保存則の確認であり、実測との一致を意味しません。';}
$('csv').addEventListener('click',()=>{if(!currentResult)return;const r=currentResult,p=currentParams,s=r.streams[5],rows=[['項目','値'],['第1段本数',r.n1],['第2段本数',r.n2],['CH4等対象ガス',G[p.target]],['純度Wet%',r.wetPurity*100],['純度Dry%',r.dryPurity*100],['回収率%',r.recovery*100],['製品流量Wet_Nm3/h',s.reduce((a,b)=>a+b,0)/TO_MOLS],['製品流量Dry_Nm3/h',(s[1]+s[2]+s[3])/TO_MOLS],['製品H2O_Nm3/h',s[0]/TO_MOLS],['最大成分収支残差_Nm3/h',r.balance],[],['流路','Wet_Nm3/h','Dry_Nm3/h',...G.map(g=>g+'_Nm3/h')]];
const names=['新規供給','第1段供給','第1段透過排気','第1段非透過','第2段透過循環','第2段非透過製品'];r.streams.forEach((s,i)=>rows.push([names[i],s.reduce((a,b)=>a+b,0)/TO_MOLS,(s[1]+s[2]+s[3])/TO_MOLS,...s.map(v=>v/TO_MOLS)]));
const text='\ufeff'+rows.map(row=>row.map(x=>'"'+String(x??'').replaceAll('"','""')+'"').join(',')).join('\r\n');const url=URL.createObjectURL(new Blob([text],{type:'text/csv;charset=utf-8'})),a=document.createElement('a');a.href=url;a.download='membrane_wet_dry_result.csv';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);});
if('serviceWorker'in navigator)window.addEventListener('load',()=>navigator.serviceWorker.register('./sw.js').catch(()=>{}));