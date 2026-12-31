export type Fight = {
  id: number; encounterID: number; name: string; startTime: number; endTime: number;
  kill: boolean; bossPercentage: number | null; difficulty: number | null; friendlyPlayers?: number[];
};
export type Report = {code: string; title: string; startTime: number; endTime: number; zone?: {id: number; name: string}; fights: Fight[]};
export type Actor = {name: string; total: number; icon: string | null};
export type Death = {name: string; offset: number | null; cause: string | null};
export type FightDetail = {damage: number | null; healing: number | null; deaths: number | null; players: Actor[]; healers: Actor[]; deathEvents: Death[]};
export type Ranking = {rank: number; name: string; duration: number | null; code: string | null; fightID: number | null};
export type RankedDetail = {ranking: Ranking; duration: number; dps: number | null; hps: number | null; deaths: number | null};
export type Benchmark = {rankings: Ranking[]; details: RankedDetail[]; pages: number; warning?: string; generatedAt: number};
export type MetricStats = {n: number; median: number; min: number; max: number; q1: number; q3: number};

export const duration = (fight: Fight) => Math.max(0, fight.endTime - fight.startTime);
export const formatTime = (ms: number | null | undefined) => {
  if (ms == null || !Number.isFinite(ms)) return '—';
  const sec = Math.max(0, Math.round(ms / 1000));
  return Math.floor(sec / 60) + ':' + String(sec % 60).padStart(2, '0');
};
export const formatValue = (n: number | null | undefined, digits = 0) =>
  n == null || !Number.isFinite(n) ? '—' : n.toLocaleString('en-US', {maximumFractionDigits: digits, minimumFractionDigits: digits});
export const formatCompact = (n: number | null | undefined) => n == null || !Number.isFinite(n) ? '—' : Intl.NumberFormat('en-US',{notation:'compact',maximumFractionDigits:1}).format(n);
export const perSecond = (total: number | null, time: number) => total != null && time > 0 ? total / (time / 1000) : null;
export const hp = (fight: Fight) => fight.kill ? 0 : fight.bossPercentage;
export function parseReportCode(value: string) {
  const input = value.trim();
  if (/^[A-Za-z0-9]{8,24}$/.test(input)) return input;
  try {
    const url = new URL(input);
    if (url.protocol !== 'https:' || url.hostname !== 'forever.warcraftlogs.com') throw Error();
    const code = url.pathname.match(/^\/reports\/([A-Za-z0-9]{8,24})\/?$/)?.[1];
    if (code) return code;
  } catch { /* invalid link */ }
  throw new Error('Enter a Warcraft Logs Forever report URL or report code.');
}
export function normalizeApiBase(value: string) {
  if (!value.trim()) return '';
  const url = new URL(value.trim());
  if (url.username || url.password || url.search || url.hash) throw new Error('Use the Worker base URL, without credentials or query parameters.');
  if (url.protocol !== 'https:' && !(url.protocol === 'http:' && ['localhost','127.0.0.1'].includes(url.hostname))) throw new Error('Enter an HTTPS Worker URL.');
  return url.href.replace(/\/$/,'');
}
function record(input: unknown): Record<string, unknown> | null {
  if (typeof input === 'string') { try { return record(JSON.parse(input)); } catch { return null; } }
  return input != null && typeof input === 'object' && !Array.isArray(input) ? input as Record<string, unknown> : null;
}
function numeric(input: unknown): number | null {
  if (typeof input === 'number' && Number.isFinite(input)) return input;
  if (typeof input === 'string' && input.trim() && Number.isFinite(Number(input))) return Number(input);
  return null;
}
const string = (x: unknown) => typeof x === 'string' && x.trim() ? x : null;
function tableEntries(table: unknown): unknown[] | null {
  if (Array.isArray(table)) return table;
  const item = record(table); if (!item) return null;
  if (Array.isArray(item.entries)) return item.entries;
  if ('data' in item) return tableEntries(item.data);
  return null;
}
function actorTable(table: unknown): {actors: Actor[]; total: number | null} {
  const entries = tableEntries(table);
  if (!entries) return {actors:[],total:null};
  const actors = entries.flatMap(row => {
    const item = record(row); if (!item) return [];
    const amount = numeric(item.total);
    if (amount === null || amount < 0) return [];
    return [{name:string(item.name) ?? 'Unknown actor',total:amount,icon:string(item.icon)}];
  }).sort((a,b)=>b.total-a.total);
  return {actors,total:entries.length === actors.length ? actors.reduce((n,a)=>n+a.total,0) : null};
}
export function normalizeDetail(payload: unknown, fight?: Fight): FightDetail {
  const source = record(payload) ?? {};
  const d = actorTable(source.damage), h = actorTable(source.healing);
  const deathRows = tableEntries(source.deaths);
  const deathEvents: Death[] = (deathRows ?? []).flatMap(row => {
    const item = record(row); if (!item) return [];
    const t = numeric(item.timestamp ?? item.time);
    const offset = t != null && fight && t >= fight.startTime && t <= fight.endTime ? t - fight.startTime :
      t != null && fight && t >= 0 && t <= duration(fight) ? t : null;
    const ability = record(item.ability);
    return [{name:string(item.name ?? item.targetName) ?? 'Unknown player',offset,
      cause:string(item.abilityName ?? item.killingBlow ?? ability?.name)}];
  }).sort((a,b)=>(a.offset ?? Infinity)-(b.offset ?? Infinity));
  return {damage:d.total,healing:h.total,deaths:deathRows ? deathRows.length : null,players:d.actors,healers:h.actors,deathEvents};
}
export function normalizeReport(payload: unknown): Report {
  const r = record(payload);
  if (!r || !string(r.code) || !Array.isArray(r.fights)) throw Error('The API did not return a readable report.');
  const fights = r.fights.flatMap((row): Fight[] => {
    const f = record(row); if (!f) return [];
    const id = numeric(f.id), encounterID = numeric(f.encounterID), startTime = numeric(f.startTime), endTime = numeric(f.endTime);
    if (id == null || encounterID == null || encounterID <= 0 || startTime == null || endTime == null || endTime <= startTime || typeof f.kill !== 'boolean') return [];
    return [{id,encounterID,name:string(f.name) ?? 'Unknown encounter',startTime,endTime,kill:f.kill,
      bossPercentage:numeric(f.bossPercentage),difficulty:numeric(f.difficulty),friendlyPlayers:Array.isArray(f.friendlyPlayers) ? f.friendlyPlayers.filter((v): v is number=>typeof v==='number') : undefined}];
  }).sort((a,b)=>a.startTime-b.startTime);
  const z = record(r.zone);
  return {code:string(r.code)!,title:string(r.title) ?? 'Raid report',startTime:numeric(r.startTime) ?? 0,endTime:numeric(r.endTime) ?? 0,
    zone:z && string(z.name) ? {name:string(z.name)!,id:numeric(z.id) ?? 0} : undefined,fights};
}
export function normalizeRankingPage(payload: unknown, offset=0): {rankings: Ranking[]; hasMore: boolean; valid: boolean} {
  const root = record(payload);
  const rows = Array.isArray(payload) ? payload : root?.rankings ?? root?.data;
  if (!Array.isArray(rows)) return {rankings:[],hasMore:false,valid:false};
  const rankings = rows.flatMap((row,index): Ranking[] => {
    const item = record(row); if (!item) return [];
    const report = record(item.report);
    const guild = record(item.guild);
    const raw = numeric(item.duration ?? item.durationMs ?? item.amount);
    const t = raw != null && raw >= 1000 && raw <= 86400000 ? raw : null;
    const code = string(report?.code ?? item.reportCode);
    const fightID = numeric(report?.fightID ?? item.fightID);
    return [{rank:numeric(item.rank) ?? offset+index+1,name:string(item.name ?? guild?.name) ?? 'Ranked raid',duration:t,
      code:code && /^[A-Za-z0-9]{8,24}$/.test(code) ? code : null,fightID:fightID != null && Number.isInteger(fightID) && fightID > 0 ? fightID : null}];
  });
  const explicit = root?.hasMorePages ?? root?.hasMore;
  return {rankings,hasMore:typeof explicit==='boolean' ? explicit : rows.length > 0,valid:true};
}
export function quantile(sorted: number[], p: number) {
  const pos=(sorted.length-1)*p, lower=Math.floor(pos), weight=pos-lower;
  return sorted[lower] + (sorted[Math.min(lower+1, sorted.length-1)]-sorted[lower])*weight;
}
export function stats(values: (number | null | undefined)[]): MetricStats | null {
  const sorted=values.filter((v):v is number=>typeof v === 'number' && Number.isFinite(v)).sort((a,b)=>a-b);
  if(!sorted.length) return null;
  return {n:sorted.length,median:quantile(sorted,.5),q1:quantile(sorted,.25),q3:quantile(sorted,.75),min:sorted[0],max:sorted[sorted.length-1]};
}
export const uniqueRankings = (ranks: Ranking[]) => {
  const seen = new Set<string>();
  return ranks.filter(x => {const key=x.code && x.fightID ? x.code+':'+x.fightID : 'rank:'+x.rank;
    if(seen.has(key)) return false; seen.add(key); return true;}).slice(0,100);
};
export const referenceMetrics = (benchmark: Benchmark | null) => ({
  duration:stats(benchmark?.rankings.map(r=>r.duration) ?? []),
  dps:stats(benchmark?.details.map(r=>r.dps) ?? []),
  hps:stats(benchmark?.details.map(r=>r.hps) ?? []),
  deaths:stats(benchmark?.details.map(r=>r.deaths) ?? [])
});
export function groupedFights(report: Report) {
  const groups = new Map<string,{key:string;name:string;encounterID:number;difficulty:number|null;fights:Fight[]}>();
  for (const fight of report.fights) {
    const key=fight.encounterID+':'+(fight.difficulty??'unknown');
    if(!groups.has(key)) groups.set(key,{key,name:fight.name,encounterID:fight.encounterID,difficulty:fight.difficulty,fights:[]});
    groups.get(key)!.fights.push(fight);
  }
  return [...groups.values()];
}
export const fightLink = (code:string,id:number) => 'https://forever.warcraftlogs.com/reports/'+code+'#fight='+id;
