// Build phase: offline built-in builder (works with no key) + AI API builder.
import { getSettings, PROVIDERS } from './storage.js'

function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]))
}
function pickColor(colors, i, fallback) {
  return colors && colors[i] ? colors[i] : fallback
}

// The preview iframe is sandboxed without allow-same-origin, so a direct
// localStorage call throws and kills the generated game/app scripts.
// Rewrite storage access to a safe shim (memory fallback) before previewing.
export function hardenForSandbox(html) {
  if (!html || !/localStorage/.test(html)) return html
  const shim = `<script>window.__LS=(function(){try{var L=window["local"+"Storage"],t="__ca_t";L.setItem(t,"1");L.removeItem(t);return L}catch(e){var m={};return{getItem:function(k){return Object.prototype.hasOwnProperty.call(m,k)?m[k]:null},setItem:function(k,v){m[k]=String(v)},removeItem:function(k){delete m[k]}}}})();<\/script>`
  const body = html.replace(/\blocalStorage\b/g, '__LS')
  if (/<body[^>]*>/i.test(body)) return body.replace(/<body[^>]*>/i, (m) => m + shim)
  return shim + body
}

export function buildOffline(analysis, type, prompt, log) {
  log('🔨 offline builder — generating project…', 'dim')
  const title = analysis.title || 'My Project'
  const c0 = pickColor(analysis.colors, 0, '#0b1220')
  const c1 = pickColor(analysis.colors, 1, '#2d81ff')
  const c2 = pickColor(analysis.colors, 2, '#ffffff')
  const c3 = pickColor(analysis.colors, 3, '#e8eefc')
  const font = (analysis.fonts && analysis.fonts[0]) || 'system-ui, sans-serif'
  const headings = analysis.headings?.length ? analysis.headings : [title, 'Welcome', 'Features']
  const paras = analysis.paragraphs?.length ? analysis.paragraphs : [prompt || 'Built with Craft Anything — Android edition.']
  const links = analysis.links?.length ? analysis.links : [{ text: 'Home', href: '#' }, { text: 'About', href: '#' }, { text: 'Contact', href: '#' }]
  const buttons = analysis.buttons?.length ? analysis.buttons : ['Get started']

  if (type === 'game') return buildGame(title, prompt, { c0, c1, c2, c3, font }, log)
  if (type === 'app') return buildApp(title, prompt, { c0, c1, c2, c3, font }, log)
  return buildWebsite(title, prompt, { c0, c1, c2, c3, font, headings, paras, links, buttons }, log)
}

function buildWebsite(title, prompt, d, log) {
  log('  → website layout: header + hero + sections + footer', 'dim')
  const nav = d.links.map(l => `<a href="${esc(l.href)}">${esc(l.text)}</a>`).join('')
  const sections = d.headings.slice(1, 5).map((h, i) => `
    <section class="card">
      <h2>${esc(h)}</h2>
      <p>${esc(d.paras[i % d.paras.length] || prompt || 'Recreated from the original layout, colours and text.')}</p>
    </section>`).join('')
  const btns = d.buttons.map(b => `<button class="btn primary">${esc(b)}</button>`).join('')
  const html = `<!doctype html>
<html lang="ar" dir="rtl">
<head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(title)}</title>
<style>
:root{--bg:${esc(d.c0)};--pri:${esc(d.c1)};--card:#ffffff;--ink:#111827;--muted:#6b7280}
*{box-sizing:border-box}body{margin:0;font-family:${esc(d.font)};background:#f3f4f6;color:var(--ink)}
header{background:var(--bg);color:#fff;padding:14px 20px;display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:10px}
header .logo{font-weight:900;font-size:20px}nav a{color:#fff;text-decoration:none;margin-inline-start:16px;font-size:14px;opacity:.9}
.hero{background:linear-gradient(135deg,var(--bg),var(--pri));color:#fff;padding:56px 20px;text-align:center}
.hero h1{font-size:34px;margin:0 0 12px}.hero p{opacity:.9;max-width:640px;margin:0 auto 22px;line-height:1.8}
.btn{border:0;border-radius:10px;padding:12px 22px;font-size:15px;font-weight:800;cursor:pointer;margin:4px}
.btn.primary{background:#fff;color:var(--bg)} .btn.ghost{background:transparent;color:#fff;border:1px solid rgba(255,255,255,.6)}
main{max-width:900px;margin:0 auto;padding:20px}
.card{background:var(--card);border-radius:14px;padding:20px;margin-bottom:14px;box-shadow:0 4px 14px rgba(0,0,0,.06)}
.card h2{margin-top:0} .card p{color:var(--muted);line-height:1.8}
footer{background:var(--bg);color:#fff;text-align:center;padding:20px;font-size:13px;opacity:.95}
@media(max-width:600px){.hero h1{font-size:26px}}
</style></head>
<body>
<header><div class="logo">${esc(title)}</div><nav>${nav}</nav></header>
<section class="hero"><h1>${esc(d.headings[0] || title)}</h1><p>${esc(d.paras[0] || prompt)}</p><div>${btns}</div></section>
<main>${sections}</main>
<footer>Built with Craft Anything — Android edition · ${esc(title)}</footer>
<script>document.querySelectorAll('.btn').forEach(b=>b.onclick=()=>{const d=document.createElement('div');d.textContent='✨ '+(b.textContent||'OK');d.style.cssText='position:fixed;inset-inline:16px;bottom:16px;background:#2d81ff;color:#fff;padding:12px;border-radius:10px;font-weight:800;text-align:center;z-index:9';document.body.appendChild(d);setTimeout(()=>d.remove(),2000)});</script>
</body></html>`
  log('  ✓ index.html generated', 'ok')
  return { files: { 'index.html': hardenForSandbox(html) }, entry: 'index.html', engine: 'offline' }
}

function buildGame(title, prompt, d, log) {
  const p = (prompt || '').toLowerCase()
  if (p.includes('2048') || p.includes('٢٠٤٨')) { log('  → game: 2048', 'dim'); return game2048(title, d, log) }
  if (p.includes('memory') || p.includes('ذاكرة') || p.includes('أزواج')) { log('  → game: memory', 'dim'); return gameMemory(title, d, log) }
  log('  → game: snake (default)', 'dim')
  return gameSnake(title, d, log)
}

function gameSnake(title, d, log) {
  const html = `<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(title)}</title><style>
body{margin:0;font-family:${esc(d.font)};background:${esc(d.c0)};color:#fff;text-align:center;padding:16px}
h1{margin:8px 0}canvas{background:#0f1a30;border:2px solid ${esc(d.c1)};border-radius:12px;max-width:92vw;touch-action:none}
.hud{display:flex;gap:14px;justify-content:center;font-weight:800;margin:10px 0}
.pad{display:grid;grid-template-columns:repeat(3,64px);gap:8px;justify-content:center;margin-top:12px}
.pad button{height:56px;border-radius:12px;border:1px solid ${esc(d.c1)};background:#13203a;color:#fff;font-size:22px}
button.big{background:${esc(d.c1)};color:#fff;border:0;border-radius:10px;padding:12px 26px;font-weight:900;font-size:16px}
</style></head><body>
<h1>🐍 ${esc(title)}</h1>
<div class="hud"><span>النقاط: <b id="s">0</b></span><span>الأفضل: <b id="b">0</b></span></div>
<canvas id="c" width="360" height="360"></canvas>
<div><button class="big" id="start">▶ ابدأ</button></div>
<div class="pad"><span></span><button data-d="0,-1">▲</button><span></span><button data-d="-1,0">◀</button><button data-d="0,1">▼</button><button data-d="1,0">▶</button></div>
<p style="opacity:.7;font-size:13px">الأسهم أو الأزرار للتحكم · المسح للتحرك</p>
<script>
const cv=document.getElementById('c'),x=cv.getContext('2d'),N=18,cell=20;
let snake,dir,food,score,best=+localStorage.getItem('snake_best')||0,run=false,timer;
document.getElementById('b').textContent=best;
function reset(){snake=[{x:9,y:9},{x:8,y:9},{x:7,y:9}];dir={x:1,y:0};score=0;place();draw();upd()}
function place(){do{food={x:Math.floor(Math.random()*N),y:Math.floor(Math.random()*N)}}while(snake.some(s=>s.x===food.x&&s.y===food.y))}
function upd(){document.getElementById('s').textContent=score}
function draw(){x.fillStyle='#0f1a30';x.fillRect(0,0,360,360);x.fillStyle='#ff6b7a';x.fillRect(food.x*cell+2,food.y*cell+2,cell-4,cell-4);
snake.forEach((s,i)=>{x.fillStyle=i?'#2fd68a':'#fff';x.fillRect(s.x*cell+1,s.y*cell+1,cell-2,cell-2)})}
function step(){const h={x:snake[0].x+dir.x,y:snake[0].y+dir.y};
if(h.x<0||h.y<0||h.x>=N||h.y>=N||snake.some(s=>s.x===h.x&&s.y===h.y)){stop();say('انتهت اللعبة! النقاط: '+score);return}
snake.unshift(h);if(h.x===food.x&&h.y===food.y){score+=10;best=Math.max(best,score);localStorage.setItem('snake_best',best);place()}else snake.pop();upd();draw()}
function stop(){run=false;clearInterval(timer);document.getElementById('b').textContent=best}
function say(m){const d=document.createElement('div');d.textContent=m;d.style.cssText='position:fixed;inset-inline:16px;bottom:16px;background:#2d81ff;color:#fff;padding:12px;border-radius:10px;font-weight:800;text-align:center;z-index:9';document.body.appendChild(d);setTimeout(()=>d.remove(),2200)}
document.getElementById('start').onclick=()=>{if(run)return;reset();run=true;timer=setInterval(step,130)};
function setD(dx,dy){if(dir.x===-dx&&dir.y===-dy)return;dir={x:dx,y:dy}}
document.querySelectorAll('.pad button').forEach(b=>b.onclick=()=>{const[a,c]=b.dataset.d.split(',').map(Number);setD(a,c)});
addEventListener('keydown',e=>{const m={ArrowUp:[0,-1],ArrowDown:[0,1],ArrowLeft:[-1,0],ArrowRight:[1,0]}[e.key];if(m)setD(m[0],m[1])});
let tx,ty;cv.addEventListener('touchstart',e=>{tx=e.touches[0].clientX;ty=e.touches[0].clientY},{passive:true});
cv.addEventListener('touchend',e=>{const dx=e.changedTouches[0].clientX-tx,dy=e.changedTouches[0].clientY-ty;if(Math.abs(dx)>Math.abs(dy))setD(Math.sign(dx),0);else setD(0,Math.sign(dy))},{passive:true});
reset();
</script></body></html>`
  log('  ✓ playable snake generated', 'ok')
  return { files: { 'index.html': hardenForSandbox(html) }, entry: 'index.html', engine: 'offline' }
}

function game2048(title, d, log) {
  const html = `<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(title)}</title><style>
body{margin:0;font-family:${esc(d.font)};background:${esc(d.c0)};color:#fff;text-align:center;padding:16px}
.grid{display:grid;grid-template-columns:repeat(4,72px);gap:8px;justify-content:center;margin:14px auto}
.cell{width:72px;height:72px;border-radius:12px;background:#1c2c4d;display:grid;place-items:center;font-size:26px;font-weight:900}
button{background:${esc(d.c1)};color:#fff;border:0;border-radius:10px;padding:12px 24px;font-weight:900}
</style></head><body><h1>2048</h1><div>النقاط: <b id="s">0</b></div>
<div class="grid" id="g"></div><button onclick="init()">لعبة جديدة</button>
<p style="opacity:.7">اسحب أو استخدم الأسهم</p><script>
let b,s;const g=document.getElementById('g');
function say(m){const d=document.createElement('div');d.textContent=m;d.style.cssText='position:fixed;inset-inline:16px;bottom:16px;background:#2d81ff;color:#fff;padding:12px;border-radius:10px;font-weight:800;text-align:center;z-index:9';document.body.appendChild(d);setTimeout(()=>d.remove(),2400)}
function init(){b=Array(16).fill(0);s=0;add();add();draw()}
function add(){const e=b.map((v,i)=>v?null:i).filter(v=>v!==null);if(!e.length)return;b[e[Math.floor(Math.random()*e.length)]]=Math.random()<.9?2:4}
function draw(){g.innerHTML='';b.forEach(v=>{const d=document.createElement('div');d.className='cell';d.textContent=v||'';d.style.background=v?['#2d81ff','#38bdf8','#2fd68a','#ffb43c','#ff6b7a','#8b5cf6','#f472b6','#facc15','#fff'][Math.min(8,Math.log2(v))]:'#1c2c4d';d.style.color=v>4?'#111':'#fff';g.appendChild(d)});document.getElementById('s').textContent=s}
function move(dir){let moved=false;const nb=[...b];
for(let r=0;r<4;r++){let row=[];for(let c=0;c<4;c++){let i;if(dir==='l')i=r*4+c;if(dir==='r')i=r*4+(3-c);if(dir==='u')i=c*4+r;if(dir==='d')i=(3-c)*4+r;if(nb[i])row.push(nb[i])}
let out=[];for(let i=0;i<row.length;i++){if(row[i]===row[i+1]){out.push(row[i]*2);s+=row[i]*2;i++;moved=true}else out.push(row[i])}
while(out.length<4)out.push(0);
for(let c=0;c<4;c++){let i;if(dir==='l')i=r*4+c;if(dir==='r')i=r*4+(3-c);if(dir==='u')i=c*4+r;if(dir==='d')i=(3-c)*4+r;if(nb[i]!==out[c])moved=true;nb[i]=out[c]}}
if(moved){b=nb;add();draw();if(!b.includes(0)&&!can())say('انتهت اللعبة! النقاط: '+s)}}
function can(){for(let i=0;i<16;i++){if(!b[i])return true;if(i%4<3&&b[i]===b[i+1])return true;if(i<12&&b[i]===b[i+4])return true}return false}
addEventListener('keydown',e=>{const m={ArrowLeft:'l',ArrowRight:'r',ArrowUp:'u',ArrowDown:'d'}[e.key];if(m)move(m)});
let tx,ty;g.addEventListener('touchstart',e=>{tx=e.touches[0].clientX;ty=e.touches[0].clientY},{passive:true});
g.addEventListener('touchend',e=>{const dx=e.changedTouches[0].clientX-tx,dy=e.changedTouches[0].clientY-ty;if(Math.abs(dx)>Math.abs(dy))move(dx>0?'r':'l');else move(dy>0?'d':'u')},{passive:true});
init();
</script></body></html>`
  log('  ✓ playable 2048 generated', 'ok')
  return { files: { 'index.html': hardenForSandbox(html) }, entry: 'index.html', engine: 'offline' }
}

function gameMemory(title, d, log) {
  const html = `<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(title)}</title><style>
body{margin:0;font-family:${esc(d.font)};background:${esc(d.c0)};color:#fff;text-align:center;padding:16px}
.grid{display:grid;grid-template-columns:repeat(4,74px);gap:10px;justify-content:center;margin:16px auto}
.card{width:74px;height:74px;border-radius:12px;background:#1c2c4d;display:grid;place-items:center;font-size:34px;cursor:pointer;transition:.2s}
.card.open{background:#fff}.card.done{background:#2fd68a;opacity:.85}
button{background:${esc(d.c1)};color:#fff;border:0;border-radius:10px;padding:12px 24px;font-weight:900}
</style></head><body><h1>🧠 ${esc(title)}</h1><div>المحاولات: <b id="t">0</b> · الأزواج: <b id="m">0</b>/8</div>
<div class="grid" id="g"></div><button onclick="init()">لعبة جديدة</button><script>
const E=['🍎','🚀','🎮','⭐','🌙','🔥','💎','🎵'];let first,lock,tries,matched;
function say(m){const d=document.createElement('div');d.textContent=m;d.style.cssText='position:fixed;inset-inline:16px;bottom:16px;background:#2d81ff;color:#fff;padding:12px;border-radius:10px;font-weight:800;text-align:center;z-index:9';document.body.appendChild(d);setTimeout(()=>d.remove(),2400)}
function init(){const deck=[...E,...E].sort(()=>Math.random()-.5);first=null;lock=false;tries=0;matched=0;
document.getElementById('t').textContent=0;document.getElementById('m').textContent=0;
const g=document.getElementById('g');g.innerHTML='';
deck.forEach(e=>{const c=document.createElement('div');c.className='card';c.dataset.e=e;c.textContent='?';
c.onclick=()=>{if(lock||c.classList.contains('open')||c.classList.contains('done'))return;c.classList.add('open');c.textContent=e;
if(!first){first=c;return}tries++;document.getElementById('t').textContent=tries;
if(first.dataset.e===e){first.classList.add('done');c.classList.add('done');matched++;document.getElementById('m').textContent=matched;first=null;if(matched===8)setTimeout(()=>say('🎉 فزت في '+tries+' محاولة!'),300)}
else{lock=true;const a=first;first=null;setTimeout(()=>{a.classList.remove('open');a.textContent='?';c.classList.remove('open');c.textContent='?';lock=false},700)}};
g.appendChild(c)})}
init();
</script></body></html>`
  log('  ✓ playable memory game generated', 'ok')
  return { files: { 'index.html': hardenForSandbox(html) }, entry: 'index.html', engine: 'offline' }
}

function buildApp(title, prompt, d, log) {
  const p = (prompt || '').toLowerCase()
  if (p.includes('calc') || p.includes('حاسبة') || p.includes('آلة')) { log('  → app: calculator', 'dim'); return appCalc(title, d, log) }
  if (p.includes('note') || p.includes('ملاحظ') || p.includes('مذكرة')) { log('  → app: notes', 'dim'); return appNotes(title, d, log) }
  log('  → app: todo (default)', 'dim')
  return appTodo(title, d, log)
}

function appTodo(title, d, log) {
  const html = `<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(title)}</title><style>
body{margin:0;font-family:${esc(d.font)};background:${esc(d.c0)};color:#fff;padding:16px;max-width:560px;margin:auto}
h1{text-align:center}.row{display:flex;gap:8px}input{flex:1;padding:13px;border-radius:10px;border:1px solid #24365c;background:#13203a;color:#fff;font-size:15px}
button{background:${esc(d.c1)};color:#fff;border:0;border-radius:10px;padding:13px 18px;font-weight:900}
.item{background:#13203a;border:1px solid #24365c;border-radius:12px;padding:13px;margin-top:10px;display:flex;gap:10px;align-items:center}
.item.done span{text-decoration:line-through;opacity:.5}.item span{flex:1;line-height:1.6}
.item .x{background:#3a1620;color:#ffb3bc;padding:8px 12px}
</style></head><body><h1>✅ ${esc(title)}</h1>
<div class="row"><input id="in" placeholder="مهمة جديدة…"><button id="add">إضافة</button></div>
<div id="list"></div><p style="opacity:.6;text-align:center;font-size:13px">تُحفظ المهام على جهازك</p>
<script>
let items=JSON.parse(localStorage.getItem('todo_items')||'[]');
const list=document.getElementById('list'),inp=document.getElementById('in');
function render(){list.innerHTML='';items.forEach((t,i)=>{const d=document.createElement('div');d.className='item'+(t.done?' done':'');
d.innerHTML='<input type="checkbox" '+(t.done?'checked':'')+'><span></span><button class="x">🗑</button>';
d.querySelector('span').textContent=t.text;
d.querySelector('input').onchange=e=>{items[i].done=e.target.checked;save();render()};
d.querySelector('.x').onclick=()=>{items.splice(i,1);save();render()};list.appendChild(d)})}
function save(){localStorage.setItem('todo_items',JSON.stringify(items))}
document.getElementById('add').onclick=()=>{const v=inp.value.trim();if(!v)return;items.unshift({text:v,done:false});inp.value='';save();render()};
inp.onkeydown=e=>{if(e.key==='Enter')document.getElementById('add').click()};
render();
</script></body></html>`
  log('  ✓ todo app generated', 'ok')
  return { files: { 'index.html': hardenForSandbox(html) }, entry: 'index.html', engine: 'offline' }
}

function appNotes(title, d, log) {
  const html = `<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(title)}</title><style>
body{margin:0;font-family:${esc(d.font)};background:${esc(d.c0)};color:#fff;padding:16px;max-width:560px;margin:auto}
textarea{width:100%;min-height:110px;padding:13px;border-radius:12px;border:1px solid #24365c;background:#13203a;color:#fff;font-size:15px}
button{background:${esc(d.c1)};color:#fff;border:0;border-radius:10px;padding:12px 20px;font-weight:900;width:100%;margin-top:8px}
.note{background:#13203a;border:1px solid #24365c;border-radius:12px;padding:13px;margin-top:10px;line-height:1.8;white-space:pre-wrap}
</style></head><body><h1>📝 ${esc(title)}</h1>
<textarea id="in" placeholder="اكتب ملاحظة…"></textarea><button id="add">＋ إضافة ملاحظة</button><div id="list"></div>
<script>
let notes=JSON.parse(localStorage.getItem('notes_items')||'[]');const list=document.getElementById('list');
function render(){list.innerHTML='';notes.forEach((n,i)=>{const d=document.createElement('div');d.className='note';d.textContent=n;
const b=document.createElement('button');b.textContent='🗑 حذف';b.style.cssText='background:#3a1620;color:#ffb3bc;margin-top:8px';
b.onclick=()=>{notes.splice(i,1);localStorage.setItem('notes_items',JSON.stringify(notes));render()};d.appendChild(b);list.appendChild(d)})}
document.getElementById('add').onclick=()=>{const v=document.getElementById('in').value.trim();if(!v)return;notes.unshift(v);document.getElementById('in').value='';localStorage.setItem('notes_items',JSON.stringify(notes));render()};
render();
</script></body></html>`
  log('  ✓ notes app generated', 'ok')
  return { files: { 'index.html': hardenForSandbox(html) }, entry: 'index.html', engine: 'offline' }
}

function appCalc(title, d, log) {
  const html = `<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(title)}</title><style>
body{margin:0;font-family:${esc(d.font)};background:${esc(d.c0)};color:#fff;padding:16px;max-width:360px;margin:auto;text-align:center}
#out{background:#13203a;border:1px solid #24365c;border-radius:12px;padding:18px;font-size:30px;min-height:64px;word-break:break-all;margin-bottom:12px}
.grid{display:grid;grid-template-columns:repeat(4,1fr);gap:8px}
button{height:58px;border-radius:12px;border:1px solid #24365c;background:#13203a;color:#fff;font-size:20px;font-weight:800}
button.op{background:${esc(d.c1)}}button.eq{background:#2fd68a;color:#06281a}
</style></head><body><h1>🧮 ${esc(title)}</h1><div id="out">0</div><div class="grid" id="g"></div>
<script>
const keys=['C','⌫','%','÷','7','8','9','×','4','5','6','−','1','2','3','+','±','0','.','='];
const out=document.getElementById('out');let cur='0',prev=null,op=null,fresh=true;
const g=document.getElementById('g');
keys.forEach(k=>{const b=document.createElement('button');b.textContent=k;
if('÷×−+%=±'.includes(k))b.className='op';if(k==='=')b.className='eq';
b.onclick=()=>press(k);g.appendChild(b)});
function show(){out.textContent=cur}
function press(k){
if(/\d/.test(k)){cur=fresh||cur==='0'?k:cur+k;fresh=false}
else if(k==='.'){if(!cur.includes('.'))cur+='.'}
else if(k==='C'){cur='0';prev=null;op=null;fresh=true}
else if(k==='⌫'){cur=cur.length>1?cur.slice(0,-1):'0'}
else if(k==='±'){cur=String(-parseFloat(cur))}
else if(k==='%'){cur=String(parseFloat(cur)/100)}
else if(k==='='){if(prev!==null&&op){cur=String(calc(prev,parseFloat(cur),op));prev=null;op=null;fresh=true}}
else{if(prev!==null&&op&&!fresh){cur=String(calc(prev,parseFloat(cur),op))}prev=parseFloat(cur);op=k;fresh=true}
show()}
function calc(a,b,o){return o==='+'?a+b:o==='−'?a-b:o==='×'?a*b:a/b}
show();
</script></body></html>`
  log('  ✓ calculator app generated', 'ok')
  return { files: { 'index.html': hardenForSandbox(html) }, entry: 'index.html', engine: 'offline' }
}

// ---------- AI builder ----------
export async function buildWithAI(analysis, type, prompt, log) {
  const s = getSettings()
  const prov = PROVIDERS[s.provider]
  if (s.provider === 'offline' || !s.apiKey) return null
  const base = (s.baseUrl || prov.base || '').replace(/\/$/, '')
  const model = s.model || prov.model
  if (!base || !model) return null

  log(`🤖 AI: ${s.provider} · ${model}`, 'dim')
  const sys = 'You are a coding agent. Return ONE complete self-contained index.html file (inline CSS+JS, no external assets) that recreates the described target. No markdown fences, no explanations — only HTML.'
  const user = [
    `Type: ${type}`,
    `Target title: ${analysis.title || ''}`,
    `Headings: ${(analysis.headings || []).join(' | ')}`,
    `Colours: ${(analysis.colors || []).join(', ')}`,
    `Fonts: ${(analysis.fonts || []).join(', ')}`,
    `Visible text sample: ${(analysis.paragraphs || []).join(' ').slice(0, 800)}`,
    `User request: ${prompt}`,
    'Make it fully functional and polished. RTL Arabic UI if the request is Arabic.',
  ].join('\n')

  if (s.provider === 'anthropic') {
    const res = await fetch(base + '/messages', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-api-key': s.apiKey, 'anthropic-version': '2023-06-01', 'anthropic-dangerous-direct-browser-access': 'true' },
      body: JSON.stringify({ model, max_tokens: 4096, system: sys, messages: [{ role: 'user', content: user }] }),
    })
    if (!res.ok) throw new Error('Anthropic HTTP ' + res.status)
    const j = await res.json()
    const text = (j.content || []).map(c => c.text || '').join('')
    return extractHtml(text, log)
  }

  const res = await fetch(base + '/chat/completions', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${s.apiKey}` },
    body: JSON.stringify({ model, messages: [{ role: 'system', content: sys }, { role: 'user', content: user }], temperature: 0.4 }),
  })
  if (!res.ok) {
    const body = await res.text().catch(() => '')
    throw new Error(`HTTP ${res.status} ${body.slice(0, 120)}`)
  }
  const j = await res.json()
  const text = j.choices?.[0]?.message?.content || ''
  return extractHtml(text, log)
}

function extractHtml(text, log) {
  if (!text) throw new Error('empty AI response')
  const fence = text.match(/```(?:html)?\s*([\s\S]*?)```/i)
  let html = fence ? fence[1] : text
  const start = html.search(/<!doctype html/i)
  if (start > 0) html = html.slice(start)
  if (!/<!doctype html/i.test(html)) html = '<!doctype html><html><head><meta charset="utf-8"></head><body>' + html + '</body></html>'
  log(`  ✓ AI generated ${html.length} bytes`, 'ok')
  return { files: { 'index.html': hardenForSandbox(html) }, entry: 'index.html', engine: 'ai' }
}

// Cheap ping: one short request instead of asking the model to generate a page
// (a full build would burn tokens and rate limit just to validate a key).
export async function testConnection(log) {
  const s = getSettings()
  if (s.provider === 'offline') { log('ℹ offline mode — no key needed', 'dim'); return true }
  const prov = PROVIDERS[s.provider]
  const base = (s.baseUrl || prov.base || '').replace(/\/$/, '')
  const model = s.model || prov.model
  if (!s.apiKey) { log('✗ no API key set', 'err'); return false }
  if (!base || !model) { log('✗ base URL and model are required', 'err'); return false }
  try {
    const res = s.provider === 'anthropic'
      ? await fetch(base + '/messages', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'x-api-key': s.apiKey, 'anthropic-version': '2023-06-01', 'anthropic-dangerous-direct-browser-access': 'true' },
          body: JSON.stringify({ model, max_tokens: 8, messages: [{ role: 'user', content: 'ping' }] }),
        })
      : await fetch(base + '/chat/completions', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${s.apiKey}` },
          body: JSON.stringify({ model, max_tokens: 8, messages: [{ role: 'user', content: 'ping' }] }),
        })
    if (!res.ok) {
      const body = await res.text().catch(() => '')
      log(`✗ HTTP ${res.status} ${body.slice(0, 100)}`, 'err')
      return false
    }
    log('✓ key accepted', 'ok')
    return true
  } catch (e) {
    log('✗ ' + e.message + ' (network/CORS?)', 'err')
    return false
  }
}
