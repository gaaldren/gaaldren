// node snake.cjs calendar.html snake.svg
// Input is the public contributions fragment from github.com. No account data or scripts in the SVG.
const assert = require('node:assert/strict');
const fs = require('node:fs');

function readDays(html) {
  const days = new Map();
  const tips = new Map();
  for (const [, attrs, text] of html.matchAll(/<tool-tip\b([^>]*)>([\s\S]*?)<\/tool-tip>/gi)) {
    const id = attrs.match(/\bfor="([^"]+)"/)?.[1];
    if (id) tips.set(id, text.trim());
  }
  for (const [td] of html.matchAll(/<td\b[^>]*\bdata-date="[^"]+"[^>]*>/gi)) {
    const date = td.match(/data-date="(\d{4}-\d\d-\d\d)"/)?.[1];
    const level = Number(td.match(/data-level="(\d)"/)?.[1]);
    const id = td.match(/\bid="([^"]+)"/)?.[1];
    const count = level === 0 ? 0 : Number(tips.get(id)?.match(/^([\d,]+)\s+contributions?\b/i)?.[1].replaceAll(',', ''));
    assert(date && id && level >= 0 && level <= 4 && Number.isSafeInteger(count) &&
      (level === 0 || count > 0) && !days.has(date), 'Invalid calendar cell');
    days.set(date, count);
  }
  const dates = [...days.keys()].sort().slice(-28);
  assert.equal(dates.length, 28, 'Incomplete contribution calendar');
  assert.equal(Date.parse(dates[27]) - Date.parse(dates[0]), 27 * 86400000, 'Missing dates');
  return dates.map(date => days.get(date));
}

// Follow the lower contour from left to right. For every pair of columns the
// snake climbs the first and descends the second, visiting every lit square.
// The empty upper lane takes it home without crossing its tail.
function layout(days) {
  assert(days.length === 28 && days.every(n => Number.isSafeInteger(n) && n >= 0));
  const top = Math.max(6, Math.min(8, Math.max(...days)));
  // A busy day gets adjacent stacks, so no contributions are lost or rounded.
  const cols = days.flatMap(n => {
    const k = Math.max(1, Math.ceil(n / top));
    return Array.from({length: k}, (_,i) => Math.floor(n/k) + (i < n%k ? 1 : 0));
  });
  if (cols.length%2) cols.unshift(0); // keep paired lanes, including on very busy days
  const end = cols.length - 1;
  const points = [[0,0]];
  const go = (x,y) => {
    let [u,v] = points.at(-1);
    assert(u === x || v === y);
    while (u !== x || v !== y) {
      u += Math.sign(x-u);
      v += Math.sign(y-v);
      points.push([u,v]);
    }
  };
  const lower = [0];
  const steps = [0,1,1,0,0,2,2,1,0,1,0,0,1];
  for (let x=1; x<end; x+=2) {
    const count = Math.max(cols[x],cols[x+1]);
    const height = count ? count-1 : steps[((x-1)/2) % steps.length];
    const before = points.at(-1)[1];
    if (count) go(x-1,0);
    go(x,points.at(-1)[1]);
    go(x,height);
    lower[x] = Math.max(count ? 0 : before,height);
    go(x+1,height);
    lower[x+1] = height;
    if (count) go(x+1,0);
  }
  go(end-1,0);
  go(end,0);
  go(end,top);
  for (let x=end-1; x>=1; x--) {
    const dip = [0,1,1,0,0,2,1,0][Math.floor(x/3)%8];
    const y = Math.max(top-dip, Math.min(top, 2+Math.max(lower[x],lower[x-1])));
    go(x,points.at(-1)[1]);
    go(x,y);
  }
  go(0,points.at(-1)[1]);
  go(0,1);
  // Start just before the first light, with the entire tail on the board.
  const first = cols[0] ? 1-cols[0] : points.findIndex(([x,y]) => y<cols[x]);
  const pivot = (points.length + first - 9) % points.length;
  const route = [...points.slice(pivot), ...points.slice(0,pivot)];
  const indices = new Map(route.map((p,i) => [p.join(),i]));
  assert.equal(indices.size,route.length,'Path crosses itself');
  for (let i=0; i<route.length; i++) {
    const [x,y] = route[i], [u,v] = route[(i+1)%route.length];
    assert(x>=0 && x<=end && y>=0 && y<=top && Math.abs(x-u)+Math.abs(y-v)===1);
  }
  const lights = [];
  cols.forEach((count,x) => {
    for(let y=0;y<count;y++) {
      const t = indices.get([x,y].join());
      assert(t!==undefined,'Missed contribution');
      lights.push({x,y,t});
    }
  });
  return {cols,top,route,lights};
}

const round = v => +v.toFixed(4);
const xy = ([x,y],top) => [24.5+21*x, 18+21*(top-y)];
function render(days) {
  const {cols,top,route,lights} = layout(days);
  const width = 28+21*cols.length, height = 36+21*top;
  const n = route.length, step = 0.32;
  const at = i => xy(route[(i+n)%n],top);
  const percent = t => round(100*t/n)+'%';
  const loop = round(n*step);
  const css = [], parts = [];
  const move = [], face = [];
  const angle = i => {
    const [x,y] = at(i), [u,v] = at(i+1);
    return Math.atan2(v-y,u-x)*180/Math.PI;
  };
  let a = angle(-1);
  // One route shared by the head and all trailing scales. Round only the
  // corners, preserving constant speed and orientation on the straight runs.
  for(let i=0; i<=n; i++){
    const change = ((angle(i)-a)%360+540)%360-180;
    if(change || !i || i===n){
      const [x,y] = at(i);
      const turn = (t,deg) => face.push(percent(t)+'{transform:rotate('+deg+'deg)}');
      const place = (t,x,y) => move.push(percent(t)+'{transform:translate('+round(x)+'px,'+round(y)+'px)}');
      const [u,v] = at(i-1), [r,s] = at(i+1);
      if (change && i>0) {
        turn(i-.39,a);
        place(i-.26,x+.26*(u-x),y+.26*(v-y));
      }
      place(i,x+.065*(u+r-2*x),y+.065*(v+s-2*y));
      turn(i,a+change/2);
      if(change && i<n) {
        place(i+.26,x+.26*(r-x),y+.26*(s-y));
        turn(i+.39,a+change);
      }
    }
    a+=change;
  }
  css.push('@keyframes glide{'+move.join('')+'}', '@keyframes turn{'+face.join('')+'}',
    '.body{animation:glide '+loop+'s linear infinite}',
    '.face{animation:turn '+loop+'s linear infinite}',
    '.tongue{animation:taste '+round(loop/4)+'s ease-in-out infinite}',
    '@keyframes taste{0%,16%,100%{transform:scaleX(0)}5%,12%{transform:scaleX(1)}9%{transform:scaleX(.45)}}');
  const end = Math.max(0,...lights.map(p=>p.t));
  const free = n-end;
  lights.forEach(({x,y,t},i)=>{
    const [cx,cy] = xy([x,y],top);
    const rise = end+Math.min(free-3, 5+(cols.length-1-x)*.72+y*.46);
    assert(rise>t && t>0 && rise+2<n);
    css.push('@keyframes catch'+i+'{0%,'+percent(t-.68)+',100%{opacity:1}'+percent(t-.04)+','+
      percent(rise)+'{opacity:0}'+percent(rise+2)+'{opacity:1}}.f'+i+'{animation:catch'+i+' '+loop+'s ease-in-out infinite}');
    parts.push('<use class="f'+i+'" xlink:href="#light" x="'+cx+'" y="'+cy+'"/>');
  });

  // Taper the tail and keep the warmest reflection just behind the eyes.
  const scales = ['#ffe48a','#ffd064','#ffbd4f','#f4a23d','#d98630','#ae692c','#83502c'];
  function link(i,art){
    const [x,y]=at(-i);
    const delay = i ? ' style="animation-delay:-'+round((n-i)*step)+'s"' : '';
    return '<g class="body" transform="translate('+x+' '+y+')"'+delay+'>'+art+'</g>';
  }
  for(let i=scales.length;i>0;i--){
    const w=[0,17,17,16,15,13,11,8][i], r=w/2;
    parts.push(link(i,'<rect x="-'+r+'" y="-'+r+'" width="'+w+'" height="'+w+'" rx="'+round(r*.56)+'" fill="'+scales[i-1]+'"/>'+
      '<path d="M-'+(r-2)+' '+(r-3)+'h'+(w-4)+'" stroke="#903b11" stroke-width="2" opacity=".23"/>'+
      (i<5 ? '<path d="M-'+(r-3)+' -'+(r-3)+'h'+(r-1)+'" stroke="#fff6c1" stroke-width="2" opacity=".52"/>' : '')));
  }
  parts.push(link(0,'<circle r="23" fill="url(#aura)"/><g class="face" transform="rotate('+angle(0)+')">'+
    '<g transform="translate(9 0)"><path class="tongue" d="M0 0H6L9 -2M6 0L9 2" stroke="#f27759" stroke-width="1.8" fill="none" stroke-linecap="round"/></g>'+
    '<rect x="-10" y="-10" width="21" height="20" rx="7" fill="url(#gold)"/>'+
    '<path d="M-6 -6H-3V-3H0V0H-3V3H-6Z" fill="#fff5bf" opacity=".62"/>'+
    '<path d="M3 -6h3v4H3ZM3 2h3v4H3Z" fill="#36201a"/>'+
    '<path d="M4 -6h1.5v1.5H4ZM4 2h1.5v1.5H4Z" fill="white"/></g>'));
  const defs = [
    '<pattern id="grid" patternUnits="userSpaceOnUse" x="14" y="7.5" width="21" height="21"><rect x="3.5" y="3.5" width="14" height="14" rx="3.6" fill="#738ba7" fill-opacity=".16"/></pattern>',
    '<radialGradient id="aura"><stop stop-color="#ffbf52" stop-opacity=".48"/><stop offset="1" stop-color="#ffaf35" stop-opacity="0"/></radialGradient>',
    '<linearGradient id="gold" x2="0" y2="1"><stop stop-color="#fff5bb"/><stop offset=".58" stop-color="#ffe17a"/><stop offset="1" stop-color="#fbac43"/></linearGradient>',
    '<linearGradient id="amber" x2="0" y2="1"><stop stop-color="#ffd073"/><stop offset="1" stop-color="#c4782d"/></linearGradient>',
    '<g id="light"><circle r="17" fill="url(#aura)"/><rect x="-7" y="-7" width="14" height="14" rx="3.6" fill="url(#amber)"/><path d="M0 -5L1.45 -1.45 4.6 0 1.45 1.45 0 5 -1.45 1.45 -4.6 0 -1.45 -1.45Z" fill="#fff7d4"/></g>'
  ];
  return [
    '<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" role="img" aria-labelledby="title" width="'+width+'" height="'+height+'" viewBox="0 0 '+width+' '+height+'">',
    '<title id="title">A golden snake collecting GitHub contributions over the last 28 days, oldest to newest from left to right.</title>',
    '<defs>', ...defs, '</defs>',
    '<style>@media (prefers-reduced-motion:no-preference){', ...css, '}</style>',
    '<rect x="14" y="7.5" width="'+(21*cols.length)+'" height="'+(21*(top+1))+'" fill="url(#grid)"/>',
    ...parts, '</svg>',''
  ].join('\n');
}
if (require.main === module) {
  const [input,output] = process.argv.slice(2);
  const days = readDays(fs.readFileSync(input,'utf8'));
  const svg = render(days);
  fs.writeFileSync(output,svg);
  console.log(days.reduce((a,b)=>a+b),'contributions across the last 28 days.',Buffer.byteLength(svg),'bytes.');
}
module.exports = {layout,readDays,render};
