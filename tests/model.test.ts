import {test} from 'node:test';
import assert from 'node:assert/strict';
import {parseReportCode,normalizeApiBase,normalizeRankingPage,normalizeDetail,normalizeReport,stats,uniqueRankings,referenceMetrics,hp,duration,groupedFights} from '../src/model';
import {demoBenchmark,demoReport,demoDetails} from '../src/demo';
const code='R8avGBLr7nQDW62g';
test('report links are constrained to the intended Warcraft Logs hostname',()=>{
  assert.equal(parseReportCode(code),code);
  assert.equal(parseReportCode('https://forever.warcraftlogs.com/reports/'+code+'#fight=12'),code);
  assert.throws(()=>parseReportCode('https://forever.warcraftlogs.com.evil.example/reports/'+code));
  assert.throws(()=>parseReportCode('https://www.warcraftlogs.com/reports/'+code));
});
test('worker URLs cannot contain credentials, query or unsafe protocols',()=>{
  assert.equal(normalizeApiBase('https://example.workers.dev/'),'https://example.workers.dev');
  assert.equal(normalizeApiBase('http://localhost:8787'),'http://localhost:8787');
  assert.throws(()=>normalizeApiBase('http://example.workers.dev'));
  assert.throws(()=>normalizeApiBase('https://user:password@example.workers.dev'));
});
test('only actual boss encounters are grouped, with difficulty kept separate',()=>{
  const base={...demoReport.fights[0]};
  const r=normalizeReport({...demoReport,fights:[base,{...base,id:2,difficulty:8},{...base,id:3,encounterID:0}]});
  assert.equal(r.fights.length,2);
  assert.equal(groupedFights(r).length,2);
  assert.equal(hp({...base,kill:true}),0);
  assert.equal(duration(base),43000);
});
test('ranking shape handles report refs, deduplication, and missing duration',()=>{
  const r=normalizeRankingPage({rankings:[{rank:1,name:'A',duration:155000,report:{code,fightID:12}},{rank:2,name:'A',duration:155000,report:{code,fightID:12}},{rank:3,name:'B'}],hasMorePages:false});
  assert.equal(r.valid,true);assert.equal(r.hasMore,false);
  assert.equal(r.rankings[0].fightID,12);
  assert.equal(r.rankings[2].duration,null);
  assert.equal(uniqueRankings(r.rankings).length,2);
  assert.equal(normalizeRankingPage({error:'unexpected'}).valid,false);
});
test('missing metrics stay unknown instead of becoming artificial zero',()=>{
  const d=normalizeDetail({damage:{data:{entries:[{name:'A',total:1000},{name:'B',total:2000}]}},healing:null,deaths:{data:{entries:[]}}});
  assert.equal(d.damage,3000);assert.equal(d.healing,null);assert.equal(d.deaths,0);
  assert.equal(normalizeDetail({}).deaths,null);
  assert.equal(normalizeDetail({damage:{entries:[{name:'A'}]}}).damage,null);
});
test('statistics use valid observations and actual sample sizes',()=>{
  const s=stats([1,2,null,4,5,undefined])!;
  assert.equal(s.n,4);assert.equal(s.median,3);assert.equal(s.q1,1.75);
  const b=demoBenchmark(900001);
  assert.equal(b.rankings.length,100);
  assert.equal(referenceMetrics({...b,details:b.details.slice(0,5)}).dps?.n,5);
  assert.equal(referenceMetrics({...b,details:[]}).dps,null);
  assert.equal(referenceMetrics(b).duration?.n,100);
  assert.ok(demoDetails(demoReport.fights[0]).damage!>0);
});
