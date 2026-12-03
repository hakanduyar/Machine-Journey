import { expect, it } from 'vitest';
import { CityBag, openingCity } from '../../src/journey/cityBag';
import { CityDecks, cityFeedIds } from '../../src/journey/cityContext';
import { FeedDeck } from '../../src/journey/feedDeck';
import { CITIES } from '../../src/journey/globe';
import { JourneyController, isHoldStage } from '../../src/journey/controller';
import { planLeg } from '../../src/journey/route';
import { planFloatRoute } from '../../src/journey/floatField';
import { planNeuralRoute } from '../../src/journey/neuralRoute';

it('random seeded opening counts in every complete 12-city cycle; unavailable subsets never restart a cycle', () => {
 const ids=CITIES.map(c=>c.id), available=new Set(ids), starts=new Set<string>();
 expect(ids).toHaveLength(12);
 for(let seed=0;seed<30;seed++) {
  const bag=new CityBag(ids,seed);let current=openingCity(ids,seed); starts.add(current);const visits=[current];bag.arrive(current);
  for(let i=1;i<36;i++){const next=bag.peek(available,current)!;expect(next).not.toBe(current);bag.arrive(next);visits.push(next);current=next;}
  for(let i=0;i<36;i+=12) expect([...visits.slice(i,i+12)].sort()).toEqual([...ids].sort());
 }
 expect(starts.size).toBeGreaterThan(6);
 const b=new CityBag(['a','b'],2);b.arrive('a');expect(b.peek(new Set(['a']), 'a')).toBeNull();expect(b.peek(new Set(['a','b']), 'a')).toBe('b');
});
it('unseen eligibility cannot fall back to seen feeds when excluded; sparse geometry cannot bypass it',()=>{
 const d=new FeedDeck(['a','b','c']);d.commit('a');d.commit('b');expect(d.eligible(['c'])).toEqual([]);
 const tiles=[{id:'seen',x:1300,y:0,w:200,h:100,feedIndex:0},{id:'unseen',x:10,y:0,w:20,h:10,feedIndex:1}];
 const opts={tiles,vw:1000,worldW:3000,yearCount:8,leg:1,prevYear:0,currentFeed:null};
 expect(planLeg({...opts,wantFeeds:[1]})?.id).toBe('unseen');
 expect(planLeg({...opts,wantFeeds:[]})).toBeNull();expect(planLeg({...opts,wantFeeds:[2]})).toBeNull();
});
it('shared deck preview crosses exhaustion honestly, remains pure, and matches actual future commits',()=>{
 for(const size of [2,3,10,36]) {
  const ids=Array.from({length:size},(_,i)=>`f${i}`),d=new FeedDeck(ids,13);let from=ids[0];d.commit(from);
  for(let round=0;round<6;round++) {
   const before=d.diagnostics();const next=d.sequence(from,6);expect(d.diagnostics()).toEqual(before);expect(next).toHaveLength(6);
   for(const id of next){expect(id).not.toBe(from);expect(d.eligible([from])).toContain(id);d.commit(id);from=id;}
  }
 }
 const small=new FeedDeck(['a','b'],1);small.commit('a');expect(small.sequence('a',5)).toEqual(['b','a','b','a','b']);
});
it('controller shares camera history across mosaic, float/archive and neural, preserves handoff and Back/Redo',()=>{
 const city=CITIES.find(c=>c.id==='butlerville')!,pool=cityFeedIds(city),deck=new CityDecks([city],27);
 const tiles=pool.map((_,i)=>({id:`t${i}`,x:i*60,y:0,w:40,h:25,feedIndex:i}));
 const holds=Array.from({length:8},(_,i)=>({screen:`s${i}`,holdStart:i*10,holdEnd:i*10+4}));
 const c:JourneyController=new JourneyController({worldWidth:3000,viewportWidth:1000,initialCity:city.id,cities:[city],deck,seed:27,travelMs:1,
  branches:[{kind:'float',after:1,stops:4},{kind:'neural',after:2,stops:4}],
  planner:leg=>{const cur=tiles.find(t=>t.id===c.state.selectedId);return planLeg({tiles,vw:1000,worldW:3000,yearCount:8,leg,prevYear:0,currentFeed:cur?.feedIndex??null,wantFeeds:deck.eligible([cur?pool[cur.feedIndex]:null]).map(f=>pool.indexOf(f))});},
  feedOfTile:id=>pool[tiles.find(t=>t.id===id)!.feedIndex],anchorFeed:id=>({id:`t${pool.indexOf(id)}`,x:0}),
  floatPlan:(from,n,v)=>planFloatRoute(from,n,v,deck.sequence(from,n-1),true),
  neuralPlan:(from,n,v)=>planNeuralRoute(from,n,v,holds,deck.sequence(from,n-1),true),
 });
 const advance=(type:'intent'|'back')=>{expect(c.dispatch({type})).toBe(true);for(let i=0;i<10000&&!isHoldStage(c.state.stage);i++)c.update(100);expect(isHoldStage(c.state.stage)).toBe(true);};
 const stages=new Set<string>();let previous:string|null=null;
 for(let i=0;i<15 && c.state.stage!=='globe';i++){
  const before=deck.diagnostics();advance('intent');stages.add(c.state.stage);
  const s=c.state;const f=s.stage==='selected'?pool[tiles.find(t=>t.id===s.selectedId)!.feedIndex]:s.stage==='floating'?s.floatFeeds[s.floatIdx]:s.stage==='neural'?s.neuralFeeds[s.neuralIdx]:null;
  if(f&&f!==previous){expect(before.seen).not.toContain(f);previous=f;}
  if(i===4){const snapshot=JSON.stringify(s),diag=deck.diagnostics();advance('back');advance('intent');expect(JSON.stringify(c.state)).toBe(snapshot);expect(deck.diagnostics()).toEqual(diag);}
 }
 expect(stages.has('selected')).toBe(true);expect(stages.has('floating')).toBe(true);expect(stages.has('neural')).toBe(true);
});

it('returning to an exhausted two-feed city offers a fresh next camera without caller exclusions',()=>{
 for(let seed=0;seed<40;seed++){const d=new FeedDeck(['a','b'],seed);d.commit('a');d.commit('b');expect(d.eligible()).toEqual(['a']);}
});
