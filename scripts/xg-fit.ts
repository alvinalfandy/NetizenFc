import { MatchEngine } from '@nfc/match-engine';
import { makeConfig } from './sim-fixtures.ts';
const N=+(process.argv[2]??250); const A0=+(process.argv[3]??2.2),B0=+(process.argv[4]??0.17); const L:{D:number,M:number,g:number,h:number,xg:number}[]=[];
for(let i=0;i<N;i++){ const e=new MatchEngine(makeConfig(`fit-${i}`),{record:false}); let k=0; let last:any=null;
 while(!e.finished){ e.step(); while(k<e.events.length){ const v=e.events[k++]; if(v.type==='shot'&&v.detail!=='penalty'){ const t=e.w.teams[v.side as 0|1]; const D=Math.hypot(52.5-v.x*t.dir,v.y); last={D,M:v.value!/(1/(1+Math.exp(-(A0-B0*D)))),g:0,h:v.detail==='header'?1:0,xg:v.value!}; L.push(last);} else if(v.type==='goal'&&last){last.g=1;last=null;} } } }
const ll=(a:number,b:number,hf:number)=>{let s=0,sum=0;for(const r of L){let p=1/(1+Math.exp(-(a-b*r.D)))*r.M*(r.h?hf:1);p=Math.min(.95,Math.max(.005,p));s+=r.g?Math.log(p):Math.log(1-p);sum+=p;}return [s,sum];};
let best=[-1e9,0,0,0,0]; for(let a=0;a<=4;a+=.1)for(let b=.05;b<=.3;b+=.01)for(const hf of [.35,.45,.55,.65,.75,.85,1,1.2,1.4]){const [s,sum]=ll(a,b,hf);if(s>best[0])best=[s,a,b,hf,sum];}
console.log('shots',L.length,'goals',L.reduce((s,r)=>s+r.g,0),'xg now',L.reduce((s,r)=>s+r.xg,0).toFixed(1),'best a,b,hf',best.slice(1,4).map(v=>v.toFixed(2)).join(' '),'sum',best[4].toFixed(1),'ll',best[0].toFixed(1),'vs',ll(A0,B0,1)[0].toFixed(1));
const [_,a,b,hf]=best; for(const [lo,hi] of [[0,8],[8,12],[12,16],[16,20],[20,25],[25,40]]){const s=L.filter(r=>r.D>=lo&&r.D<hi);console.log(lo+'-'+hi,'n',s.length,'goal',(s.reduce((q,r)=>q+r.g,0)/s.length).toFixed(3),'fit',(s.reduce((q,r)=>q+1/(1+Math.exp(-(a-b*r.D)))*r.M*(r.h?hf:1),0)/s.length).toFixed(3));}
