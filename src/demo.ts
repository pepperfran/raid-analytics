import {Benchmark, Fight, FightDetail, Report, duration} from './model';
const remaining=[96.2,74.8,81.4,55.6,41.2,48.8,31.5,26.9,18.3,25.1,8.4,12.7];
const times=[43,106,82,154,179,161,201,218,237,204,281,265];
let start=78000;
const fights: Fight[]=remaining.map((v,i)=>{
  const t=start; start+=times[i]*1000+68000;
  return {id:i+1,encounterID:900001,name:'Umbrinoth',startTime:t,endTime:t+times[i]*1000,kill:false,bossPercentage:v,difficulty:3,friendlyPlayers:Array.from({length:25},(_,j)=>j+1)};
});
fights.push({id:13,encounterID:900002,name:'Archimonde',startTime:start,endTime:start+205000,kill:true,bossPercentage:0,difficulty:3,friendlyPlayers:Array.from({length:25},(_,j)=>j+1)});
export const demoReport: Report={code:'DEMO',title:'Team Numen · Progression night',startTime:Date.UTC(2026,11,28,19),endTime:Date.UTC(2026,11,28,22),zone:{id:0,name:'Mount Hyjal'},fights};
const players=['Ashwarden','Emberfall','Stoneguard','Nightveil','Grimfang','Duskwalker','Ironroot','Thorncaller','Bloodmantle','Ravenmark'];
const classes=['Warrior','Mage','Warrior','Rogue','Hunter','Warlock','Druid','Shaman','Warrior','Hunter'];
export function demoDetails(fight: Fight): FightDetail {
  const t=duration(fight)/1000, base=720+fight.id*42;
  const dps=players.map((name,i)=>({name,icon:classes[i],total:Math.round(t*(base-i*51))}));
  const healers=['Lightweaver','Spiritbloom','Dawnkeeper','Silversong'].map((name,i)=>({name,icon:['Priest','Druid','Paladin','Shaman'][i],total:Math.round(t*(640-i*94))}));
  const deathCount=fight.kill?1:Math.round(4+fight.id/3);
  const deathEvents=Array.from({length:deathCount},(_,i)=>({name:players[(i+fight.id)%players.length],offset:Math.round((.58+i*.052)*duration(fight)),cause:['Shadow burst','Unstable ground','Falling embers','Melee'][i%4]}));
  return {damage:dps.reduce((a,b)=>a+b.total,0),healing:healers.reduce((a,b)=>a+b.total,0),deaths:deathCount,players:dps,healers,deathEvents};
}
export function demoBenchmark(encounterID: number): Benchmark {
  const rankings=Array.from({length:100},(_,i)=>({
    rank:i+1,name:['The Ember Watch','Iron Covenant','Silver Oath','Hollow Crown','Vanguard','Nightfall','Crimson Pact','Stormward','Ashen Order','Wild Hunt'][i%10]+' '+(Math.floor(i/10)+1),
    duration:(encounterID===900001 ? 142000 : 133000)+Math.round(i*710+Math.sin(i)*170),code:null,fightID:null
  }));
  return {rankings,details:rankings.map((ranking,i)=>({ranking,duration:ranking.duration!,dps:13200-i*21+Math.sin(i*2)*260,hps:2350+Math.cos(i)*370,deaths:i%7===0?2:i%3===0?1:0})),pages:1,generatedAt:Date.UTC(2026,11,29,12)};
}
