import {validate, calculate} from './model.js';
self.onmessage = ({data}) => {
  const {id,route,input}=data;
  try {
    const v=validate(input);
    if(route==='evaluate') {
      const seg=Math.min(960,Math.max(120,Number(input.segments)||320));
      self.postMessage({id,result:calculate(v,v.n1,v.n2,seg)});
    } else if(route==='batch') {
      if(!Array.isArray(input.pairs)||input.pairs.length<1||input.pairs.length>5)throw Error('一度に最大5条件です');
      const results=input.pairs.map(pair=>{
        const [a,b]=pair.map(Number);
        if(!Number.isInteger(a)||!Number.isInteger(b)||a<0||b<0||a>2000||b>2000)return {ok:false,reason:'不正な本数'};
        return calculate(v,a,b,80);
      });
      self.postMessage({id,result:{results}});
    } else throw Error('不正なコマンド');
  } catch(e) {self.postMessage({id,error:String(e.message||e)})}
};
