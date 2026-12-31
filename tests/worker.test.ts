import {test} from 'node:test';
import assert from 'node:assert/strict';
import worker,{resolveRoute} from '../worker/index';
const ctx={waitUntil(){}};
const base='https://example.workers.dev';
test('worker routes validate IDs and reject arbitrary GraphQL',()=>{
  const route=resolveRoute(new URL(base+'/api/rankings?encounter=20&page=1&difficulty=3'));
  assert.equal(route.type,'rankings');assert.equal(route.variables.difficulty,3);
  assert.match(route.query,/metric:speed/);
  assert.throws(()=>resolveRoute(new URL(base+'/api/graphql')));
  assert.throws(()=>resolveRoute(new URL(base+'/api/rankings?encounter=20&page=10')));
  assert.throws(()=>resolveRoute(new URL(base+'/api/fight?code=bad%20code&fight=1')));
});
test('worker health exposes no credentials; CORS and method restrictions work',async()=>{
  const res=await worker.fetch(new Request(base+'/api/health',{headers:{Origin:'https://pepperfran.github.io'}}),{WCL_CLIENT_ID:'secret-id',WCL_CLIENT_SECRET:'secret-value'},ctx);
  assert.equal(res.status,200);assert.equal(res.headers.get('Access-Control-Allow-Origin'),'https://pepperfran.github.io');
  assert.deepEqual(await res.json(),{configured:true,service:'raid-analytics-api'});
  assert.equal((await worker.fetch(new Request(base+'/api/health',{headers:{Origin:'https://example.com'}}),{},ctx)).status,403);
  assert.equal((await worker.fetch(new Request(base+'/api/report',{method:'POST'}),{},ctx)).status,405);
});
test('mocked OAuth + GraphQL report query protects unlisted data and returns public data',async()=>{
  const original=globalThis.fetch;
  let visibility='public';
  let calls=0;
  globalThis.fetch=async (input,init)=>{
    calls++;
    const url=String(input);
    if(url.endsWith('/oauth/token')){
      assert.match(String((init?.headers as Record<string,string>).Authorization),/^Basic /);
      return Response.json({access_token:'test-token',expires_in:3600});
    }
    assert.equal((init?.headers as Record<string,string>).Authorization,'Bearer test-token');
    assert.match(String(init?.body),/allowUnlisted:false/);
    return Response.json({data:{reportData:{report:{code:'R8avGBLr7nQDW62g',title:'Mock',visibility,fights:[]}}}});
  };
  try{
    const env={WCL_CLIENT_ID:'test-id',WCL_CLIENT_SECRET:'test-secret'};
    const req=new Request(base+'/api/report?code=R8avGBLr7nQDW62g');
    const publicResponse=await worker.fetch(req,env,ctx);
    assert.equal(publicResponse.status,200);assert.equal((await publicResponse.json() as {title:string}).title,'Mock');
    visibility='unlisted';
    const privateResponse=await worker.fetch(req,env,ctx);
    assert.equal(privateResponse.status,403);
    assert.equal(calls,3);
  }finally{globalThis.fetch=original;}
});
test('upstream connection failures identify the stage without leaking credentials',async()=>{
  const original=globalThis.fetch;
  globalThis.fetch=async()=>{throw new Error('confidential test payload');};
  try{
    const res=await worker.fetch(new Request(base+'/api/report?code=R8avGBLr7nQDW62g'),{WCL_CLIENT_ID:'other-test-id',WCL_CLIENT_SECRET:'hidden-secret'},ctx);
    assert.equal(res.status,502);
    const payload=await res.text();
    assert.match(payload,/OAuth connection failed/);
    assert.doesNotMatch(payload,/hidden-secret|confidential test payload/);
  }finally{globalThis.fetch=original;}
});
test('failed rate-limit bindings fail closed without contacting Warcraft Logs',async()=>{
  const res=await worker.fetch(new Request(base+'/api/report?code=R8avGBLr7nQDW62g'),{REQUEST_LIMIT:{limit:async()=>{throw new Error('test');}}},ctx);
  assert.equal(res.status,503);assert.match(await res.text(),/rate-limit binding is unavailable/);
});
