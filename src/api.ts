import {Benchmark, FightDetail, Ranking, normalizeDetail, normalizeRankingPage, normalizeReport, perSecond, uniqueRankings} from './model';
export class ApiError extends Error {constructor(message:string,public status:number){super(message);}}
async function read(base:string,path:string,params:Record<string,string|number>={},signal?:AbortSignal):Promise<unknown>{
  if(!base) throw new Error('Set your Cloudflare Worker URL in Settings before opening a live report.');
  const url=new URL(base+'/api/'+path);
  for(const [k,v] of Object.entries(params)) if(v!=='' && v!=null) url.searchParams.set(k,String(v));
  const res=await fetch(url,{headers:{Accept:'application/json'},signal});
  const data=await res.json().catch(()=>null);
  if(!res.ok) throw new ApiError(data?.error ?? 'API request failed ('+res.status+').',res.status);
  if(data==null) throw Error('The API returned no JSON.');
  return data;
}
export const getHealth=(base:string,signal?:AbortSignal)=>read(base,'health',{},signal);
export const getReport=async(base:string,code:string,signal?:AbortSignal)=>normalizeReport(await read(base,'report',{code},signal));
export const getDetail=async(base:string,code:string,fight:number,signal?:AbortSignal)=>read(base,'fight',{code,fight},signal);
export async function getBenchmark(base:string,encounter:number,difficulty:number|null,size:string,partition:string,signal?:AbortSignal):Promise<Benchmark>{
  let ranks:Ranking[]=[]; let pages=0; let offset=0; let warning:string|undefined;
  for(let page=1; page<=5 && ranks.length<100; page++){
    const raw=await read(base,'rankings',{encounter,difficulty:difficulty??'',size,partition,page},signal);
    const data=normalizeRankingPage(raw,offset);
    if(!data.valid) throw Error('Rankings API returned an unexpected format. The live schema must be verified.');
    offset+=data.rankings.length; ranks=uniqueRankings([...ranks,...data.rankings]); pages++;
    if(!data.hasMore || !data.rankings.length) break;
  }
  if(ranks.length<100) warning='Fewer than 100 ranked kills were returned. Statistics use the available cohort.';
  return {rankings:ranks,details:[],pages,warning,generatedAt:Date.now()};
}
export async function enrichBenchmark(base:string,benchmark:Benchmark,onProgress:(details:Benchmark['details'],completed:number)=>void,signal:AbortSignal){
  const details=[...benchmark.details];
  const done=new Set(details.map(d=>d.ranking.rank));
  const candidates=benchmark.rankings.filter(r=>r.code && r.fightID && r.duration && !done.has(r.rank));
  // Sequential requests respect API quotas; partial coverage is never presented as n=100.
  let unavailable=0;
  for(let i=0;i<candidates.length;i++){
    const r=candidates[i];
    if(signal.aborted) throw new DOMException('Aborted','AbortError');
    try {
      const d:FightDetail=normalizeDetail(await getDetail(base,r.code!,r.fightID!,signal));
      details.push({ranking:r,duration:r.duration!,dps:perSecond(d.damage,r.duration!),hps:perSecond(d.healing,r.duration!),deaths:d.deaths});
    } catch(e) {
      if(signal.aborted || (e instanceof ApiError && [401,403,429,503].includes(e.status))) throw e;
      unavailable++;
    }
    onProgress([...details],i+1);
    // Keep an explicit ceiling on request rate, including cache hits.
    if(i<candidates.length-1) await new Promise<void>(resolve=>setTimeout(resolve,1500));
  }
  return {details,unavailable};
}
