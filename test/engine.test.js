const fs=require('fs');
const html=fs.readFileSync(require('path').join(__dirname,'..','index.html'),'utf8');
const src=html.match(/<script id="engine">([\s\S]*?)<\/script>/)[1];
const m={exports:{}}; new Function('module',src)(m); const E=m.exports;
// parser
for(const q of ['triangle','peace','15km, 600m, streetlights only ends near a coffee shop','heart 8km','spell "RUN"','10 miles flat quiet','half marathon through parks','5k'])
  {const s=E.parse(q,'auto');console.log(JSON.stringify(q),'->',s.mode,s.dist&&Math.round(s.dist),s.gain,s.lit,s.poi,s.shape,s.word);}
// synthetic or real data
let els;
if(fs.existsSync(require('path').join(__dirname,'real.json'))) els=JSON.parse(fs.readFileSync(require('path').join(__dirname,'real.json'))).elements;
else{ els=[];const lat0=53.48,lon0=-2.24,n=80,d=0.0009,dl=0.00151;let id=1;const nid=(i,j)=>1e6+i*1000+j;
 for(let i=0;i<n;i++){els.push({type:'way',id:id++,tags:{highway:i%5?'residential':'secondary',lit:i%3?'yes':undefined},nodes:[...Array(n)].map((_,j)=>nid(i,j)),geometry:[...Array(n)].map((_,j)=>({lat:lat0+(i-n/2)*d,lon:lon0+(j-n/2)*dl}))});
  els.push({type:'way',id:id++,tags:{highway:'residential',lit:'yes'},nodes:[...Array(n)].map((_,j)=>nid(j,i)),geometry:[...Array(n)].map((_,j)=>({lat:lat0+(j-n/2)*d,lon:lon0+(i-n/2)*dl}))});}
 els.push({type:'node',id:9,lat:lat0+0.003,lon:lon0+0.002,tags:{amenity:'cafe',name:'Test Cafe'}});}
const lat=+process.argv[2]||53.48, lon=+process.argv[3]||-2.24;
const P=E.projection(lat,lon);let t=Date.now();const G=E.buildGraph(els,P);console.log('graph',G.N,G.E,'pois',G.pois.length,Date.now()-t,'ms');
for(const q of ['15km, 600m, streetlights only ends near a coffee shop','5k','triangle','peace','heart 8km']){
  const s=E.parse(q,'auto');t=Date.now();
  let net=E.applyProfile(G,{litMode:s.lit?1:0},0,0);
  if(s.lit&&net<s.dist*1.3){net=E.applyProfile(G,{litMode:2},0,0);console.log('  lit relaxed');}
  let r,extra='';
  if(s.mode==='run'){const c=E.loopCandidates(G,0,0,s);r=c.cands[0];extra=' cands '+c.cands.length+' err '+r.err.toFixed(3)+' poi '+(c.poi&&c.poi.name);}
  else {r=E.draw(G,s,0,0);extra=' tpl '+Math.round(r.templateLen)+' snap '+r.snap.toFixed(0);}
  const co=E.flatten(r);
  console.log(q,'=> reach',Math.round(E.reach(s)),'net',Math.round(net),'len',Math.round(r.length),'lit',r.litShare.toFixed(2),'rep',r.repeatShare.toFixed(2),'pts',co.length,extra,Date.now()-t,'ms');
  const rt=E.decode(E.encode(co));if(Math.abs(rt[5][0]-co[5][0])>2e-5||rt.length!==co.length)console.log('  ENCODE MISMATCH');
  if(q==='peace'||q==='triangle'){ // ascii plot
    const W=70,H=22,g=[...Array(H)].map(()=>Array(W).fill(' '));const xy=co.map(c=>P.toXY(c[0],c[1]));
    const xs=xy.map(p=>p[0]),ys=xy.map(p=>p[1]),a=Math.min(...xs),b=Math.max(...xs),c=Math.min(...ys),d2=Math.max(...ys);
    for(let i=1;i<xy.length;i++)for(let k=0;k<=8;k++){const x=xy[i-1][0]+(xy[i][0]-xy[i-1][0])*k/8,y=xy[i-1][1]+(xy[i][1]-xy[i-1][1])*k/8;g[H-1-Math.round((y-c)/(d2-c)*(H-1))][Math.round((x-a)/(b-a)*(W-1))]='#';}
    console.log(g.map(r=>r.join('')).join('\n'));}
}
console.log(E.gpx('t',[[1,2],[3,4]]).split('\n').length,'gpx lines; climb',E.climb([10,12,11,15,15,20]));

// ----- Checks that fail the run -----
const assert=require('assert');
const key=(a,b)=>[a,b].map(p=>p.map(v=>v.toFixed(3)).join()).sort().join('|');
const unbroken=st=>{for(let i=1;i<st.length;i++)assert.deepStrictEqual(st[i][0],st[i-1][st[i-1].length-1]);};
const chars='ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
for(const ch of chars){ // every stroke of every character is drawn, and nothing else
  const want=new Set(),got=new Set();for(const s of E.FONT[ch])for(let i=1;i<s.length;i++)want.add(key(s[i-1],s[i]));
  for(const s of E.penPath(ch))for(let i=1;i<s.length;i++)got.add(key(s[i-1],s[i]));
  assert.deepStrictEqual([...got].sort(),[...want].sort(),'strokes of '+ch);}
for(const a of chars)for(const b of chars){const st=E.penPath(a+b);unbroken(st);assert.strictEqual(st.filter(s=>s.link).length,1);}
unbroken(E.penPath('HAPPY DAYS 27'));
{const link=E.penPath('FE').find(s=>s.link);assert(link[0][0]>=4,'the join after an F must not run under it');}
for(const [q,m,word,dist] of [['peace 10km','word','PEACE',10000],['"peace" 10km','auto','PEACE',10000],['2027','word','2027',null],['peace','auto','PEACE',null]]){const s=E.parse(q,m);assert.deepStrictEqual([s.mode,s.word,s.dist],['word',word,dist],q);}
assert.throws(()=>E.template({mode:'word',word:'  '}));
if(!fs.existsSync(require('path').join(__dirname,'real.json')))for(const w of ['PEACE','RUN','LOVE']){
  E.applyProfile(G,{litMode:0},0,0);const r=E.draw(G,{mode:'word',word:w},0,0);
  assert(r.dev<35,w+' strays '+r.dev);assert(r.length<r.templateLen*1.15,w+' detours');
  const c=E.flatten(r).map(p=>P.toXY(p[0],p[1]));for(let i=1;i<c.length;i++)assert(Math.hypot(c[i][0]-c[i-1][0],c[i][1]-c[i-1][1])<105,w+' has a jump');}
console.log('all checks passed');
