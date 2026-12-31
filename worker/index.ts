/**
 * Restricted public-report API proxy. No generic GraphQL endpoint, no client credentials in browser.
 * All upstream access uses a small fixed query allowlist and an application-owned OAuth token.
 */
interface RateLimiter {limit(input:{key:string}):Promise<{success:boolean}>}
interface Env {
  WCL_CLIENT_ID?:string; WCL_CLIENT_SECRET?:string; WCL_API_URL?:string; WCL_TOKEN_URL?:string;
  ALLOWED_ORIGINS?:string; REQUEST_LIMIT?:RateLimiter; APP_LIMIT?:RateLimiter;
}
type Ctx={waitUntil(p:Promise<unknown>):void};
type JsonRecord=Record<string,unknown>;
const DEFAULT_GRAPHQL='https://forever.warcraftlogs.com/api/v2/client';
const DEFAULT_TOKEN='https://www.warcraftlogs.com/oauth/token';
const REPORT_QUERY=`query RaidReport($code:String!){
  reportData {report(code:$code,allowUnlisted:false){
    code title visibility startTime endTime zone{id name}
    fights{id name encounterID startTime endTime kill bossPercentage difficulty friendlyPlayers}
  }}
}`;
const FIGHT_QUERY=`query FightTables($code:String!,$fight:Int!){
  reportData {report(code:$code,allowUnlisted:false){
    visibility
    damage:table(dataType:DamageDone,fightIDs:[$fight])
    healing:table(dataType:Healing,fightIDs:[$fight])
    deaths:table(dataType:Deaths,fightIDs:[$fight])
  }}
}`;
const RANKINGS_QUERY=`query SpeedRankings($encounter:Int!,$difficulty:Int,$size:Int,$partition:Int,$page:Int!){
  worldData {encounter(id:$encounter){fightRankings(metric:speed,difficulty:$difficulty,size:$size,partition:$partition,page:$page)}}
}`;
export class HttpError extends Error {constructor(public status:number,message:string){super(message);}}
const object=(value:unknown):JsonRecord|null => value && typeof value==='object'&&!Array.isArray(value)?value as JsonRecord:null;
const send=(data:unknown,status=200,headers:Record<string,string>={})=>new Response(JSON.stringify(data),{status,headers:{'Content-Type':'application/json; charset=utf-8','X-Content-Type-Options':'nosniff',...headers}});
const codeParam=(params:URLSearchParams)=>{
  const code=params.get('code')??'';
  if(!/^[A-Za-z0-9]{8,24}$/.test(code)) throw new HttpError(400,'Invalid report code.');
  return code;
};
const intParam=(params:URLSearchParams,name:string,min:number,max:number,required=false)=>{
  const input=params.get(name);
  if(!input&& !required)return null;
  if(!input||!/^\d+$/.test(input))throw new HttpError(400,'Invalid '+name+'.');
  const val=Number(input);if(!Number.isSafeInteger(val)||val<min||val>max)throw new HttpError(400,'Invalid '+name+'.');
  return val;
};
export function resolveRoute(url:URL){
  const p=url.searchParams;
  if(url.pathname==='/api/report'){
    const code=codeParam(p);
    return {type:'report' as const,query:REPORT_QUERY,variables:{code},ttl:300};
  }
  if(url.pathname==='/api/fight'){
    const code=codeParam(p),fight=intParam(p,'fight',1,10000000,true);
    return {type:'fight' as const,query:FIGHT_QUERY,variables:{code,fight},ttl:21600};
  }
  if(url.pathname==='/api/rankings'){
    const encounter=intParam(p,'encounter',1,10000000,true),difficulty=intParam(p,'difficulty',1,100),size=intParam(p,'size',1,100),partition=intParam(p,'partition',1,1000),page=intParam(p,'page',1,5,true);
    return {type:'rankings' as const,query:RANKINGS_QUERY,variables:{encounter,difficulty,size,partition,page},ttl:86400};
  }
  throw new HttpError(404,'Unknown API endpoint.');
}
let cachedToken:{key:string;value:string;expires:number}|null=null;
let tokenFetch:{key:string;promise:Promise<string>}|null=null;
function upstreamUrl(env:Env,which:'api'|'token'){
  const url=new URL(which==='api'?env.WCL_API_URL??DEFAULT_GRAPHQL:env.WCL_TOKEN_URL??DEFAULT_TOKEN);
  if(url.protocol!=='https:'||url.username||url.password||url.search||url.hash||!['forever.warcraftlogs.com','www.warcraftlogs.com','warcraftlogs.com'].includes(url.hostname)||
     url.pathname!==(which==='api'?'/api/v2/client':'/oauth/token'))throw new HttpError(503,'Worker Warcraft Logs endpoint configuration is invalid.');
  return url.href;
}
async function requestUpstream(url:string,init:RequestInit,stage:'OAuth'|'GraphQL'){
  try {
    return await fetch(url,{...init,redirect:'manual'});
  } catch {
    throw new HttpError(502,'Warcraft Logs '+stage+' connection failed or timed out.');
  }
}
async function readUpstreamJson(response:Response,stage:'OAuth'|'GraphQL'):Promise<unknown>{
  try {return await response.json();} catch {
    throw new HttpError(502,'Warcraft Logs '+stage+' did not return valid JSON.');
  }
}
async function limited(binding:RateLimiter|undefined,key:string){
  if(!binding)return false;
  try {return !(await binding.limit({key})).success;}
  catch {throw new HttpError(503,'Worker rate-limit binding is unavailable. Try again later.');}
}
async function fetchToken(env:Env):Promise<string>{
  if(!env.WCL_CLIENT_ID||!env.WCL_CLIENT_SECRET)throw new HttpError(503,'Warcraft Logs credentials have not been configured.');
  const url=upstreamUrl(env,'token'), key=url+':'+env.WCL_CLIENT_ID;
  if(cachedToken?.key===key&&cachedToken.expires>Date.now()+60000)return cachedToken.value;
  if(tokenFetch?.key===key)return tokenFetch.promise;
  const promise=(async()=>{
    const result=await requestUpstream(url,{method:'POST',headers:{Authorization:'Basic '+btoa(env.WCL_CLIENT_ID+':'+env.WCL_CLIENT_SECRET),'Content-Type':'application/x-www-form-urlencoded'},body:'grant_type=client_credentials',signal:AbortSignal.timeout(15000)},'OAuth');
    if(!result.ok)throw new HttpError(result.status===429?429:503,result.status===429?'Warcraft Logs authentication is rate limited.':'Warcraft Logs OAuth request failed (HTTP '+result.status+'). Check Worker secrets and token endpoint.');
    const data=await readUpstreamJson(result,'OAuth') as {access_token?:string;expires_in?:number};
    if(!data.access_token)throw new HttpError(503,'Warcraft Logs did not provide an access token.');
    cachedToken={key,value:data.access_token,expires:Date.now()+Math.min(data.expires_in??3600,86400)*1000};
    return data.access_token;
  })();
  tokenFetch={key,promise};
  try{return await promise;}finally{if(tokenFetch?.promise===promise)tokenFetch=null;}
}
async function query(env:Env,operation:ReturnType<typeof resolveRoute>,retry=true):Promise<unknown>{
  const token=await fetchToken(env);
  const response=await requestUpstream(upstreamUrl(env,'api'),{method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json',Accept:'application/json'},body:JSON.stringify({query:operation.query,variables:operation.variables}),signal:AbortSignal.timeout(25000)},'GraphQL');
  if(response.status===401&&retry){cachedToken=null;return query(env,operation,false);}
  if(response.status===429)throw new HttpError(429,'Warcraft Logs API quota reached. Please try again later.');
  if(!response.ok)throw new HttpError(response.status===401?503:502,'Warcraft Logs API request failed ('+response.status+'). Verify the configured Forever endpoint.');
  const payload=await readUpstreamJson(response,'GraphQL') as {data?:unknown;errors?:Array<{message?:string;extensions?:{code?:string}}>};
  if(payload.errors?.length){
    const messages=payload.errors.map(e=>(e.message??'')+' '+(e.extensions?.code??'')).join(' ');
    if(/rate limit|quota|too many|points exhausted/i.test(messages))throw new HttpError(429,'Warcraft Logs API quota reached. Please try again later.');
    if(/private|unlisted|access denied|not authorized|archive/i.test(messages))throw new HttpError(403,'This report or combat table is not publicly accessible.');
    throw new HttpError(502,'Warcraft Logs rejected the fixed GraphQL query. The live Forever schema or API access may have changed.');
  }
  const data=object(payload.data);
  if(operation.type==='rankings'){
    const encounter=object(object(data?.worldData)?.encounter);
    if(!encounter||encounter.fightRankings==null)throw new HttpError(404,'No ranking data available for this encounter.');
    return encounter.fightRankings;
  }
  const report=object(object(data?.reportData)?.report);
  if(!report)throw new HttpError(404,'Public report not found.');
  // Never send or cache private/unlisted material, even if the upstream unexpectedly returns it.
  if(report.visibility!=='public')throw new HttpError(403,'Only public reports are supported.');
  if(operation.type==='report'){
    const {visibility:_, ...publicReport}=report;
    return publicReport;
  }
  return {damage:report.damage??null,healing:report.healing??null,deaths:report.deaths??null};
}
function allowedOrigin(origin:string|null,env:Env){
  return !origin|| (env.ALLOWED_ORIGINS??'https://pepperfran.github.io,http://localhost:5173,http://localhost:4173,http://127.0.0.1:5173,http://127.0.0.1:4173').split(',').map(s=>s.trim()).includes(origin);
}
function cors(response:Response,origin:string|null){
  const headers=new Headers(response.headers);
  headers.set('Vary','Origin');headers.set('Access-Control-Allow-Methods','GET, OPTIONS');headers.set('Access-Control-Allow-Headers','Content-Type, Accept');headers.set('X-Content-Type-Options','nosniff');
  if(origin)headers.set('Access-Control-Allow-Origin',origin);
  return new Response(response.body,{status:response.status,headers});
}
export default {
  async fetch(request:Request,env:Env,ctx:Ctx):Promise<Response>{
    const url=new URL(request.url),origin=request.headers.get('Origin');
    if(!allowedOrigin(origin,env))return send({error:'Origin not allowed.'},403);
    if(request.method==='OPTIONS')return cors(new Response(null,{status:204}),origin);
    if(request.method!=='GET')return cors(send({error:'Only GET requests are supported.'},405),origin);
    if(url.pathname==='/api/health')return cors(send({configured:!!(env.WCL_CLIENT_ID&&env.WCL_CLIENT_SECRET),service:'raid-analytics-api'}),origin);
    try{
      const operation=resolveRoute(url);
      const cacheUrl=new URL(url.origin+'/cache/v1/'+operation.type);
      for(const [k,v] of Object.entries(operation.variables)) if(v!==null) cacheUrl.searchParams.set(k,String(v));
      const key=new Request(cacheUrl.href);
      // Cache API is local to the Cloudflare location; it is not guaranteed global storage.
      const cache=typeof caches!=='undefined'?(caches as unknown as {default?:Cache}).default:undefined;
      const cached=cache?await cache.match(key).catch(()=>undefined):undefined;
      if(cached)return cors(cached,origin);
      const ip=request.headers.get('CF-Connecting-IP')??'local';
      if(await limited(env.REQUEST_LIMIT,ip))throw new HttpError(429,'Request limit reached. Wait a minute before resuming.');
      if(await limited(env.APP_LIMIT,'public-wcl-api'))throw new HttpError(429,'Shared request limit reached. Wait a minute before resuming.');
      const result=await query(env,operation);
      const response=send(result,200,{'Cache-Control':'public, max-age='+operation.ttl});
      if(cache)ctx.waitUntil(cache.put(key,response.clone()).catch(()=>{}));
      return cors(response,origin);
    }catch(error){
      if(error instanceof HttpError)return cors(send({error:error.message},error.status,{'Cache-Control':'no-store',...(error.status===429?{'Retry-After':'60'}:{})}),origin);
      return cors(send({error:'Worker request processing failed. Check Worker configuration and try again.'},502,{'Cache-Control':'no-store'}),origin);
    }
  }
};
