// Offline game engines: each one is a complete, playable single-file game.
// The builder picks an engine from the user's prompt (Arabic or English), so the
// app is not stuck on three templates — every engine has real mechanics.

const esc = (s) =>
  String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]))

// Shared runtime injected into every game: toast helper + safe "best score".
// `localStorage` here is rewritten to the sandbox shim by hardenForSandbox().
const COMMON = `
function say(m){const d=document.createElement('div');d.textContent=m;
d.style.cssText='position:fixed;inset-inline:12px;bottom:12px;background:#2d81ff;color:#fff;padding:12px;border-radius:10px;font-weight:800;text-align:center;z-index:99;font-size:14px';
document.body.appendChild(d);setTimeout(function(){d.remove()},2400)}
function keep(k,v){try{localStorage.setItem(k,String(v))}catch(e){}}
function read(k,d){try{var v=localStorage.getItem(k);return v===null?d:+v}catch(e){return d}}
function vibrate(ms){try{navigator.vibrate&&navigator.vibrate(ms||12)}catch(e){}}
`

function doc(theme, { title, style = '', body = '', script = '' }) {
  const { c0 = '#0b1220', c1 = '#2d81ff', font = 'system-ui, sans-serif' } = theme || {}
  return `<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no">
<title>${esc(title)}</title><style>
:root{--bg:${esc(c0)};--pri:${esc(c1)};--font:${esc(font)}}
*{box-sizing:border-box}
body{margin:0;font-family:var(--font);background:var(--bg);color:#fff;text-align:center;padding:14px;overscroll-behavior:none;-webkit-tap-highlight-color:transparent}
h1{font-size:20px;margin:4px 0 8px}
canvas{background:#0f1a30;border:2px solid var(--pri);border-radius:14px;max-width:94vw;touch-action:none;display:block;margin:0 auto}
.hud{display:flex;gap:14px;justify-content:center;font-weight:800;margin:8px 0;font-size:14px;flex-wrap:wrap}
.hud b{color:var(--pri)}
button{background:var(--pri);color:#fff;border:0;border-radius:12px;padding:13px 22px;font-weight:900;font-size:15px;margin:4px;font-family:inherit}
button:active{transform:scale(.96)}
.pad{display:flex;gap:10px;justify-content:center;margin-top:10px;flex-wrap:wrap}
.pad button{width:74px;height:56px;font-size:22px;padding:0}
.hint{opacity:.65;font-size:12px;line-height:1.7;margin:10px 0 0}
${style}
</style></head><body>
<h1>${title}</h1>
${body}
<script>${COMMON}
${script}
</script></body></html>`
}

/* ------------------------------------------------------------------ */
/* 1. Snake                                                            */
/* ------------------------------------------------------------------ */
function snake(theme, title) {
  return doc(theme, {
    title: '🐍 ' + title,
    body: `<div class="hud"><span>النقاط: <b id="s">0</b></span><span>الأفضل: <b id="b">0</b></span></div>
<canvas id="c" width="360" height="360"></canvas>
<div class="pad"><button data-d="0,-1">▲</button></div>
<div class="pad"><button data-d="-1,0">◀</button><button data-d="0,1">▼</button><button data-d="1,0">▶</button></div>
<p class="hint">الأسهم أو الأزرار أو المسح على الشاشة</p>`,
    script: `
var cv=document.getElementById('c'),x=cv.getContext('2d'),N=18,cell=20;
var snake,dir,food,score,best=read('snake_best',0),run=false,timer;
document.getElementById('b').textContent=best;
function reset(){snake=[{x:9,y:9},{x:8,y:9},{x:7,y:9}];dir={x:1,y:0};score=0;place();draw();upd()}
function place(){do{food={x:Math.floor(Math.random()*N),y:Math.floor(Math.random()*N)}}while(snake.some(function(s){return s.x===food.x&&s.y===food.y}))}
function upd(){document.getElementById('s').textContent=score}
function draw(){x.fillStyle='#0f1a30';x.fillRect(0,0,360,360);
x.fillStyle='#ff6b7a';x.fillRect(food.x*cell+2,food.y*cell+2,cell-4,cell-4);
snake.forEach(function(s,i){x.fillStyle=i?'#2fd68a':'#fff';x.fillRect(s.x*cell+1,s.y*cell+1,cell-2,cell-2)})}
function step(){var h={x:snake[0].x+dir.x,y:snake[0].y+dir.y};
if(h.x<0||h.y<0||h.x>=N||h.y>=N||snake.some(function(s){return s.x===h.x&&s.y===h.y})){stop();say('انتهت اللعبة! النقاط: '+score);return}
snake.unshift(h);
if(h.x===food.x&&h.y===food.y){score+=10;best=Math.max(best,score);keep('snake_best',best);document.getElementById('b').textContent=best;place();vibrate()}
else snake.pop();
upd();draw()}
function stop(){run=false;clearInterval(timer)}
function setD(dx,dy){if(dir.x===-dx&&dir.y===-dy)return;dir={x:dx,y:dy}}
document.querySelectorAll('.pad button').forEach(function(b){b.onclick=function(){var a=b.dataset.d.split(',').map(Number);setD(a[0],a[1])}});
addEventListener('keydown',function(e){var m={ArrowUp:[0,-1],ArrowDown:[0,1],ArrowLeft:[-1,0],ArrowRight:[1,0]}[e.key];if(m)setD(m[0],m[1])});
var tx,ty;
cv.addEventListener('touchstart',function(e){tx=e.touches[0].clientX;ty=e.touches[0].clientY},{passive:true});
cv.addEventListener('touchend',function(e){var dx=e.changedTouches[0].clientX-tx,dy=e.changedTouches[0].clientY-ty;
if(Math.abs(dx)>Math.abs(dy))setD(Math.sign(dx),0);else setD(0,Math.sign(dy))},{passive:true});
reset();
if(!run){run=true;timer=setInterval(step,140)}
`,
  })
}

/* ------------------------------------------------------------------ */
/* 2. 2048                                                             */
/* ------------------------------------------------------------------ */
function g2048(theme, title) {
  return doc(theme, {
    title: title,
    style: `.grid{display:grid;grid-template-columns:repeat(4,min(19vw,74px));gap:8px;justify-content:center;margin:14px auto}
.cell{width:min(19vw,74px);height:min(19vw,74px);border-radius:12px;background:#1c2c4d;display:grid;place-items:center;font-size:clamp(16px,5vw,26px);font-weight:900}`,
    body: `<div class="hud"><span>النقاط: <b id="s">0</b></span><span>الأفضل: <b id="b">0</b></span></div>
<div class="grid" id="g"></div><button id="new">لعبة جديدة</button>
<p class="hint">اسحب بإصبعك أو استخدم الأسهم</p>`,
    script: `
var b,s,g=document.getElementById('g'),best=read('g2048_best',0);
document.getElementById('b').textContent=best;
function init(){b=Array(16).fill(0);s=0;add();add();draw()}
function add(){var e=b.map(function(v,i){return v?null:i}).filter(function(v){return v!==null});if(!e.length)return;b[e[Math.floor(Math.random()*e.length)]]=Math.random()<.9?2:4}
function draw(){g.innerHTML='';b.forEach(function(v){var d=document.createElement('div');d.className='cell';d.textContent=v||'';
d.style.background=v?['#2d81ff','#38bdf8','#2fd68a','#ffb43c','#ff6b7a','#8b5cf6','#f472b6','#facc15','#fff'][Math.min(8,Math.log2(v))]:'#1c2c4d';
d.style.color=v>4?'#111':'#fff';g.appendChild(d)});document.getElementById('s').textContent=s;
if(best)document.getElementById('b').textContent=best}
function can(){for(var i=0;i<16;i++){if(!b[i])return true;if(i%4<3&&b[i]===b[i+1])return true;if(i<12&&b[i]===b[i+4])return true}return false}
function move(dir){if(!can())return;var moved=false,nb=b.slice();
for(var r=0;r<4;r++){var row=[],i;
for(var c=0;c<4;c++){if(dir==='l')i=r*4+c;if(dir==='r')i=r*4+(3-c);if(dir==='u')i=c*4+r;if(dir==='d')i=(3-c)*4+r;if(nb[i])row.push(nb[i])}
var out=[];
for(var k=0;k<row.length;k++){if(row[k]===row[k+1]){out.push(row[k]*2);s+=row[k]*2;k++;moved=true}else out.push(row[k])}
while(out.length<4)out.push(0);
for(var j=0;j<4;j++){if(dir==='l')i=r*4+j;if(dir==='r')i=r*4+(3-j);if(dir==='u')i=j*4+r;if(dir==='d')i=(3-j)*4+r;if(nb[i]!==out[j])moved=true;nb[i]=out[j]}}
if(moved){b=nb;add();best=Math.max(best,parseInt(s,10)||0);keep('g2048_best',best);draw();
if(!can())setTimeout(function(){say('انتهت اللعبة! النقاط: '+s)},120);vibrate()}else say('لا حركة في هذا الاتجاه')}
document.getElementById('new').onclick=init;
addEventListener('keydown',function(e){var m={ArrowLeft:'l',ArrowRight:'r',ArrowUp:'u',ArrowDown:'d'}[e.key];if(m){e.preventDefault();move(m)}});
var tx,ty;
g.addEventListener('touchstart',function(e){tx=e.touches[0].clientX;ty=e.touches[0].clientY},{passive:true});
g.addEventListener('touchend',function(e){var dx=e.changedTouches[0].clientX-tx,dy=e.changedTouches[0].clientY-ty;
if(Math.abs(dx)>Math.abs(dy))move(dx>0?'r':'l');else move(dy>0?'d':'u')},{passive:true});
init();
`,
  })
}

/* ------------------------------------------------------------------ */
/* 3. Memory pairs                                                     */
/* ------------------------------------------------------------------ */
function memory(theme, title) {
  return doc(theme, {
    title: '🧠 ' + title,
    style: `.grid{display:grid;grid-template-columns:repeat(4,min(20vw,74px));gap:10px;justify-content:center;margin:16px auto}
.card{width:min(20vw,74px);height:min(20vw,74px);border-radius:12px;background:#1c2c4d;display:grid;place-items:center;font-size:clamp(20px,6vw,34px);cursor:pointer;transition:.2s}
.card.open{background:#fff}.card.done{background:#2fd68a;opacity:.85}`,
    body: `<div class="hud"><span>المحاولات: <b id="t">0</b></span><span>الأزواج: <b id="m">0</b>/8</span></div>
<div class="grid" id="g"></div><button id="new">لعبة جديدة</button>`,
    script: `
var E=['🍎','🚀','🎮','⭐','🌙','🔥','💎','🎵'],first,lock,tries,matched;
function init(){var deck=E.concat(E).sort(function(){return Math.random()-.5});
first=null;lock=false;tries=0;matched=0;
document.getElementById('t').textContent=0;document.getElementById('m').textContent=0;
var g=document.getElementById('g');g.innerHTML='';
deck.forEach(function(e){var c=document.createElement('div');c.className='card';c.dataset.e=e;c.textContent='?';
c.onclick=function(){if(lock||c.classList.contains('open')||c.classList.contains('done'))return;
c.classList.add('open');c.textContent=e;
if(!first){first=c;return}
tries++;document.getElementById('t').textContent=tries;
if(first.dataset.e===e){var a=first;first.classList.add('done');c.classList.add('done');matched++;
document.getElementById('m').textContent=matched;first=null;vibrate();
if(matched===8)setTimeout(function(){say('🎉 فزت في '+tries+' محاولة!')},250)}
else{lock=true;var f=first;first=null;setTimeout(function(){f.classList.remove('open');f.textContent='?';c.classList.remove('open');c.textContent='?';lock=false},700)}};
g.appendChild(c)})}
document.getElementById('new').onclick=init;
init();
`,
  })
}

/* ------------------------------------------------------------------ */
/* 4. Breakout                                                         */
/* ------------------------------------------------------------------ */
function breakout(theme, title) {
  return doc(theme, {
    title: '🧱 ' + title,
    body: `<div class="hud"><span>النقاط: <b id="s">0</b></span><span>الكرات: <b id="l">3</b></span></div>
<canvas id="c" width="360" height="480"></canvas>
<button id="go">▶ ابدأ</button>
<p class="hint">حرّك المضرب بإصبعك على الشاشة</p>`,
    script: `
var cv=document.getElementById('c'),x=cv.getContext('2d'),W=360,H=480;
var px=140,pw=84,ph=12,ball,bricks=[],score=0,lives=3,running=false,t=0;
for(var r=0;r<5;r++)for(var c=0;c<7;c++)bricks.push({x:12+c*48,y:60+r*26,w:42,h:18,alive:true,row:r});
function reset(){ball={x:px+pw/2,y:H-46,vx:2.6*(Math.random()<.5?-1:1),vy:-3.2,r:7}}
function draw(){
x.fillStyle='#0f1a30';x.fillRect(0,0,W,H);
var cols=['#ff6b7a','#ffb43c','#2fd68a','#38bdf8','#8b5cf6'];
bricks.forEach(function(b){if(!b.alive)return;x.fillStyle=cols[b.row%5];x.fillRect(b.x,b.y,b.w,b.h)});
x.fillStyle='#fff';x.fillRect(px,H-30,pw,ph);
x.beginPath();x.arc(ball.x,ball.y,ball.r,0,7);x.fillStyle='#ffd166';x.fill();
document.getElementById('s').textContent=score;
document.getElementById('l').textContent=lives}
function tick(){
t++;if(!running)return;
ball.x+=ball.vx;ball.y+=ball.vy;
if(ball.x<7){ball.x=7;ball.vx*=-1}
if(ball.x>W-7){ball.x=W-7;ball.vx*=-1}
if(ball.y<7){ball.y=7;ball.vy*=-1}
if(ball.y>H-30-ball.r&&ball.y<H-18+ball.r&&ball.x>px&&ball.x<px+pw){ball.vy=-Math.abs(ball.vy);ball.vx+=(ball.x-(px+pw/2))*0.06;vibrate(8)}
if(ball.y>H){lives--;draw();if(lives<=0){running=false;say('انتهت اللعبة! النقاط: '+score);return}reset();return}
bricks.forEach(function(b){if(!b.alive)return;
if(ball.x>b.x-ball.r&&ball.x<b.x+b.w+ball.r&&ball.y>b.y-ball.r&&ball.y<b.y+b.h+ball.r){
b.alive=false;score+=10;ball.vy*=-1;vibrate(8);
if(!bricks.some(function(q){return q.alive})){running=false;say('🎉 ربحت! النقاط: '+score)}}});
draw();
if(t%4===0)requestAnimationFrame(tick);else requestAnimationFrame(tick)}
function start(){if(running)return;score=0;lives=3;bricks.forEach(function(b){b.alive=true});reset();running=true;say('ابدأ!')}
document.getElementById('go').onclick=start;
function movePaddle(clientX){var r=cv.getBoundingClientRect();var rel=(clientX-r.left)/r.width*W;px=Math.max(0,Math.min(W-(pw),rel-pw/2))}
cv.addEventListener('touchmove',function(e){e.preventDefault();movePaddle(e.touches[0].clientX)},{passive:false});
cv.addEventListener('touchstart',function(e){e.preventDefault();movePaddle(e.touches[0].clientX)},{passive:false});
cv.addEventListener('mousemove',function(e){movePaddle(e.clientX)});
addEventListener('keydown',function(e){if(e.key==='ArrowLeft')px=Math.max(0,px-24);if(e.key==='ArrowRight')px=Math.min(W-pw,px+24);if(e.key===' '){e.preventDefault();start()}});
reset();draw();tick();
`,
  })
}

/* ------------------------------------------------------------------ */
/* 5. Platformer                                                       */
/* ------------------------------------------------------------------ */
function platformer(theme, title) {
  return doc(theme, {
    title: '🏃 ' + title,
    body: `<div class="hud"><span>النقاط: <b id="s">0</b></span><span>الحياة: <b id="h">3</b></span></div>
<canvas id="c" width="360" height="280"></canvas>
<div class="pad"><button id="lf">◀</button><button id="jp">⤒</button><button id="rt">▶</button></div>
<p class="hint">اجمع العملات واوصل للعلم — لا تسقط في الحفر</p>`,
    script: `
var cv=document.getElementById('c'),x=cv.getContext('2d'),W=360,H=280;
var world=1800,px=30,py=180,vx=0,vy=0,onGround=false,cam=0,score=0,hp=3,win=false;
var plats=[],coins=[];
function P(a,b,w){plats.push({x:a,y:b,w:w,h:16})}
P(0,240,260);P(300,240,180);P(520,200,140);P(700,240,120);P(860,180,160);P(1060,240,200);P(1300,200,120);P(1460,240,260);
for(var i=0;i<plats.length;i++){var pl=plats[i];for(var k=0;k<2;k++)coins.push({x:pl.x+30+k*(pl.w-60),y:pl.y-42,got:false})}
function draw(){
x.fillStyle='#0f1a30';x.fillRect(0,0,W,H);
x.save();x.translate(-cam,0);
plats.forEach(function(p){x.fillStyle='#2d81ff';x.fillRect(p.x,p.y,p.w,p.h)});
coins.forEach(function(c){if(c.got)return;x.beginPath();x.arc(c.x,c.y,7,0,7);x.fillStyle='#ffd166';x.fill()});
x.fillStyle='#2fd68a';x.fillRect(1740,180,10,60);x.fillRect(1750,180,34,14);
x.fillStyle='#fff';x.fillRect(px,py,22,26);x.fillStyle='#2d81ff';x.fillRect(px+4,py+6,14,8);
x.restore();
document.getElementById('s').textContent=score;document.getElementById('h').textContent=hp}
function loop(){
if(!win){
vy+=0.55;px+=vx;py+=vy;
onGround=false;
var feet=py+26;
plats.forEach(function(p){
if(px+22>p.x&&px<p.x+p.w&&feet>=p.y&&feet<=p.y+p.h+14&&vy>=0){py=p.y-26;vy=0;onGround=true}});
coins.forEach(function(c){if(!c.got&&Math.abs(c.x-(px+11))<20&&Math.abs(c.y-(py+13))<26){c.got=true;score+=10;vibrate(8)}});
if(px>0&&px<1760&&py<H&&onGround&&py>200)px=px;
if(py>H+60){hp--;px=30;py=180;vy=0;if(hp<=0){say('انتهت اللعبة! النقاط: '+score);win=true}}
if(px>1700){win=true;say('🎉 وصلت! النقاط: '+score)}
cam=Math.max(0,Math.min(world-W,px-140));
draw()}
requestAnimationFrame(loop)}
document.getElementById('lf').onclick=function(){vx=-3};
document.getElementById('rt').onclick=function(){vx=3};
document.getElementById('jp').onclick=function(){if(onGround){vy=-10;onGround=false}};
addEventListener('keydown',function(e){if(e.key==='ArrowLeft')vx=-3;if(e.key==='ArrowRight')vx=3;if(e.key===' '||e.key==='ArrowUp'){e.preventDefault();if(onGround){vy=-10;onGround=false}}});
addEventListener('keyup',function(e){if(e.key==='ArrowLeft'||e.key==='ArrowRight')vx=0});
draw();loop();
`,
  })
}

/* ------------------------------------------------------------------ */
/* 6. Space shooter                                                    */
/* ------------------------------------------------------------------ */
function shooter(theme, title) {
  return doc(theme, {
    title: '🚀 ' + title,
    body: `<div class="hud"><span>النقاط: <b id="s">0</b></span><span>الحياة: <b id="h">3</b></span></div>
<canvas id="c" width="360" height="440"></canvas>
<button id="go">▶ ابدأ</button>
<p class="hint">اسحب سفينتك — الإطلاق تلقائي</p>`,
    script: `
var cv=document.getElementById('c'),x=cv.getContext('2d'),W=360,H=440;
var px=160,py=H-46,bullets=[],foes=[],score=0,hp=3,run=false,fr=0;
function spawn(){foes=[];for(var r=0;r<3;r++)for(var c=0;c<6;c++)foes.push({x:26+c*52,y:30+r*44,alive:true,dir:1,t:r})}
function draw(){x.fillStyle='#0f1a30';x.fillRect(0,0,W,H);
x.fillStyle='#2fd68a';x.beginPath();x.moveTo(px,py-15);x.lineTo(px-15,py+13);x.lineTo(px+15,py+13);x.closePath();x.fill();
x.fillStyle='#ffd166';bullets.forEach(function(b){x.fillRect(b.x-2,b.y-9,4,10)});
foes.forEach(function(f){if(!f.alive)return;x.fillStyle=['#ff6b7a','#8b5cf6','#38bdf8'][f.t%3];x.fillRect(f.x-14,f.y-11,28,22)});
document.getElementById('s').textContent=score;document.getElementById('h').textContent=hp}
function loop(){
if(run){
fr++;
if(fr%16===0)bullets.push({x:px,y:py-14});
bullets.forEach(function(b){b.y-=7});
bullets=bullets.filter(function(b){return b.y>-10});
var edge=false;
foes.forEach(function(f){if(!f.alive)return;
f.x+=0.7*f.dir;
if(f.x>W-20||f.x<20)edge=true;
bullets.forEach(function(b){
if(Math.abs(b.x-f.x)<18&&Math.abs(b.y-f.y)<16&&f.alive){f.alive=false;score+=20;b.y=-99;vibrate(8)}});
if(Math.abs(f.x-px)<20&&Math.abs(f.y-py)<22&&f.alive){f.alive=false;hp--;vibrate(40)};});
if(edge)foes.forEach(function(f){f.dir*=-1;f.y+=14});
foes.forEach(function(f){if(f.alive&&f.y>py-20){hp=0}});
if(!foes.some(function(f){return f.alive})){say('🎉 ربحت! النقاط: '+score);run=false}
if(hp<=0){run=false;say('انتهت اللعبة! النقاط: '+score)}
}
draw();requestAnimationFrame(loop)}
function start(){if(run)return;spawn();bullets=[];score=0;hp=3;run=true}
document.getElementById('go').onclick=start;
function aim(clientX,clientY){var r=cv.getBoundingClientRect(),sx=r.width/W,sy=r.height/H;
px=Math.max(20,Math.min(W-20,(clientX-r.left)/sx));py=Math.max(60,Math.min(H-20,(clientY-r.top)/sy+26))}
cv.addEventListener('touchmove',function(e){e.preventDefault();aim(e.touches[0].clientX,e.touches[0].clientY)},{passive:false});
cv.addEventListener('touchstart',function(e){e.preventDefault();aim(e.touches[0].clientX,e.touches[0].clientY)},{passive:false});
addEventListener('keydown',function(e){if(e.key==='ArrowLeft')px=Math.max(20,px-20);if(e.key==='ArrowRight')px=Math.min(W-20,px+20);if(e.key===' '){e.preventDefault();start()}});
spawn();draw();loop();
`,
  })
}

/* ------------------------------------------------------------------ */
/* 7. Endless runner                                                   */
/* ------------------------------------------------------------------ */
function runner(theme, title) {
  return doc(theme, {
    title: '🏃‍♂️ ' + title,
    body: `<div class="hud"><span>المسافة: <b id="s">0</b></span><span>الأفضل: <b id="b">0</b></span></div>
<canvas id="c" width="360" height="260"></canvas>
<button id="go">▶ ابدأ</button>
<p class="hint">المس الشاشة أو اضغط ↑ للقفز</p>`,
    script: `
var cv=document.getElementById('c'),x=cv.getContext('2d'),W=360,H=260;
var py=210,vy=0,jumping=false,obs=[],score=0,speed=4,run=false,best=read('runner_best',0),spawnT=0;
document.getElementById('b').textContent=best;
function draw(){x.fillStyle='#0f1a30';x.fillRect(0,0,W,H);
x.fillStyle='#1c2c4d';x.fillRect(0,228,W,H-228);
x.fillStyle='#fff';x.fillRect(46,py,24,30);x.fillStyle='#2d81ff';x.fillRect(50,py+8,16,12);
x.fillStyle='#ff6b7a';obs.forEach(function(o){x.fillRect(o.x,o.h?196:212,o.w,o.h?32:16)});
document.getElementById('s').textContent=Math.floor(score);document.getElementById('b').textContent=best}
function loop(){
if(run){
score+=0.4;speed=4+score/300;
vy+=0.7;py+=vy;
if(py>210){py=210;vy=0;jumping=false}
spawnT++;
if(spawnT>Math.max(38,90-speed*7)){spawnT=0;obs.push({x:W+10,w:18+Math.random()*16,h:Math.random()<.5})}
obs.forEach(function(o){o.x-=speed});
obs=obs.filter(function(o){return o.x>-40});
obs.forEach(function(o){
var oy=o.h?196:212;
if(46+24>o.x&&46<o.x+o.w&&py+30>oy){run=false;say('اصطدمت! المسافة: '+Math.floor(score));best=Math.max(best,Math.floor(score));keep('runner_best',best)}});
}
draw();requestAnimationFrame(loop)}
function jump(){if(!run){run=true;return}if(!jumping){vy=-11;jumping=true;vibrate(8)}}
document.getElementById('go').onclick=function(){if(!run){py=210;vy=0;obs=[];score=0;spawnT=0;run=true}};
cv.addEventListener('touchstart',function(e){e.preventDefault();jump()},{passive:false});
addEventListener('keydown',function(e){if(e.key==='ArrowUp'||e.key===' '){e.preventDefault();jump()}});
draw();loop();
`,
  })
}

/* ------------------------------------------------------------------ */
/* 8. Flappy                                                           */
/* ------------------------------------------------------------------ */
function flappy(theme, title) {
  return doc(theme, {
    title: '🐤 ' + title,
    body: `<div class="hud"><span>النقاط: <b id="s">0</b></span><span>الأفضل: <b id="b">0</b></span></div>
<canvas id="c" width="320" height="440"></canvas>
<button id="go">▶ ابدأ</button>
<p class="hint">المس الشاشة للطيران بين الأنابيب</p>`,
    script: `
var cv=document.getElementById('c'),x=cv.getContext('2d'),W=320,H=440;
var py=200,vy=0,pipes=[],score=0,run=false,dead=false,best=read('flappy_best',0),gap=132,frame=0;
document.getElementById('b').textContent=best;
function reset(){py=200;vy=0;pipes=[];score=0;dead=false;frame=0}
function draw(){x.fillStyle='#0f1a30';x.fillRect(0,0,W,H);
x.fillStyle='#2fd68a';pipes.forEach(function(p){x.fillRect(p.x,0,44,p.top);x.fillRect(p.x,p.top+gap,44,H-p.top-gap)});
x.fillStyle='#ffd166';x.beginPath();x.arc(70,py,13,0,7);x.fill();
x.fillStyle='#111';x.beginPath();x.arc(75,py-4,2.5,0,7);x.fill();
document.getElementById('s').textContent=score;document.getElementById('b').textContent=best}
function loop(){
if(run){
vy+=0.42;py+=vy;frame++;
if(frame%80===0)pipes.push({x:W,top:60+Math.random()*(H-gap-160),scored:false});
pipes.forEach(function(p){p.x-=2.6;
if(!p.scored&&p.x+44<70){p.scored=true;score++;vibrate(8);if(score>best){best=score;keep('flappy_best',best)}}});
pipes=pipes.filter(function(p){return p.x>-50});
if(py<14||py>H-14){die()}
pipes.forEach(function(p){
if(70+13>p.x&&70-13<p.x+44&&(py-13<p.top||py+13>p.top+gap))die()});
}
draw();requestAnimationFrame(loop)}
function die(){if(!run)return;run=false;dead=true;say('سقطت! النقاط: '+score)}
function flap(){if(dead){reset();run=true;return}
if(!run){run=true}
vy=-6.4;vibrate(8)}
cv.addEventListener('touchstart',function(e){e.preventDefault();flap()},{passive:false});
addEventListener('keydown',function(e){if(e.key===' '||e.key==='ArrowUp'){e.preventDefault();flap()}});
document.getElementById('go').onclick=function(){if(dead)reset();run=true};
reset();draw();loop();
`,
  })
}

/* ------------------------------------------------------------------ */
/* 9. Pong                                                             */
/* ------------------------------------------------------------------ */
function pong(theme, title) {
  return doc(theme, {
    title: '🏓 ' + title,
    body: `<div class="hud"><span>أنت: <b id="a">0</b></span><span>الحاسوب: <b id="b">0</b></span></div>
<canvas id="c" width="360" height="300"></canvas>
<button id="go">▶ ابدأ</button>
<p class="hint">حرّك مضربك رأسياً — أول من يصل 7 يفوز</p>`,
    script: `
var cv=document.getElementById('c'),x=cv.getContext('2d'),W=360,H=300;
var py=110,ay=110,ph=64,ball={x:W/2,y:H/2,vx:3.2,vy:2.4},me=0,ai=0,run=false;
function draw(){x.fillStyle='#0f1a30';x.fillRect(0,0,W,H);
x.setLineDash([8,10]);x.strokeStyle='rgba(255,255,255,.2)';x.beginPath();x.moveTo(W/2,0);x.lineTo(W/2,H);x.stroke();x.setLineDash([]);
x.fillStyle='#2fd68a';x.fillRect(8,py,10,ph);
x.fillStyle='#ff6b7a';x.fillRect(W-18,ay,10,ph);
x.fillStyle='#fff';x.beginPath();x.arc(ball.x,ball.y,7,0,7);x.fill();
document.getElementById('a').textContent=me;document.getElementById('b').textContent=ai}
function reset(dir){ball={x:W/2,y:H/2,vx:3.2*dir,vy:(Math.random()*2-1)*2.4}}
function loop(){
if(run){
ball.x+=ball.vx;ball.y+=ball.vy;
if(ball.y<8){ball.y=8;ball.vy*=-1}
if(ball.y>H-8){ball.y=H-8;ball.vy*=-1}
if(ball.x<18&&ball.y>py&&ball.y<py+ph){ball.vx=Math.abs(ball.vx)*1.05;ball.vy+=(ball.y-(py+ph/2))*0.07;vibrate(10)}
if(ball.x>W-18&&ball.y>ay&&ball.y<ay+ph){ball.vx=-Math.abs(ball.vx)*1.05;ball.vy+=(ball.y-(ay+ph/2))*0.07}
if(ball.x<0){ai++;reset(1)}
if(ball.x>W){me++;reset(-1)}
var target=ball.y-ph/2;ay+=Math.sign(target-ay)*Math.min(3.1,Math.abs(target-ay));
if(me>=7||ai>=7){run=false;say(me>=7?'🎉 فزت!':'خسرت — جرّب مرة أخرى')}
}
draw();requestAnimationFrame(loop)}
function move(clientY){var r=cv.getBoundingClientRect();py=Math.max(0,Math.min(H-ph,(clientY-r.top)/r.height*H-ph/2))}
cv.addEventListener('touchmove',function(e){e.preventDefault();move(e.touches[0].clientY)},{passive:false});
cv.addEventListener('touchstart',function(e){e.preventDefault();move(e.touches[0].clientY)},{passive:false});
addEventListener('keydown',function(e){if(e.key==='ArrowUp')py=Math.max(0,py-22);if(e.key==='ArrowDown')py=Math.min(H-ph,py+22)});
document.getElementById('go').onclick=function(){me=0;ai=0;reset(1);run=true};
draw();loop();
`,
  })
}

/* ------------------------------------------------------------------ */
/* 10. Quiz                                                            */
/* ------------------------------------------------------------------ */
function quiz(theme, title) {
  return doc(theme, {
    title: '❓ ' + title,
    style: `.q{background:#13203a;border:1px solid #24365c;border-radius:14px;padding:16px;margin:12px auto;max-width:520px;font-size:17px;font-weight:800;line-height:1.7}
.opts{display:grid;gap:10px;max-width:520px;margin:0 auto}
.opt{background:#13203a;border:1px solid #2d81ff;border-radius:12px;padding:14px;font-size:15px;text-align:start}
.opt.ok{background:#12452f;border-color:#2fd68a}.opt.no{background:#4a1620;border-color:#ff6b7a}
.bar{height:8px;background:#1c2c4d;border-radius:6px;max-width:520px;margin:10px auto;overflow:hidden}
.bar i{display:block;height:100%;background:var(--pri);width:0;transition:.3s}`,
    body: `<div class="hud"><span>سؤال <b id="n">1</b>/<b id="tot">8</b></span><span>النقاط: <b id="s">0</b></span></div>
<div class="bar"><i id="p"></i></div><div class="q" id="q">…</div><div class="opts" id="o"></div>
<p class="hint">اختر إجابة واحدة لكل سؤال</p>`,
    script: `
var QS=[
{q:'كم يساوي 7 × 8 ؟',o:['54','56','64','49'],a:1},
{q:'ما عاصمة اليمن؟',o:['عدن','صنعاء','تعز','المكلا'],a:1},
{q:'كم عدد أيام السنة الميلادية؟',o:['360','365','366','350'],a:1},
{q:'أي كوكب هو الأقرب للشمس؟',o:['الزهرة','عطارد','المريخ','الأرض'],a:1},
{q:'ما ناتج 15 + 27 ؟',o:['42','32','41','52'],a:0},
{q:'كم عدد أضلاع المثلث؟',o:['4','5','3','6'],a:2},
{q:'ما هو أكبر محيط في العالم؟',o:['الأطلسي','الهندي','المتجمد','الهادئ'],a:3},
{q:'ما ناتج 9 × 9 ؟',o:['81','72','99','89'],a:0}
];
var i=0,score=0,locked=false;
document.getElementById('tot').textContent=QS.length;
function render(){var q=QS[i];document.getElementById('n').textContent=i+1;
document.getElementById('q').textContent=q.q;document.getElementById('p').style.width=(i/QS.length*100)+'%';
var o=document.getElementById('o');o.innerHTML='';
q.o.forEach(function(txt,k){var b=document.createElement('button');b.className='opt';b.textContent=txt;
b.onclick=function(){if(locked)return;locked=true;
if(k===q.a){b.classList.add('ok');score+=10;vibrate(12)}
else{b.classList.add('no');o.children[q.a].classList.add('ok')}
document.getElementById('s').textContent=score;
setTimeout(function(){locked=false;i++;if(i>=QS.length){finish()}else render()},650)};
o.appendChild(b)})}
function finish(){document.getElementById('p').style.width='100%';
document.getElementById('q').textContent='انتهى! نتيجتك '+score+' من '+QS.length*10;
document.getElementById('o').innerHTML='';
var b=document.createElement('button');b.textContent='🔁 إعادة';b.onclick=function(){i=0;score=0;document.getElementById('s').textContent=0;render()};
document.getElementById('o').appendChild(b);
var best=read('quiz_best',0);if(score>best)keep('quiz_best',score);}
render();
`,
  })
}

/* ------------------------------------------------------------------ */
/* 11. Tetris                                                          */
/* ------------------------------------------------------------------ */
function tetris(theme, title) {
  return doc(theme, {
    title: '🧩 ' + title,
    style: `.board{display:grid;grid-template-columns:repeat(10,min(8vw,28px));gap:1px;justify-content:center;margin:10px auto;background:#1c2c4d;padding:4px;border-radius:10px;width:max-content}
.b{width:min(8vw,28px);height:min(8vw,28px);border-radius:3px;background:#0f1a30}`,
    body: `<div class="hud"><span>النقاط: <b id="s">0</b></span><span>الأسطر: <b id="l">0</b></span></div>
<div class="board" id="bd"></div>
<div class="pad"><button id="lf">◀</button><button id="rt">▶</button></div>
<div class="pad"><button id="rot">⟳</button><button id="dn">▼</button></div>
<p class="hint">رتّب القطع وأكمل أسطراً كاملة</p>`,
    script: `
var COLS=10,ROWS=16,grid=[],score=0,lines=0,piece=null,timer=null;
var SHAPES=[[[1,1,1,1]],[[1,1],[1,1]],[[0,1,0],[1,1,1]],[[1,0,0],[1,1,1]],[[0,0,1],[1,1,1]],[[1,1,0],[0,1,1]],[[0,1,1],[1,1,0]]];
var COLORS=['#38bdf8','#ffd166','#8b5cf6','#2fd68a','#ff6b7a','#f472b6','#ffb43c'];
function newGrid(){grid=[];for(var r=0;r<ROWS;r++){var row=[];for(var c=0;c<COLS;c++)row.push(0);grid.push(row)}}
function spawn(){var k=Math.floor(Math.random()*SHAPES.length);
piece={s:SHAPES[k],c:k+1,x:Math.floor((COLS-SHAPES[k][0].length)/2),y:0};
if(collide(0,0)){stop();say('انتهت اللعبة! النقاط: '+score)}}
function collide(dx,dy,shape){var s=shape||piece.s;
for(var r=0;r<s.length;r++)for(var c=0;c<s[r].length;c++){if(!s[r][c])continue;
var nx=piece.x+c+dx,ny=piece.y+r+dy;
if(nx<0||nx>=COLS||ny>=ROWS)return true;
if(ny>=0&&grid[ny][nx])return true}
return false}
function merge(){piece.s.forEach(function(row,r){row.forEach(function(v,c){
if(v&&piece.y+r>=0)grid[piece.y+r][piece.x+c]=piece.c})})}
function clearLines(){var n=0;
for(var r=ROWS-1;r>=0;r--){if(grid[r].every(function(v){return v})){grid.splice(r,1);grid.unshift(new Array(COLS).fill(0));n++;r++}}
if(n){lines+=n;score+=[0,10,30,60,100][n]||100;vibrate(15)}}
function drop(){if(collide(0,1)){merge();clearLines();spawn()}else piece.y++;draw()}
function draw(){var bd=document.getElementById('bd');bd.innerHTML='';
var view=grid.map(function(r){return r.slice()});
if(piece)piece.s.forEach(function(row,r){row.forEach(function(v,c){if(v&&piece.y+r>=0&&piece.y+r<ROWS)view[piece.y+r][piece.x+c]=piece.c})});
view.forEach(function(row){row.forEach(function(v){var d=document.createElement('div');d.className='b';
if(v)d.style.background=COLORS[(v-1)%COLORS.length];bd.appendChild(d)})});
document.getElementById('s').textContent=score;document.getElementById('l').textContent=lines}
function move(dx){if(piece&&!collide(dx,0)){piece.x+=dx;draw()}}
function rotate(){if(!piece)return;var s=piece.s;
var rs=s[0].map(function(_,i){return s.map(function(row){return row[i]}).reverse()});
if(!collide(0,0,rs)){piece.s=rs;draw()}}
function stop(){clearInterval(timer);timer=null}
function start(){newGrid();score=0;lines=0;spawn();draw();
if(timer)clearInterval(timer);timer=setInterval(drop,620)}
document.getElementById('lf').onclick=function(){move(-1)};
document.getElementById('rt').onclick=function(){move(1)};
document.getElementById('rot').onclick=rotate;
document.getElementById('dn').onclick=function(){drop()};
addEventListener('keydown',function(e){
if(e.key==='ArrowLeft')move(-1);if(e.key==='ArrowRight')move(1);
if(e.key==='ArrowUp')rotate();if(e.key==='ArrowDown')drop()});
var tx,ty;
document.getElementById('bd').addEventListener('touchstart',function(e){tx=e.touches[0].clientX;ty=e.touches[0].clientY},{passive:true});
document.getElementById('bd').addEventListener('touchend',function(e){
var dx=e.changedTouches[0].clientX-tx,dy=e.changedTouches[0].clientY-ty;
if(Math.abs(dx)>Math.abs(dy)&&Math.abs(dx)>24)move(dx>0?1:-1);
else if(dy>30)drop();else if(dy<-30)rotate()},{passive:true});
start();
`,
  })
}

/* ------------------------------------------------------------------ */
/* 12. Maze                                                            */
/* ------------------------------------------------------------------ */
function maze(theme, title) {
  return doc(theme, {
    title: '🌀 ' + title,
    body: `<div class="hud"><span>الوقت: <b id="t">0</b>ث</span><span>الحركات: <b id="m">0</b></span></div>
<canvas id="c" width="330" height="330"></canvas>
<button id="go">🔁 متاهة جديدة</button>
<p class="hint">اسحب أو استخدم الأسهم للوصول للنجمة</p>`,
    script: `
var cv=document.getElementById('c'),x=cv.getContext('2d'),N=11,S=30;
var g=[],px=1,py=1,ex=N-2,ey=N-2,moves=0,t0=Date.now(),done=false,timer;
function gen(){g=[];for(var r=0;r<N;r++){var row=[];for(var c=0;c<N;c++)row.push(1);g.push(row)}
function carve(cx,cy){g[cy][cx]=0;
var dirs=[[0,-2],[0,2],[-2,0],[2,0]].sort(function(){return Math.random()-.5});
dirs.forEach(function(d){var nx=cx+d[0],ny=cy+d[1];
if(nx>0&&ny>0&&nx<N-1&&ny<N-1&&g[ny][nx]){g[cy+d[1]/2][cx+d[0]/2]=0;carve(nx,ny)}})}
carve(1,1);g[1][1]=0;g[ey][ex]=0;px=1;py=1;moves=0;done=false;t0=Date.now()}
function draw(){x.fillStyle='#0f1a30';x.fillRect(0,0,N*S,N*S);
for(var r=0;r<N;r++)for(var c=0;c<N;c++){if(g[r][c]){x.fillStyle='#2d81ff';x.fillRect(c*S,r*S,S-1,S-1)}}
x.fillStyle='#ffd166';x.beginPath();x.arc(ex*S+S/2,ey*S+S/2,9,0,7);x.fill();
x.fillStyle='#2fd68a';x.beginPath();x.arc(px*S+S/2,py*S+S/2,10,0,7);x.fill();
document.getElementById('m').textContent=moves;
document.getElementById('t').textContent=done?Math.round(elapsed()/1000):Math.round((Date.now()-t0)/1000)}
function elapsed(){return Date.now()-t0}
function go(dx,dy){if(done)return;
var nx=px+dx,ny=py+dy;
if(nx<0||ny<0||nx>=N||ny>=N||g[ny][nx])return;
px=nx;py=ny;moves++;draw();vibrate(5);
if(px===ex&&py===ey){done=true;var s=Math.round(elapsed()/1000);
say('🎉 وصلت في '+s+' ثانية و '+moves+' حركة')}}
addEventListener('keydown',function(e){
var m={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]}[e.key];
if(m){e.preventDefault();go(m[0],m[1])}});
var tx,ty;
cv.addEventListener('touchstart',function(e){tx=e.touches[0].clientX;ty=e.touches[0].clientY},{passive:true});
cv.addEventListener('touchend',function(e){var dx=e.changedTouches[0].clientX-tx,dy=e.changedTouches[0].clientY-ty;
if(Math.abs(dx)<18&&Math.abs(dy)<18)return;
if(Math.abs(dx)>Math.abs(dy))go(Math.sign(dx),0);else go(0,Math.sign(dy))},{passive:true});
document.getElementById('go').onclick=function(){gen();draw()};
gen();draw();
`,
  })
}

/* ------------------------------------------------------------------ */
/* 13. Racing                                                          */
/* ------------------------------------------------------------------ */
function racing(theme, title) {
  return doc(theme, {
    title: '🏎 ' + title,
    body: `<div class="hud"><span>النقاط: <b id="s">0</b></span><span>السرعة: <b id="v">1</b></span></div>
<canvas id="c" width="300" height="420"></canvas>
<button id="go">▶ ابدأ</button>
<p class="hint">اسحب يميناً/يساراً لتغيير المسار وتجنّب السيارات</p>`,
    script: `
var cv=document.getElementById('c'),x=cv.getContext('2d'),W=300,H=420;
var lane=1,px=0,cars=[],score=0,speed=4,run=false,spawnT=0,road=0;
function draw(){x.fillStyle='#1c2c4d';x.fillRect(0,0,W,H);
x.fillStyle='rgba(255,255,255,.25)';
for(var i=-1;i<7;i++){var y=((i*70+road)%420+420)%420;
x.fillRect(W/3-2,y,4,34);x.fillRect(2*W/3-2,y,4,34)}
px=lane*W/3+W/6;
x.fillStyle='#2fd68a';x.fillRect(px-22,H-90,44,66);
x.fillStyle='#0f1a30';x.fillRect(px-16,H-80,32,20);
x.fillStyle='#ff6b7a';cars.forEach(function(c){x.fillRect(c.x-22,c.y,44,66);x.fillStyle='#0f1a30';x.fillRect(c.x-16,c.y+10,32,20);x.fillStyle='#ff6b7a'});
document.getElementById('s').textContent=Math.floor(score);document.getElementById('v').textContent=speed.toFixed(1)}
function loop(){
if(run){
score+=0.5;speed=4+score/200;road+=speed;
spawnT--;
if(spawnT<=0){spawnT=Math.max(22,60-speed*4);var l=Math.floor(Math.random()*3);
cars.push({x:l*W/3+W/6,y:-70})}
cars.forEach(function(c){c.y+=speed*1.6});
cars=cars.filter(function(c){return c.y<H+80});
var cx=lane*W/3+W/6;
cars.forEach(function(c){if(Math.abs(c.x-cx)<40&&c.y+66>H-90&&c.y<H-24){run=false;
say('اصطدمت! النقاط: '+Math.floor(score));}});
}
draw();requestAnimationFrame(loop)}
function move(d){lane=Math.max(0,Math.min(2,lane+d));vibrate(6)}
document.getElementById('go').onclick=function(){if(run)return;cars=[];score=0;spawnT=0;run=true};
cv.addEventListener('touchstart',function(e){e.preventDefault();var r=cv.getBoundingClientRect();var rel=(e.touches[0].clientX-r.left)/r.width;
move(rel<0.33?-1:rel>0.66?1:0)},{passive:false});
addEventListener('keydown',function(e){if(e.key==='ArrowLeft')move(-1);if(e.key==='ArrowRight')move(1)});
draw();loop();
`,
  })
}

/* ------------------------------------------------------------------ */
/* Registry + prompt matching                                          */
/* ------------------------------------------------------------------ */
export const ENGINES = [
  { id: 'snake', label: 'ثعبان', keys: ['ثعبان', 'دودة', 'snake', 'serpent'], make: snake },
  { id: '2048', label: '2048', keys: ['2048', '٢٠٤٨', 'دمج الأرقام', 'numbers'], make: g2048 },
  { id: 'memory', label: 'لعبة ذاكرة', keys: ['ذاكرة', 'أزواج', 'memory', 'match', 'تطابق'], make: memory },
  { id: 'breakout', label: 'بريك أوت', keys: ['بريك', 'طوب', 'كرة ومضرب', 'breakout', 'arkanoid', 'brick', 'paddle'], make: breakout },
  { id: 'platformer', label: 'منصات', keys: ['منصات', 'قفز', 'ماريو', 'platform', 'jump', 'mario'], make: platformer },
  { id: 'shooter', label: 'فضاء', keys: ['فضاء', 'مركبة', 'إطلاق', 'أعداء', 'shooter', 'space', 'invader', 'shoot'], make: shooter },
  { id: 'runner', label: 'جري لا نهائي', keys: ['جري', 'عداء', 'runner', 'run', 'endless', 'سباق جري'], make: runner },
  { id: 'flappy', label: 'طائر', keys: ['طائر', 'طيران', 'flappy', 'bird', 'أنابيب'], make: flappy },
  { id: 'pong', label: 'تنس', keys: ['تنس', 'بونج', 'مضرب', 'pong', 'tennis'], make: pong },
  { id: 'quiz', label: 'كويز', keys: ['كويز', 'أسئلة', 'اختبار', 'معلومات', 'quiz', 'trivia', 'question'], make: quiz },
  { id: 'tetris', label: 'مكعبات', keys: ['تتريس', 'مكعب', 'قطع', 'tetris', 'block', 'puzzle block'], make: tetris },
  { id: 'maze', label: 'متاهة', keys: ['متاهة', ' labyrinth', 'maze', 'ألغاز المتاهة'], make: maze },
  { id: 'racing', label: 'سباق سيارات', keys: ['سيارة', 'سيارات', 'سباق', 'car', 'race', 'racing', 'driving'], make: racing },
]

export const ENGINE_IDS = ENGINES.map((e) => e.id)

/** Longest keyword wins, so "لعبة سباق سيارات" beats a generic "لعبة". */
export function matchEngine(prompt) {
  const p = String(prompt || '').toLowerCase()
  let best = null
  let bestLen = 0
  for (const e of ENGINES) {
    for (const k of e.keys) {
      if (p.includes(k) && k.length > bestLen) {
        best = e
        bestLen = k.length
      }
    }
  }
  return best
}

export function engineById(id) {
  return ENGINES.find((e) => e.id === id) || null
}

export function buildGameHtml(engine, theme, title) {
  const e = typeof engine === 'string' ? engineById(engine) : engine
  const use = e || ENGINES[0]
  return { id: use.id, label: use.label, html: use.make(theme, title) }
}
