import React, {useEffect,useMemo,useRef,useState} from 'react';
import {createRoot} from 'react-dom/client';
import {Activity, ArrowLeft, ArrowRight, ArrowUpRight, BookOpen, Check, ChevronDown, CircleAlert, Clock3, Crosshair, Database, ExternalLink, Heart, LayoutDashboard, LoaderCircle, Menu, Settings, Shield, Skull, Swords, Target, Trophy, X} from 'lucide-react';
import {Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis} from 'recharts';
import {Benchmark, Fight, FightDetail, MetricStats, Report, duration, fightLink, formatCompact, formatTime, formatValue, groupedFights, hp, normalizeApiBase, normalizeDetail, parseReportCode, perSecond, referenceMetrics} from './model';
import {demoBenchmark,demoDetails,demoReport} from './demo';
import {enrichBenchmark,getBenchmark,getDetail,getHealth,getReport} from './api';
import './style.css';

type Tab='overview'|'pull'|'benchmark';
const nav=[{id:'overview' as Tab,label:'Raid overview',icon:LayoutDashboard},{id:'pull' as Tab,label:'Pull analysis',icon:Crosshair},{id:'benchmark' as Tab,label:'Benchmarks',icon:Trophy}];
const defaultApi=import.meta.env.VITE_API_BASE_URL ?? '';
const storedApi=()=>{try{return normalizeApiBase(localStorage.getItem('raid-analytics.api') || defaultApi);}catch{return '';}};
const errorText=(e:unknown)=>e instanceof Error ? e.message : 'Unexpected error.';
const isAbort=(e:unknown)=>e instanceof Error && e.name==='AbortError';
const dateLabel=(ms:number)=>ms>0?new Intl.DateTimeFormat('en-GB',{day:'numeric',month:'short',year:'numeric'}).format(ms):'';
const classColors:Record<string,string>={Warrior:'#c79c6e',Mage:'#69ccf0',Rogue:'#fff569',Hunter:'#abd473',Warlock:'#9482c9',Druid:'#ff7d0a',Shaman:'#4d94ed',Paladin:'#f58cba',Priest:'#dedfdb'};
const actorColor=(icon:string|null)=>Object.entries(classColors).find(([name])=>icon?.toLowerCase().startsWith(name.toLowerCase()))?.[1]??'#b08f55';
const getBest=(fs:Fight[])=>[...fs].sort((a,b)=>(hp(a)??101)-(hp(b)??101)||duration(a)-duration(b))[0]?.id;
function Spinner(){return <LoaderCircle className="spin" size={16}/>;}
function Empty({children}:{children:React.ReactNode}){return <div className="empty"><CircleAlert size={18}/><span>{children}</span></div>;}
function Pill({children,tone='neutral'}:{children:React.ReactNode;tone?:'neutral'|'green'|'gold'|'red'}){return <span className={'pill '+tone}><i/>{children}</span>;}
function Panel({title,subtitle,action,children,className=''}:{title:string;subtitle?:string;action?:React.ReactNode;children:React.ReactNode;className?:string}){
  return <section className={'panel '+className}><div className="panel-heading"><div><h2>{title}</h2>{subtitle&&<p>{subtitle}</p>}</div>{action}</div>{children}</section>;
}
function MetricCard({label,value,detail,icon:Icon,tone='gold'}:{label:string;value:string;detail:string;icon:typeof Activity;tone?:string}){
  return <div className="metric-card"><div className="metric-top"><span>{label}</span><Icon size={17} className={'metric-icon '+tone}/></div><strong>{value}</strong><small>{detail}</small></div>;
}
function Delta({value,stat,kind,kill}:{value:number|null;stat:MetricStats|null;kind:'duration'|'dps'|'hps'|'deaths';kill:boolean}){
  if(value==null||!stat||stat.median===0||(kind==='duration'&&!kill)) return <span className="muted">—</span>;
  const d=(value/stat.median-1)*100;
  const tone=kind==='hps'?'neutral':kind==='dps'?(d>=0?'good':'bad'):(d<=0?'good':'bad');
  return <span className={'delta '+tone}>{d>0?'+':''}{d.toFixed(1)}%</span>;
}
function Comparison({fight,detail,benchmark}:{fight:Fight;detail:FightDetail|null;benchmark:Benchmark|null}){
  const m=referenceMetrics(benchmark), rows=[
    {label:'Fight duration',kind:'duration' as const,value:duration(fight),stat:m.duration,fmt:formatTime},
    {label:'Raid DPS',kind:'dps' as const,value:detail?perSecond(detail.damage,duration(fight)):null,stat:m.dps,fmt:(v:number|null)=>formatValue(v,0)},
    {label:'Effective HPS',kind:'hps' as const,value:detail?perSecond(detail.healing,duration(fight)):null,stat:m.hps,fmt:(v:number|null)=>formatValue(v,0)},
    {label:'Recorded deaths',kind:'deaths' as const,value:detail?.deaths??null,stat:m.deaths,fmt:(v:number|null)=>formatValue(v,1)}
  ];
  return <><div className="table-wrap"><table className="comparison"><thead><tr><th>Metric</th><th>Selected pull</th><th>Reference median</th><th>Δ</th></tr></thead><tbody>
    {rows.map(r=><tr key={r.kind}><td>{r.label}</td><td className="numeric">{r.fmt(r.value)}</td><td><span className="numeric">{r.fmt(r.stat?.median??null)}</span>{r.stat&&<small className="sample">n={r.stat.n}</small>}</td><td><Delta value={r.value} stat={r.stat} kind={r.kind} kill={fight.kill}/></td></tr>)}
  </tbody></table></div><p className="fine-note">{fight.kill?'Compared with ranked speed kills.':'Wipe duration is displayed for context, not scored against kill duration.'} DPS and HPS are full-fight averages; phase and composition differences can confound comparison.</p></>;
}
function ProgressChart({fights,selected,onSelect}:{fights:Fight[];selected:number;onSelect:(id:number)=>void}){
  const chart=fights.map((f,i)=>({pull:i+1,remaining:hp(f),id:f.id,selected:f.id===selected,duration:formatTime(duration(f)),kill:f.kill}));
  if(!chart.some(f=>f.remaining!==null))return <Empty>Boss health was not provided for these fights.</Empty>;
  return <div className="chart-shell"><ResponsiveContainer width="100%" height={235}>
    <AreaChart data={chart} margin={{top:15,left:-20,right:12,bottom:0}} onClick={state=>{const f=state?.activePayload?.[0]?.payload;if(f?.id!=null)onSelect(f.id);}}>
     <defs><linearGradient id="hpfill" x1="0" x2="0" y1="0" y2="1"><stop offset="0%" stopColor="#c6a05d" stopOpacity={.27}/><stop offset="100%" stopColor="#c6a05d" stopOpacity={.015}/></linearGradient></defs>
     <CartesianGrid stroke="#37342e" strokeDasharray="3 5" vertical={false}/>
     <XAxis dataKey="pull" tick={{fill:'#969184',fontSize:11}} tickLine={false} axisLine={{stroke:'#3d392f'}} tickFormatter={v=>'#'+v}/>
     <YAxis domain={[0,100]} ticks={[0,25,50,75,100]} tickFormatter={v=>v+'%'} tick={{fill:'#969184',fontSize:11}} tickLine={false} axisLine={false}/>
     <Tooltip contentStyle={{background:'#1e1c18',border:'1px solid #6c5735',borderRadius:5,color:'#eee6d4'}} labelStyle={{color:'#ceb685'}} labelFormatter={v=>'Pull #'+v} formatter={v=>[v==null?'—':Number(v).toFixed(1)+'%','Boss HP remaining']}/>
     <Area type="linear" dataKey="remaining" stroke="#d7ad68" strokeWidth={2.2} fill="url(#hpfill)" connectNulls={false} dot={{fill:'#272019',stroke:'#c19a5e',strokeWidth:1.5,r:3}} activeDot={{r:5,stroke:'#ffe2a9',fill:'#b99758'}} isAnimationActive={false}/>
    </AreaChart>
  </ResponsiveContainer><div className="chart-legend"><span><i/>Boss HP remaining</span><span className="muted">Lower is better · click a pull to inspect</span></div></div>;
}
function PullTable({fights,selected,onSelect,maxRows=1000}:{fights:Fight[];selected:number;onSelect:(id:number)=>void;maxRows?:number}){
  return <div className="table-wrap"><table><thead><tr><th>Pull</th><th>Result</th><th>Duration</th><th>Boss HP</th><th><span className="sr-only">Inspect</span></th></tr></thead><tbody>
  {fights.slice(0,maxRows).map((f,i)=><tr key={f.id} className={f.id===selected?'selected-row':''} onClick={()=>onSelect(f.id)}>
    <td className="pull-num"><button className="table-button" onClick={e=>{e.stopPropagation();onSelect(f.id);}}>#{i+1}</button></td><td><span className={'result '+(f.kill?'win':'wipe')}><i/>{f.kill?'Kill':'Wipe'}</span></td><td className="numeric">{formatTime(duration(f))}</td><td><div className="hp-cell"><div className="hp-track"><i style={{width:(hp(f)??0)+'%'}}/></div><span className="numeric">{hp(f)==null?'—':hp(f)!.toFixed(1)+'%'}</span></div></td><td><ArrowRight size={14} className="muted"/></td>
  </tr>)}
  </tbody></table></div>;
}
function ActorList({actors,time}:{actors:FightDetail['players'];time:number}){
  if(!actors.length)return <Empty>No actor-level table data available.</Empty>;
  const max=actors[0].total;
  return <div className="actor-list">{actors.map((a,i)=><div className="actor" key={a.name+i}><div><span className="rank">{i+1}</span><span className="actor-name" style={{color:actorColor(a.icon)}}>{a.name}</span><strong className="numeric">{formatValue(perSecond(a.total,time))}</strong></div><div className="actor-track"><span style={{width:(max>0?a.total/max*100:0)+'%',background:actorColor(a.icon)}}/></div></div>)}</div>;
}

function App(){
 const [tab,setTab]=useState<Tab>('overview');
 const [apiBase,setApiBase]=useState(storedApi);
 const [report,setReport]=useState<Report>(demoReport);
 const [reportInput,setReportInput]=useState('');
 const [groupKey,setGroupKey]=useState('900001:3');
 const [selected,setSelected]=useState(getBest(demoReport.fights.filter(f=>f.encounterID===900001))??1);
 const [detail,setDetail]=useState<FightDetail|null>(null);
 const [benchmark,setBenchmark]=useState<Benchmark|null>(null);
 const [partition,setPartition]=useState('');
 const [size,setSize]=useState('');
 const [busy,setBusy]=useState(false);
 const [detailBusy,setDetailBusy]=useState(false);
 const [benchBusy,setBenchBusy]=useState(false);
 const [enrichBusy,setEnrichBusy]=useState(false);
 const [enrichMessage,setEnrichMessage]=useState('');
 const [reportError,setReportError]=useState('');
 const [detailError,setDetailError]=useState('');
 const [benchError,setBenchError]=useState('');
 const [settings,setSettings]=useState(false);
 const [apiDraft,setApiDraft]=useState(apiBase);
 const [settingsMsg,setSettingsMsg]=useState('');
 const [healthBusy,setHealthBusy]=useState(false);
 const [mobile,setMobile]=useState(false);
 const [rankingPage,setRankingPage]=useState(0);
 const [actorType,setActorType]=useState<'damage'|'healing'>('damage');
 const [connection,setConnection]=useState<'unverified'|'connected'>('unverified');
 const reportAbort=useRef<AbortController|null>(null);
 const enrichAbort=useRef<AbortController|null>(null);
 const benchAbort=useRef<AbortController|null>(null);
 const demo=report.code==='DEMO';
 const groups=useMemo(()=>groupedFights(report),[report]);
 const group=groups.find(g=>g.key===groupKey)??groups[0];
 const fights=group?.fights??[];
 const fight=fights.find(f=>f.id===selected)??fights[0];
 const idx=fights.findIndex(f=>f.id===fight?.id);
 const bestHp=fights.reduce<number|null>((best,f)=>hp(f)==null?best:best==null?hp(f):Math.min(best,hp(f)!),null);
 const kills=fights.filter(f=>f.kill).length;
 const bestFight=fights.find(f=>f.id===getBest(fights));
 const stats=referenceMetrics(benchmark);
 const firstDeath=detail?.deathEvents.find(d=>d.offset!=null)?.offset??null;

 function resetSelection(r:Report, preferred?:number){
   enrichAbort.current?.abort();benchAbort.current?.abort();
   setReport(r);const gs=groupedFights(r),g=gs.find(a=>a.fights.some(f=>f.id===preferred))??gs[0];
   setGroupKey(g?.key??'');setSelected(preferred!=null&&g?.fights.some(f=>f.id===preferred)?preferred:getBest(g?.fights??[])??0);
   setPartition('');setSize('');setReportError('');setDetail(null);setBenchmark(null);setTab('overview');
 }
 function selectGroup(key:string){
   enrichAbort.current?.abort();setGroupKey(key);setSelected(getBest(groups.find(g=>g.key===key)?.fights??[])??0);
   setBenchmark(null);setDetail(null);setRankingPage(0);
 }
 function selectPull(id:number){setSelected(id);setTab('pull');}
 async function openReport(e:React.FormEvent){
   e.preventDefault();setReportError('');
   let code:string;try{code=parseReportCode(reportInput);}catch(e){setReportError(errorText(e));return;}
   if(!apiBase){setSettingsMsg('Connect a Worker to analyse real Warcraft Logs reports.');setApiDraft(apiBase);setSettings(true);return;}
   reportAbort.current?.abort();const ctrl=new AbortController();reportAbort.current=ctrl;setBusy(true);
   try{const r=await getReport(apiBase,code,ctrl.signal);if(!ctrl.signal.aborted){const preferred=reportInput.match(/(?:[?#&])fight=(\d+)/)?.[1];resetSelection(r,preferred?Number(preferred):undefined);setConnection('connected');}}
   catch(e){if(!isAbort(e))setReportError(errorText(e));}
   finally{if(!ctrl.signal.aborted)setBusy(false);}
 }
 function showDemo(){reportAbort.current?.abort();setBusy(false);setReportInput('');resetSelection(demoReport);const g=groupedFights(demoReport)[0];const f=g.fights.find(f=>f.id===getBest(g.fights));if(f)setDetail(demoDetails(f));setBenchmark(demoBenchmark(g.encounterID));}
 useEffect(()=>{
   setDetail(null);setDetailError('');if(!fight){setDetailBusy(false);return;}
   if(demo){setDetail(demoDetails(fight));setDetailBusy(false);return;}
   const ctrl=new AbortController();setDetailBusy(true);
   getDetail(apiBase,report.code,fight.id,ctrl.signal).then(p=>{if(!ctrl.signal.aborted)setDetail(normalizeDetail(p,fight));}).catch(e=>{if(!isAbort(e)&&!ctrl.signal.aborted)setDetailError(errorText(e));}).finally(()=>{if(!ctrl.signal.aborted)setDetailBusy(false);});
   return ()=>ctrl.abort();
 },[apiBase,report.code,fight?.id,demo]);
 async function loadBenchmark(){
   if(!group)return;
   benchAbort.current?.abort();enrichAbort.current?.abort();setEnrichBusy(false);setEnrichMessage('');setBenchError('');setRankingPage(0);
   if(demo){setBenchmark(demoBenchmark(group.encounterID));setBenchBusy(false);return;}
   const ctrl=new AbortController();benchAbort.current=ctrl;setBenchmark(null);setBenchBusy(true);
   try{const b=await getBenchmark(apiBase,group.encounterID,group.difficulty,size,partition,ctrl.signal);if(!ctrl.signal.aborted)setBenchmark(b);}
   catch(e){if(!isAbort(e)&&!ctrl.signal.aborted)setBenchError(errorText(e));}
   finally{if(!ctrl.signal.aborted)setBenchBusy(false);}
 }
 useEffect(()=>{void loadBenchmark();return()=>{benchAbort.current?.abort();enrichAbort.current?.abort();};},[apiBase,report.code,group?.key,partition,size,demo]);
 async function buildPerformance(){
   if(!benchmark||demo||enrichBusy)return;
   const ctrl=new AbortController();enrichAbort.current=ctrl;setEnrichBusy(true);setEnrichMessage('Fetching ranked public combat tables…');setBenchError('');
   const seed=benchmark;
   try{const r=await enrichBenchmark(apiBase,seed,(details,completed)=>{if(!ctrl.signal.aborted){setBenchmark(b=>b?{...b,details}:b);setEnrichMessage('Processed '+completed+' additional references. '+details.length+' combat tables available.');}},ctrl.signal);
     if(!ctrl.signal.aborted)setEnrichMessage('Finished: '+r.details.length+' of '+seed.rankings.length+' ranked combat tables available.'+(r.unavailable?' '+r.unavailable+' unavailable.':''));
   }catch(e){if(!ctrl.signal.aborted)setEnrichMessage('Paused: '+errorText(e)+' Partial results are retained.');}
   finally{if(!ctrl.signal.aborted)setEnrichBusy(false);}
 }
 function stopPerformance(){enrichAbort.current?.abort();setEnrichBusy(false);setEnrichMessage('Paused. Available reference data retained.');}
 function openSettings(){setApiDraft(apiBase);setSettingsMsg('');setSettings(true);}
 async function saveSettings(){try{const next=normalizeApiBase(apiDraft);localStorage.setItem('raid-analytics.api',next);setApiBase(next);setConnection('unverified');setSettings(false);}catch(e){setSettingsMsg(errorText(e));}}
 async function testConnection(){setHealthBusy(true);setSettingsMsg('');try{const next=normalizeApiBase(apiDraft);const result=await getHealth(next) as {configured?:boolean};setSettingsMsg(result.configured?'Worker reachable; credentials are configured. Live access will be tested when opening a report.':'Worker reachable, but Warcraft Logs credentials are missing.');}catch(e){setSettingsMsg(errorText(e));}finally{setHealthBusy(false);}}
 const navigate=(t:Tab)=>{setTab(t);setMobile(false);window.scrollTo({top:0,behavior:'smooth'});};
 const benchmarkAction=<button className="button text-button" onClick={()=>navigate('benchmark')}>View benchmark <ArrowRight size={14}/></button>;
 const detailAction=<button className="button text-button" onClick={()=>navigate('pull')}>Inspect pull <ArrowRight size={14}/></button>;
 const comparisonTitle=selected?('Pull #'+(idx+1)+' vs. reference'):'Reference comparison';
 return <div className="app">
  <header className="mobile-header"><button className="icon-btn" onClick={()=>setMobile(!mobile)} aria-label="Toggle navigation"><Menu size={23}/></button><span>RAID <b>ANALYTICS</b></span><button className="icon-btn" onClick={openSettings} aria-label="Settings"><Settings size={19}/></button></header>
  <aside className={'sidebar '+(mobile?'mobile-open':'')}>
   <a className="brand" href="#" onClick={e=>{e.preventDefault();navigate('overview');}}><span className="brand-emblem"><Swords size={29} strokeWidth={1.6}/></span><div><h1>RAID <span>ANALYTICS</span></h1><p>WARCRAFT LOGS · FOREVER</p></div></a>
   <div className="nav-label">ANALYSIS</div>
   <nav>{nav.map(({id,label,icon:Icon})=><button key={id} onClick={()=>navigate(id)} className={'nav-link '+(tab===id?'active':'')}><Icon size={18} strokeWidth={1.8}/>{label}{tab===id&&<span className="nav-active-mark"/>}</button>)}</nav>
   <div className="side-bottom"><button className="nav-link" onClick={openSettings}><Settings size={18}/>Settings</button><a className="nav-link" href="https://github.com/pepperfran/raid-analytics" target="_blank" rel="noreferrer"><BookOpen size={18}/>Documentation <ExternalLink size={12}/></a>
    <div className="side-status"><div><span className={'status-dot '+(connection==='connected'?'online':'')}/><span>{connection==='connected'?'Live API connected':apiBase?'Worker configured':'Demo mode'}</span></div><small>{apiBase?'Public reports only':'Connect Warcraft Logs in Settings'}</small></div>
   </div>
  </aside>
  {mobile&&<button className="mobile-overlay" onClick={()=>setMobile(false)} aria-label="Close navigation"/>}
  <main>
   <div className="topbar"><div className="breadcrumbs"><Shield size={15}/><span>Encounter analytics</span><ChevronDown size={12}/><span>{tab==='overview'?'Overview':tab==='pull'?'Pull analysis':'Benchmark'}</span></div><button className="button subtle" onClick={openSettings}><Settings size={15}/>API settings</button></div>
   <div className="main-content">
    <div className="page-title"><div><h1>{tab==='overview'?'Raid overview':tab==='pull'?'Pull analysis':'Encounter benchmarks'}</h1><p>{tab==='overview'?'Understand progression, identify weaknesses, and compare your raid.':tab==='pull'?'Inspect an individual attempt and compare it with ranked kills.':'Compare against the 100 fastest ranked kills for the selected encounter.'}</p></div><Pill tone={demo?'gold':'green'}>{demo?'DEMO DATA':'LIVE REPORT'}</Pill></div>
    <form className="report-bar" onSubmit={openReport}><label className="report-input"><span><Database size={16}/> WARCRAFT LOGS REPORT</span><input aria-label="Warcraft Logs report link or code" placeholder="https://forever.warcraftlogs.com/reports/…" value={reportInput} onChange={e=>setReportInput(e.target.value)}/></label><button className="button primary" disabled={busy||!reportInput.trim()} type="submit">{busy?<Spinner/>:<Crosshair size={16}/>} Analyse report</button><button type="button" className="button subtle" onClick={showDemo}>Load demo</button></form>
    {reportError&&<div className="notice error"><CircleAlert size={17}/>{reportError}</div>}
    {demo&&<div className="notice demo-notice"><BookOpen size={16}/><span>Interactive example with synthetic data. Connect your API to analyse real reports.</span><button className="inline-btn" onClick={openSettings}>Connect API <ArrowUpRight size={14}/></button></div>}
    <section className="encounter-banner"><div className="encounter-art"><div className="rune-circle r1"/><div className="rune-circle r2"/><Swords size={112} strokeWidth={.65}/></div><div className="encounter-copy"><div className="encounter-meta"><span>{report.zone?.name??'Raid report'}</span><i/><span>{dateLabel(report.startTime)||'Combat log'}</span></div><h2>{group?.name??'No boss encounters'}</h2><p>{report.title}</p><div className="encounter-controls"><label>Encounter <select value={group?.key??''} onChange={e=>selectGroup(e.target.value)} aria-label="Select encounter">{groups.map(g=><option key={g.key} value={g.key}>{g.name} · {g.fights.length} pull{g.fights.length===1?'':'s'}{g.difficulty!=null?' · D'+g.difficulty:''}</option>)}</select></label>{fight&&<label>Selected pull <select value={fight.id} onChange={e=>setSelected(Number(e.target.value))} aria-label="Select pull">{fights.map((f,i)=><option key={f.id} value={f.id}>#{i+1} · {f.kill?'Kill':(hp(f)?.toFixed(1)??'—')+'% HP'} · {formatTime(duration(f))}</option>)}</select></label>}</div></div>{!demo&&<a className="report-link" href={'https://forever.warcraftlogs.com/reports/'+report.code} target="_blank" rel="noreferrer"><ExternalLink size={15}/> Source report</a>}</section>
    {!group||!fight?<Empty>This report contains no compatible boss fights.</Empty>:<>
    {tab==='overview'&&<>
      <div className="metrics"><MetricCard label="Total attempts" value={String(fights.length)} detail={kills+' kills · '+(fights.length-kills)+' wipes'} icon={Swords}/><MetricCard label="Best boss HP" value={bestHp==null?'—':bestHp.toFixed(1)+'%'} detail={bestFight?'Best attempt · '+formatTime(duration(bestFight)):'Not reported'} icon={Target} tone="green"/><MetricCard label="Selected duration" value={formatTime(duration(fight))} detail={'Pull #'+(idx+1)+' · '+(fight.kill?'Kill':'Wipe')} icon={Clock3}/><MetricCard label="Top-100 median" value={formatTime(stats.duration?.median)} detail={stats.duration?'n='+stats.duration.n+' ranked kills':'Awaiting reference data'} icon={Trophy}/></div>
      <div className="overview-grid"><Panel title="Progression" subtitle="Boss health remaining at the end of each attempt" action={<span className="small-tag"><Activity size={13}/> {fights.length} pulls</span>} className="chart-panel"><ProgressChart fights={fights} selected={fight.id} onSelect={selectPull}/></Panel><Panel title="Selected pull" subtitle={'Attempt #'+(idx+1)} action={<Pill tone={fight.kill?'green':'red'}>{fight.kill?'KILL':'WIPE'}</Pill>}><div className="selected-detail"><div className="large-health"><span>Boss HP remaining</span><strong>{hp(fight)==null?'—':hp(fight)!.toFixed(1)+'%'}</strong><div className="large-hp-track"><span style={{width:(hp(fight)??0)+'%'}}/></div></div><div className="quick-metric"><span><Clock3 size={15}/> Duration</span><strong>{formatTime(duration(fight))}</strong></div><div className="quick-metric"><span><Skull size={15}/> Deaths</span><strong>{detailBusy?'…':formatValue(detail?.deaths)}</strong></div><div className="quick-metric"><span><Activity size={15}/> Raid DPS</span><strong>{detailBusy?'…':formatValue(detail?perSecond(detail.damage,duration(fight)):null)}</strong></div>{detailError&&<p className="fine-note error-text">{detailError}</p>}{detailAction}</div></Panel></div>
      <div className="overview-grid lower"><Panel title="Pull history" subtitle="Select an attempt for detailed analysis"><PullTable fights={fights} selected={fight.id} onSelect={selectPull}/></Panel><Panel title={comparisonTitle} subtitle={'Fastest ranked kills · '+(benchmark?benchmark.rankings.length:'—')+' / 100'} action={benchmarkAction}>{benchBusy?<div className="loading"><Spinner/>Loading rankings…</div>:benchError?<Empty>{benchError}</Empty>:<Comparison fight={fight} detail={detail} benchmark={benchmark}/>}</Panel></div>
    </>}
    {tab==='pull'&&<>
      <div className="pull-toolbar"><button className="button subtle" disabled={idx<=0} onClick={()=>setSelected(fights[idx-1].id)}><ArrowLeft size={16}/> Previous</button><div><h2>Pull #{idx+1}</h2><Pill tone={fight.kill?'green':'red'}>{fight.kill?'KILL':'WIPE'}</Pill></div><button className="button subtle" disabled={idx>=fights.length-1} onClick={()=>setSelected(fights[idx+1].id)}>Next <ArrowRight size={16}/></button>{!demo&&<a className="button subtle" href={fightLink(report.code,fight.id)} target="_blank" rel="noreferrer">Open log <ExternalLink size={14}/></a>}</div>
      <div className="metrics"><MetricCard label="Duration" value={formatTime(duration(fight))} detail={'Boss HP: '+(hp(fight)?.toFixed(1)??'—')+'%'} icon={Clock3}/><MetricCard label="Raid DPS" value={formatValue(detail?perSecond(detail.damage,duration(fight)):null)} detail={'Damage '+formatCompact(detail?.damage)} icon={Swords}/><MetricCard label="Effective HPS" value={formatValue(detail?perSecond(detail.healing,duration(fight)):null)} detail={'Healing '+formatCompact(detail?.healing)} icon={Heart} tone="green"/><MetricCard label="Recorded deaths" value={formatValue(detail?.deaths)} detail={'First death '+formatTime(firstDeath)} icon={Skull} tone="red"/></div>
      {detailBusy&&<div className="notice"><Spinner/>Loading combat tables…</div>}{detailError&&<div className="notice error"><CircleAlert size={16}/>{detailError}</div>}
      <div className="overview-grid"><Panel title="Performance comparison" subtitle="Selected attempt versus the speed-kill cohort" action={benchmarkAction}><Comparison fight={fight} detail={detail} benchmark={benchmark}/></Panel><Panel title="Combat observations" subtitle="Descriptive signals, not inferred mechanic failures"><div className="observation-list"><div><span className="observation-icon"><Crosshair size={17}/></span><div><strong>{fight.kill?'Boss defeated':hp(fight)==null?'Boss progress unknown':hp(fight)!.toFixed(1)+'% HP remained'}</strong><p>{fight.kill?'Kill duration can be compared with the reference cohort.':'Phase-specific benchmarks require encounter mechanics definitions.'}</p></div></div><div><span className="observation-icon"><Skull size={17}/></span><div><strong>{firstDeath!=null?'First death at '+formatTime(firstDeath):'First death time unavailable'}</strong><p>Death rows describe recorded events; causality requires reviewing the combat log.</p></div></div><div><span className="observation-icon"><Trophy size={17}/></span><div><strong>{stats.dps?.n??0} DPS references</strong><p>Compare like-for-like raid sizes, difficulty and ranking partition.</p></div></div></div></Panel></div>
      <div className="overview-grid lower"><Panel title="Player throughput" subtitle="Full-fight per-second averages" action={<div className="segmented"><button className={actorType==='damage'?'on':''} onClick={()=>setActorType('damage')}>DPS</button><button className={actorType==='healing'?'on':''} onClick={()=>setActorType('healing')}>HPS</button></div>}><ActorList actors={actorType==='damage'?detail?.players??[]:detail?.healers??[]} time={duration(fight)}/></Panel><Panel title="Death events" subtitle="In chronological order when timestamps are available">{detail?.deathEvents.length?<div className="table-wrap"><table><thead><tr><th>Time</th><th>Player</th><th>Last ability</th></tr></thead><tbody>{detail.deathEvents.map((d,i)=><tr key={i}><td className="numeric">{formatTime(d.offset)}</td><td>{d.name}</td><td>{d.cause??'—'}</td></tr>)}</tbody></table></div>:<Empty>{detail?.deaths===0?'No recorded deaths.':'No readable death events available.'}</Empty>}</Panel></div>
    </>}
    {tab==='benchmark'&&<>
      <div className="benchmark-filter"><div><Trophy size={20}/><div><h3>Top 100 speed rankings</h3><p>Worldwide · same encounter and difficulty</p></div></div><label>Raid size<select aria-label="Benchmark raid size" value={size} disabled={demo} onChange={e=>setSize(e.target.value)}><option value="">API default</option>{[10,20,25,40].map(n=><option key={n}>{n}</option>)}</select></label><label>Partition<select aria-label="Benchmark ranking partition" value={partition} disabled={demo} onChange={e=>setPartition(e.target.value)}><option value="">Latest (API default)</option>{Array.from({length:10},(_,i)=><option key={i+1} value={i+1}>Partition {i+1}</option>)}</select></label><button className="button subtle" disabled={benchBusy} onClick={()=>void loadBenchmark()}>{benchBusy?<Spinner/>:<Activity size={15}/>} Refresh</button></div>
      <p className="fine-note">The leaderboard defaults to the latest ranking partition and API-default raid size. Verify these match the report before drawing conclusions. Ranked entries may represent each guild's best time rather than every recorded kill.</p>
      {benchError&&<div className="notice error"><CircleAlert size={16}/>{benchError}</div>}{benchmark?.warning&&<div className="notice"><CircleAlert size={16}/>{benchmark.warning}</div>}
      <div className="metrics"><MetricCard label="Ranked cohort" value={(benchmark?.rankings.length??0)+' / 100'} detail={benchBusy?'Loading…':'Unique leaderboard entries'} icon={Trophy}/><MetricCard label="Fastest time" value={formatTime(stats.duration?.min)} detail={'n='+ (stats.duration?.n??0)+' valid times'} icon={Clock3}/><MetricCard label="Median time" value={formatTime(stats.duration?.median)} detail={'IQR '+formatTime(stats.duration?.q1)+' – '+formatTime(stats.duration?.q3)} icon={Activity}/><MetricCard label="Combat tables" value={(benchmark?.details.length??0)+' / '+(benchmark?.rankings.length??0)} detail="Fetched ranked references" icon={Database}/></div>
      <Panel title="Performance reference" subtitle="Computed from combat tables for the fastest ranked kills" action={!demo&&<button className="button primary" disabled={!benchmark?.rankings.length||benchBusy} onClick={enrichBusy?stopPerformance:()=>void buildPerformance()}>{enrichBusy?<Spinner/>:<Database size={16}/>} {enrichBusy?'Pause':'Fetch combat tables'}</button>}>
        {!demo&&<p className="fine-note">Speed statistics load first. Fetch combat tables to calculate DPS, healing and deaths for the top 100; this may take several minutes and can be paused at the API quota.</p>}
        {enrichMessage&&<div className="notice">{enrichBusy&&<Spinner/>}{enrichMessage}</div>}
        <Comparison fight={fight} detail={detail} benchmark={benchmark}/>
      </Panel>
      <Panel title="Speed leaderboard" subtitle={demo?'Synthetic example rankings, not actual Warcraft Logs data':benchmark?'Rankings retrieved '+new Date(benchmark.generatedAt).toLocaleString():'Ranked kills'} action={<span className="small-tag"><Trophy size={14}/> {benchmark?.rankings.length??0} entries</span>}>
        {benchBusy?<div className="loading"><Spinner/>Loading speed leaderboard…</div>:benchmark?.rankings.length?<><div className="table-wrap"><table><thead><tr><th>Rank</th><th>Guild / raid</th><th>Duration</th><th>Combat data</th><th>Report</th></tr></thead><tbody>{benchmark.rankings.slice(rankingPage*15,(rankingPage+1)*15).map(r=><tr key={r.rank+':'+r.code+':'+r.fightID}><td><span className={'ranking-no '+(r.rank<=3?'podium':'')}>#{r.rank}</span></td><td>{r.name}</td><td className="numeric">{formatTime(r.duration)}</td><td>{benchmark.details.some(d=>d.ranking.rank===r.rank)?<span className="good">Available</span>:<span className="muted">{r.code&&r.fightID?'Not fetched':'No linked log'}</span>}</td><td>{!demo&&r.code&&r.fightID?<a href={fightLink(r.code,r.fightID)} target="_blank" rel="noreferrer" className="external">View <ExternalLink size={13}/></a>:<span className="muted">—</span>}</td></tr>)}</tbody></table></div><div className="pagination"><span>Showing {rankingPage*15+1}–{Math.min((rankingPage+1)*15,benchmark.rankings.length)} of {benchmark.rankings.length}</span><button className="button subtle" disabled={!rankingPage} onClick={()=>setRankingPage(n=>n-1)} aria-label="Previous rankings"><ArrowLeft size={15}/></button><button className="button subtle" disabled={(rankingPage+1)*15>=benchmark.rankings.length} onClick={()=>setRankingPage(n=>n+1)} aria-label="Next rankings"><ArrowRight size={15}/></button></div></>:<Empty>No ranked reference entries available.</Empty>}
      </Panel>
    </>}
    </>}
    <footer><span>Raid Analytics · v0.1.0</span><span>Unofficial community project. Warcraft Logs data subject to its API terms.</span><a href="https://github.com/pepperfran/raid-analytics" target="_blank" rel="noreferrer">GitHub <ExternalLink size={12}/></a></footer>
   </div>
  </main>
  {settings&&<div className="modal-backdrop" onClick={()=>setSettings(false)}><div className="modal" role="dialog" aria-modal="true" aria-labelledby="settings-heading" onClick={e=>e.stopPropagation()}><div className="modal-head"><div className="modal-icon"><Settings size={22}/></div><div><h2 id="settings-heading">API connection</h2><p>Connect your own Cloudflare Worker.</p></div><button className="icon-btn" aria-label="Close settings" onClick={()=>setSettings(false)}><X size={21}/></button></div><label className="settings-input">Worker base URL<input autoFocus placeholder="https://raid-analytics-api.example.workers.dev" value={apiDraft} onChange={e=>setApiDraft(e.target.value)}/></label><div className="settings-hint"><Shield size={18}/><p>Warcraft Logs credentials stay in Cloudflare Worker secrets. Never paste the client secret into this application or commit it to GitHub.</p></div>{settingsMsg&&<p className="notice">{settingsMsg}</p>}<a className="external" href="https://github.com/pepperfran/raid-analytics#connect-to-warcraft-logs" target="_blank" rel="noreferrer">Setup guide <ExternalLink size={14}/></a><div className="modal-actions"><button className="button subtle" disabled={healthBusy} onClick={()=>void testConnection()}>{healthBusy?<Spinner/>:<Activity size={15}/>} Test connection</button><button className="button primary" onClick={()=>void saveSettings()}><Check size={16}/> Save connection</button></div></div></div>}
 </div>;
}
createRoot(document.getElementById('root')!).render(<App/>);
