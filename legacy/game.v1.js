const canvas=document.querySelector('#game'),ctx=canvas.getContext('2d'),$=s=>document.querySelector(s);
const W=1100,H=720,path=[[-40,300],[135,300],[214,353],[221,474],[318,509],[428,479],[473,379],[462,253],[540,207],[649,230],[700,328],[712,446],[799,488],[910,456],[947,357],[1140,357]];
const sites=[[143,402],[298,285],[329,413],[426,575],[382,239],[558,320],[580,132],[651,524],[798,359],[860,574],[987,480],[972,254]];
const types=[{name:'Archer Tower',sub:'Fast & precise',icon:'♜',cost:70,range:150,damage:15,rate:.62,color:'#ccdf87'},{name:'Arcane Spire',sub:'Armor-piercing magic',icon:'✦',cost:100,range:143,damage:36,rate:1.15,color:'#bd9ee7'},{name:'Bombard Tower',sub:'Explosive area damage',icon:'◉',cost:125,range:155,damage:30,rate:1.7,color:'#e8ae6e'},{name:'Frost Obelisk',sub:'Slows enemy advances',icon:'❄',cost:90,range:130,damage:8,rate:.85,color:'#9adbe6'}];
const waveNames=['The scouting party','Into the undergrowth','A gathering storm','Iron and fury','The long march','An unquiet forest','The brute force','No way back','The final warning','The siege of Greenwood'];
let towers=[],enemies=[],shots=[],particles=[],gold=240,lives=20,wave=0,active=false,paused=false,speed=1,choice=0,selected=null,spawnLeft=0,spawnTimer=0,spawnIndex=0,ended=false,hover=null,time=0,sound=false,audioCtx;
let menuSite=null,upgradePreview=false,kills=0,waveTotal=0,autoWave=false,intermission=0,toastTime=0;
const MAX_PARTICLES=850;
const segments=path.slice(1).map((p,i)=>Math.hypot(p[0]-path[i][0],p[1]-path[i][1])),total=segments.reduce((a,b)=>a+b,0);
function pointAt(d){for(let i=0;i<segments.length;i++){if(d<=segments[i]){const t=d/segments[i];return {x:path[i][0]+(path[i+1][0]-path[i][0])*t,y:path[i][1]+(path[i+1][1]-path[i][1])*t};}d-=segments[i];}return {x:1140,y:357};}
function tone(freq,duration=.08){if(!sound)return;try{audioCtx??=new (window.AudioContext||window.webkitAudioContext)();const o=audioCtx.createOscillator(),g=audioCtx.createGain();o.type='triangle';o.frequency.value=freq;g.gain.setValueAtTime(.025,audioCtx.currentTime);g.gain.exponentialRampToValueAtTime(.001,audioCtx.currentTime+duration);o.connect(g);g.connect(audioCtx.destination);o.start();o.stop(audioCtx.currentTime+duration);}catch{}}
function message(title,body,small=''){ $('#banner').innerHTML=`<span>${title}</span><strong>${body}</strong><small>${small}</small>`;$('#banner').style.display='block';}
function refresh(){ $('#gold').textContent=gold;$('#lives').textContent=lives;$('#wave').innerHTML=`${wave}<span>/10</span>`;$('#nextTitle').textContent=wave<10?`${String(wave+1).padStart(2,'0')} · ${waveNames[wave]}`:'The last stand';$('#start').disabled=active||ended;$('#start').innerHTML=ended?'Campaign complete':active?'Wave in progress…':`${wave?'Send next wave':'Send the first wave'} <span>→</span>`;$('#status').textContent=ended?(lives?'PASS SECURED':'KINGDOM FALLEN'):paused?'BATTLE PAUSED':active?'DEFENDING THE PASS':'PREPARING DEFENSES';document.querySelectorAll('.tower-card').forEach((el,i)=>{el.classList.toggle('active',choice===i&&selected===null);el.querySelector('.price').style.opacity=gold<types[i].cost?'.4':'1';});renderSelection(); refreshMenu(); refreshBattle();}
$('#towerList').innerHTML=types.map((t,i)=>`<button class="tower-card ${i===0?'active':''}" data-type="${i}" title="${t.name} (${i+1})"><span class="tower-art">${t.icon}</span><span class="tower-name"><strong>${t.name}</strong><small>${t.sub}</small></span><span class="price"><small>◆</small> ${t.cost}</span></button>`).join('');
document.querySelectorAll('.tower-card').forEach((b,i)=>b.onclick=()=>{choice=i;selected=null;closeMenu();refresh();});
function towerRange(t){return types[t.type].range+(t.level-1)*18;}
function upgradeCost(t){return Math.round(types[t.type].cost*.75*t.level);}
function targetLabel(t){return {first:'First enemy',strong:'Strongest enemy',last:'Last enemy',close:'Nearest enemy'}[t.target];}
function upgradeTower(t){
  if(!t||!towers.includes(t)||ended||t.level>=3||gold<upgradeCost(t))return;
  const cost=upgradeCost(t);gold-=cost;t.spent+=cost;t.level++;upgradePreview=false;
  burst(...sites[t.site],types[t.type].color,24);ring(...sites[t.site],types[t.type].color,48);
  notifyBattle(types[t.type].name+' upgraded to level '+t.level);tone(700);refresh();
}
function sellTower(t){
  if(!t||!towers.includes(t)||ended)return;
  const refund=Math.floor(t.spent*.65);gold+=refund;burst(...sites[t.site],'#d5c596',18);
  towers=towers.filter(x=>x!==t);selected=null;closeMenu();notifyBattle('Tower dismantled · +'+refund+' gold');refresh();
}
function cycleTarget(t){
  if(!t||ended)return;const modes=['first','strong','last','close'];t.target=modes[(modes.indexOf(t.target)+1)%modes.length];refresh();
}
function renderSelection(){
  const box=$('#selected');
  if(selected===null){box.innerHTML='<div class="selection-icon">⌖</div><strong>'+types[choice].name+' · '+types[choice].cost+' gold</strong><p>'+(gold<types[choice].cost?'Earn more gold by defeating enemies.':'Hover a plot to preview its attack radius.')+'<br>Range '+types[choice].range+' · Damage '+types[choice].damage+'</p>';return;}
  const t=towers.find(t=>t.site===selected);if(!t){selected=null;return renderSelection();}
  const cost=upgradeCost(t),damage=Math.round(types[t.type].damage*(1+(t.level-1)*.65));
  box.innerHTML='<div class="tower-detail-heading"><strong>'+types[t.type].name+'</strong><span class="level-badge">LV '+t.level+'</span></div><div class="tower-stats"><span><b>'+damage+'</b> DAMAGE</span><span><b>'+towerRange(t)+'</b> RANGE</span><span><b>'+(types[t.type].rate/(1+(t.level-1)*.12)).toFixed(2)+'s</b> ATTACK</span></div><div class="actions"><button id="upgrade" '+(t.level===3||gold<cost||ended?'disabled':'')+'>'+(t.level===3?'Max level':'↑ Upgrade ◆ '+cost)+'</button><button id="sell" '+(ended?'disabled':'')+'>Dismantle ◆ '+Math.floor(t.spent*.65)+'</button></div><button class="target" id="target" '+(ended?'disabled':'')+'>⌖ '+targetLabel(t)+' ⇄</button><p class="shortcut-hint">U upgrade · X dismantle · T targeting · Right-click for actions</p>';
  $('#upgrade').onclick=()=>upgradeTower(t);$('#sell').onclick=()=>sellTower(t);$('#target').onclick=()=>cycleTarget(t);
  $('#upgrade').onpointerenter=()=>upgradePreview=t.level<3;$('#upgrade').onpointerleave=()=>upgradePreview=false;
  $('#upgrade').onfocus=()=>upgradePreview=t.level<3;$('#upgrade').onblur=()=>upgradePreview=false;
}
function siteAt(p){
  // Include the illustrated tower above its footprint in the clickable area.
  const hit=towers.slice().reverse().find(t=>{const [x,y]=sites[t.site];return Math.abs(p.x-x)<28&&p.y>y-82&&p.y<y+22;});
  return hit?hit.site:sites.findIndex(s=>Math.hypot(s[0]-p.x,s[1]-p.y)<34);
}
function notifyBattle(text){$('#toast').textContent=text;$('#toast').hidden=false;toastTime=3;}
function closeMenu(){menuSite=null;upgradePreview=false;$('#towerMenu').hidden=true;}
function refreshMenu(){
  if(menuSite===null)return;
  const t=towers.find(t=>t.site===menuSite);if(!t||ended){closeMenu();return;}
  $('#menuName').textContent=types[t.type].name;$('#menuLevel').textContent='LEVEL '+t.level;
  $('#menuUpgrade').disabled=t.level>=3||gold<upgradeCost(t);
  $('#menuUpgrade').textContent=t.level>=3?'★ Fully upgraded':'↑ Upgrade · ◆ '+upgradeCost(t);
  $('#menuUpgrade').title=t.level>=3?'Maximum level':gold<upgradeCost(t)?'Not enough gold':'Increase damage and attack radius by 18';
  $('#menuTarget').textContent='⌖ '+targetLabel(t)+' ⇄';
  $('#menuSell').textContent='× Dismantle · refund ◆ '+Math.floor(t.spent*.65);
}
function openMenu(i,e){
  selected=i;menuSite=i;refresh();const menu=$('#towerMenu');menu.hidden=false;
  const rect=$('.battlefield').getBoundingClientRect();
  menu.style.left=Math.max(8,Math.min(e.clientX-rect.left+12,rect.width-menu.offsetWidth-8))+'px';
  menu.style.top=Math.max(8,Math.min(e.clientY-rect.top-20,rect.height-menu.offsetHeight-8))+'px';
  $('#menuClose').focus({preventScroll:true});
}
function setText(selector,value){const el=$(selector),text=String(value);if(el.textContent!==text)el.textContent=text;}
function refreshBattle(){
  const left=spawnLeft+enemies.filter(e=>e.hp>0&&!e.escaped).length;
  setText('#killCount',kills);setText('#enemyCount',active?left:'—');
  $('#waveProgress').style.width=(waveTotal?Math.min(100,(waveTotal-left)/waveTotal*100):0)+'%';
  setText('#progressLabel',ended?(lives?'PASS SECURED':'CAMPAIGN ENDED'):active?'WAVE '+wave+' · '+left+' REMAINING':autoWave&&intermission>0?'NEXT WAVE IN '+Math.ceil(intermission)+'s':'SCOUT · BUILD · DEFEND');
  setText('#autoWave','Auto waves '+(autoWave?'ON':'OFF'));$('#autoWave').setAttribute('aria-pressed',String(autoWave));
}
$('#menuClose').onclick=()=>{closeMenu();canvas.focus({preventScroll:true});};
$('#menuUpgrade').onclick=()=>upgradeTower(towers.find(t=>t.site===menuSite));
$('#menuSell').onclick=()=>sellTower(towers.find(t=>t.site===menuSite));
$('#menuTarget').onclick=()=>cycleTarget(towers.find(t=>t.site===menuSite));
$('#menuUpgrade').onpointerenter=()=>{const t=towers.find(t=>t.site===menuSite);upgradePreview=!!t&&t.level<3;};
$('#menuUpgrade').onpointerleave=()=>upgradePreview=false;
$('#menuUpgrade').onfocus=$('#menuUpgrade').onpointerenter;$('#menuUpgrade').onblur=()=>upgradePreview=false;
$('#autoWave').onclick=()=>{autoWave=!autoWave;if(autoWave&&!active&&wave>0&&!ended)intermission=8;refreshBattle();};
document.addEventListener('pointerdown',e=>{if(menuSite!==null&&!e.target.closest('#towerMenu')&&e.target!==canvas)closeMenu();});
window.addEventListener('resize',closeMenu);
function startWave(){if(active||ended)return;closeMenu();intermission=0;wave++;active=true;spawnLeft=7+wave*3;waveTotal=spawnLeft;spawnTimer=.5;spawnIndex=0;$('#banner').style.display='none';tone(350,.2);refresh();}
$('#start').onclick=startWave;$('#pause').onclick=()=>{if(ended)return;paused=!paused;$('#pause').textContent=paused?'▶':'Ⅱ';$('#pause').setAttribute('aria-label',paused?'Resume game':'Pause game');refresh();};$('#speed').onclick=()=>{speed=speed===1?2:1;$('#speed').textContent=`${speed}×`;};$('#sound').onclick=()=>{sound=!sound;$('#sound').textContent=sound?'♪ ON':'♪ OFF';tone(550);};$('#guideBtn').onclick=()=>$('#guide').showModal();$('#closeGuide').onclick=$('#gotIt').onclick=()=>$('#guide').close();
$('#restart').onclick=()=>{closeMenu();kills=0;waveTotal=0;intermission=0;autoWave=false;toastTime=0;$('#toast').hidden=true;towers=[];enemies=[];shots=[];particles=[];gold=240;lives=20;wave=0;active=false;paused=false;ended=false;selected=null;choice=0;spawnLeft=0;speed=1;$('#speed').textContent='1×';$('#pause').textContent='Ⅱ';$('#pause').setAttribute('aria-label','Pause game');message('THE CALM BEFORE THE STORM','Your kingdom is counting on you.','Choose a tower, then click an empty building site.');refresh();};
function canvasPoint(e){const r=canvas.getBoundingClientRect();const scale=Math.min(r.width/W,r.height/H);return {x:(e.clientX-r.left-(r.width-W*scale)/2)/scale,y:(e.clientY-r.top-(r.height-H*scale)/2)/scale};}
canvas.onpointermove=e=>{hover=canvasPoint(e);canvas.style.cursor=siteAt(hover)>=0?'pointer':'crosshair';};
canvas.onpointerleave=()=>hover=null;
canvas.oncontextmenu=e=>{
  e.preventDefault();if(ended)return;const i=siteAt(canvasPoint(e));
  if(i>=0&&towers.some(t=>t.site===i)){openMenu(i,e);return;}
  closeMenu();selected=null;refresh();
};
canvas.onclick=e=>{
  closeMenu();if(ended)return;const p=canvasPoint(e),i=siteAt(p);
  if(i<0){selected=null;refresh();return;}
  const existing=towers.find(t=>t.site===i);if(existing){selected=i;refresh();return;}
  if(gold<types[choice].cost){notifyBattle('Need '+(types[choice].cost-gold)+' more gold to build '+types[choice].name);return;}
  gold-=types[choice].cost;towers.push({site:i,type:choice,level:1,spent:types[choice].cost,cool:.2,target:'first'});
  selected=i;burst(sites[i][0],sites[i][1],types[choice].color,15);ring(...sites[i],types[choice].color,35);
  notifyBattle(types[choice].name+' ready · right-click for actions');tone(620);refresh();
};
document.addEventListener('keydown',e=>{
  if($('#guide').open||e.target.closest('input,textarea,select'))return;
  if(e.key==='Escape'){closeMenu();selected=null;refresh();canvas.focus({preventScroll:true});return;}
  if(e.repeat)return;
  if(e.code==='Space'){if(e.target.closest('button'))return;e.preventDefault();$('#pause').click();}
  if(['1','2','3','4'].includes(e.key)){choice=+e.key-1;selected=null;closeMenu();refresh();}
  const t=towers.find(t=>t.site===selected);
  if(e.key.toLowerCase()==='u')upgradeTower(t);
  if(e.key.toLowerCase()==='x')sellTower(t);
  if(e.key.toLowerCase()==='t')cycleTarget(t);
  if(e.key.toLowerCase()==='n')startWave();
});
function spawn(){const brute=wave>=3&&spawnIndex%5===4,runner=wave>=2&&spawnIndex%4===2,boss=wave===10&&spawnLeft===1;const max=(38+wave*13)*(boss?12:brute?2.7:runner?.7:1);enemies.push({d:0,hp:max,max,speed:boss?24:brute?30:runner?69:43,kind:boss?'boss':brute?'brute':runner?'runner':'goblin',slow:0,phase:spawnIndex});spawnIndex++;spawnLeft--;}
// Shared, bounded particle system: emission is based on time, not frame rate.
function particle(p){if(particles.length>=MAX_PARTICLES)return;particles.push({vx:0,vy:0,gravity:0,size:2,kind:'spark',...p,maxLife:p.life});}
function burst(x,y,color,n){for(let i=0;i<n;i++)particle({x,y,vx:(Math.random()-.5)*110,vy:(Math.random()-.5)*110,life:.3+Math.random()*.35,color});}
function ring(x,y,color,radius){particle({x,y,color,size:radius,life:.45,kind:'ring'});}
function trail(s,dt){
  s.emission=(s.emission||0)+dt;const interval=s.type===2?.018:.025;
  while(s.emission>=interval){
    s.emission-=interval;const jitter=()=> (Math.random()-.5)*12;
    if(s.type===2){
      particle({x:s.x+jitter(),y:s.y+jitter(),vx:jitter(),vy:-15-Math.random()*25,gravity:-12,life:.35+Math.random()*.3,size:2+Math.random()*3,color:Math.random()>.5?'#ffcb70':'#ef8045',kind:'ember'});
      particle({x:s.x,y:s.y,vx:jitter(),vy:-18,life:.55,size:4,color:'#777668',kind:'smoke'});
    }else particle({x:s.x+jitter()*.4,y:s.y+jitter()*.4,vx:jitter(),vy:jitter(),life:s.type===0?.23:.4,size:s.type===0?1.7:2.6,color:s.type===0?'#ffe0a0':types[s.type].color,kind:s.type===3?'frost':'spark'});
  }
}
function impact(s){
  if(s.type===2){ring(s.tx,s.ty,'#ffc27b',58);for(let i=0;i<28;i++)particle({x:s.tx,y:s.ty,vx:(Math.random()-.5)*190,vy:-Math.random()*110,gravity:100,life:.3+Math.random()*.5,size:2+Math.random()*3,color:i%2?'#ffb953':'#ee7445',kind:'ember'});}
  else{burst(s.tx,s.ty,types[s.type].color,7);if(s.type!==0)ring(s.tx,s.ty,types[s.type].color,s.type===3?30:20);}
}
function updateEffects(dt){
  for(const p of particles){p.vy+=p.gravity*dt;p.x+=p.vx*dt;p.y+=p.vy*dt;p.life-=dt;}
  particles=particles.filter(p=>p.life>0);
  if(toastTime>0){toastTime-=dt;if(toastTime<=0)$('#toast').hidden=true;}
}
function update(dt){time+=dt;updateEffects(dt);if(ended)return;if(autoWave&&!active&&wave>0&&intermission>0){intermission-=dt;if(intermission<=0)startWave();}if(active&&spawnLeft){spawnTimer-=dt;if(spawnTimer<=0){spawn();spawnTimer=Math.max(.38,1.03-wave*.045);}}for(const e of enemies){e.slow=Math.max(0,e.slow-dt);e.d+=e.speed*(e.slow? .5:1)*dt;Object.assign(e,pointAt(e.d));if(e.d>=total){e.escaped=true;lives=Math.max(0,lives-(e.kind==='boss'?5:1));refresh();}}
enemies=enemies.filter(e=>!e.escaped&&e.hp>0);if(!lives){ended=true;active=false;message('THE PASS HAS FALLEN','Even legends begin with a defeat.','Start a new campaign and rethink your defenses.');refresh();return;}
for(const t of towers){t.cool-=dt;if(t.cool>0)continue;const s=sites[t.site],spec=types[t.type],range=towerRange(t);const targets=enemies.filter(e=>Math.hypot(e.x-s[0],e.y-s[1])<range);targets.sort((a,b)=>t.target==='strong'?b.hp-a.hp:t.target==='last'?a.d-b.d:t.target==='close'?Math.hypot(a.x-s[0],a.y-s[1])-Math.hypot(b.x-s[0],b.y-s[1]):b.d-a.d);if(!targets.length)continue;const e=targets[0];t.cool=spec.rate/(1+(t.level-1)*.12);t.aim=Math.atan2(e.y-s[1],e.x-s[0]);shots.push({x:s[0],y:s[1]-35,enemy:e,tx:e.x,ty:e.y,type:t.type,damage:spec.damage*(1+(t.level-1)*.65),life:2});tone(t.type===2?95:t.type===1?480:260,.035);}
for(const s of shots){s.life-=dt;trail(s,dt);if(s.enemy.hp>0&&!s.enemy.escaped){s.tx=s.enemy.x;s.ty=s.enemy.y;}const dx=s.tx-s.x,dy=s.ty-s.y,dist=Math.hypot(dx,dy),v=s.type===2?270:430;if(dist<v*dt){s.life=0;impact(s);if(s.type===2){for(const e of enemies)if(Math.hypot(e.x-s.tx,e.y-s.ty)<58)e.hp-=s.damage;}else if(s.enemy.hp>0&&!s.enemy.escaped){s.enemy.hp-=s.damage*(s.enemy.kind==='brute'&&s.type===0?.7:1);if(s.type===3)s.enemy.slow=2.1;burst(s.tx,s.ty,types[s.type].color,4);}}else{s.x+=dx/dist*v*dt;s.y+=dy/dist*v*dt;}}
shots=shots.filter(s=>s.life>0);for(const e of enemies)if(e.hp<=0){kills++;gold+=e.kind==='boss'?100:e.kind==='brute'?18:9;burst(e.x,e.y,'#d3d596',8);refresh();}enemies=enemies.filter(e=>e.hp>0);refreshBattle();
if(active&&!spawnLeft&&!enemies.length){active=false;intermission=8;gold+=30+wave*5;if(wave===10){ended=true;message('VICTORY · THE GREENWOOD ENDURES','You held the line, Commander.',`${lives} lives remain. Your kingdom will remember this day.`);}else message(`WAVE ${wave} COMPLETE · +${30+wave*5} GOLD`,'A moment to catch your breath.','Upgrade your towers, then send the next wave.');refresh();}}
// The landscape is painted once; combat is rendered over it each frame.
const terrain=document.createElement('canvas');terrain.width=W;terrain.height=H;const g=terrain.getContext('2d');let seed=7231;function rand(){seed=(seed*1664525+1013904223)>>>0;return seed/4294967296;}
function ellipse(c,x,y,rx,ry,color){c.fillStyle=color;c.beginPath();c.ellipse(x,y,rx,ry,0,0,Math.PI*2);c.fill();}function poly(c,pts,color){c.fillStyle=color;c.beginPath();pts.forEach((p,i)=>i?c.lineTo(...p):c.moveTo(...p));c.closePath();c.fill();}
function tree(x,y,size){ellipse(g,x+8,y+8,size*.65,size*.25,'#1b342b65');g.fillStyle='#584b33';g.fillRect(x-4,y-size*.7,8,size*.8);for(let i=0;i<3;i++){const top=y-size*1.9+i*size*.43;poly(g,[[x,top],[x-size*(.55+i*.08),top+size*.9],[x+size*(.53+i*.08),top+size*.9]],['#203e32','#284c38','#34573b'][i]);poly(g,[[x,top],[x,top+size*.9],[x-size*(.55+i*.08),top+size*.9]],['#2b4935','#34533b','#426341'][i]);}}
function distancePath(x,y){let result=1e9;for(let i=0;i<path.length-1;i++){const a=path[i],b=path[i+1],dx=b[0]-a[0],dy=b[1]-a[1],t=Math.max(0,Math.min(1,((x-a[0])*dx+(y-a[1])*dy)/(dx*dx+dy*dy)));result=Math.min(result,Math.hypot(x-a[0]-t*dx,y-a[1]-t*dy));}return result;}
function landscape(){g.fillStyle='#4c6540';g.fillRect(0,0,W,H);for(let i=0;i<800;i++){const x=rand()*W,y=rand()*H;ellipse(g,x,y,10+rand()*70,7+rand()*35,['#57704730','#6c80432a','#324f3635'][i%3]);}const water=[[760,-30],[748,72],[788,128],[864,158],[928,177],[997,221],[1110,229]];g.lineCap='round';g.lineJoin='round';for(const [width,color] of [[65,'#324f3f'],[47,'#5b7870'],[36,'#668d86']]){g.strokeStyle=color;g.lineWidth=width;g.beginPath();water.forEach((p,i)=>i?g.lineTo(...p):g.moveTo(...p));g.stroke();}for(let i=0;i<45;i++){const x=780+rand()*300,y=125+(x-780)*.3+rand()*20;g.strokeStyle='#9eb5a05a';g.lineWidth=1;g.beginPath();g.moveTo(x,y);g.lineTo(x+10,y);g.stroke();}
for(const [width,color] of [[70,'#354830'],[62,'#a99869'],[49,'#c3ad7b'],[35,'#c7b384']]){g.strokeStyle=color;g.lineWidth=width;g.beginPath();path.forEach((p,i)=>i?g.lineTo(...p):g.moveTo(...p));g.stroke();}for(let i=0;i<700;i++){const x=rand()*W,y=rand()*H;if(distancePath(x,y)<23)ellipse(g,x,y,1+rand()*2,.7,'#96815650');else if(distancePath(x,y)>42){g.strokeStyle='#83915a60';g.lineWidth=1;g.beginPath();g.moveTo(x,y);g.lineTo(x-2,y-5);g.moveTo(x,y);g.lineTo(x+3,y-4);g.stroke();}}
// Small timber bridge across the brook.
g.save();g.translate(922,176);g.rotate(.38);g.fillStyle='#453f2c';g.fillRect(-35,-27,70,54);for(let i=0;i<8;i++){g.fillStyle=i%2?'#a38b57':'#91794c';g.fillRect(-34+i*9,-25,7,50);}g.fillStyle='#584a31';g.fillRect(-39,-29,78,5);g.fillRect(-39,24,78,5);g.restore();
const forest=[];for(let i=0;i<210;i++){const x=rand()*W,y=rand()*H;if(distancePath(x,y)>85&&sites.every(s=>Math.hypot(s[0]-x,s[1]-y)>66)&&!(x>750&&y<250)&&!(x>990&&y>250&&y<420))forest.push([x,y,18+rand()*17]);}forest.sort((a,b)=>a[1]-b[1]).forEach(t=>tree(...t));
for(let i=0;i<34;i++){const x=rand()*W,y=rand()*H;if(distancePath(x,y)>45&&sites.every(s=>Math.hypot(s[0]-x,s[1]-y)>50)){ellipse(g,x+3,y+5,12,5,'#263e2f66');poly(g,[[x-10,y+3],[x-7,y-7],[x+3,y-11],[x+10,y-2],[x+8,y+5]],'#7a836c');poly(g,[[x-7,y-7],[x+3,y-11],[x+10,y-2],[x,y-1]],'#979e80');}}
// Castle at the end of the trail.
ellipse(g,1052,381,58,17,'#26362f70');g.fillStyle='#a9ac91';g.fillRect(1014,305,76,69);g.fillStyle='#737e70';g.fillRect(1070,305,20,69);for(const x of [1005,1075]){g.fillStyle='#bdbea2';g.fillRect(x,282,25,89);g.fillStyle='#7d8978';g.fillRect(x+18,282,7,89);poly(g,[[x-6,283],[x+12,250],[x+31,283]],'#385850');g.fillStyle='#263f38';g.fillRect(x+8,303,7,15);}g.fillStyle='#263b32';g.beginPath();g.roundRect(1038,338,23,39,[12,12,0,0]);g.fill();g.fillStyle='#d4df9d';g.fillRect(1050,262,2,43);poly(g,[[1052,262],[1076,270],[1052,279]],'#d2df8b');for(let i=0;i<5;i++){g.fillStyle='#c1c0a3';g.fillRect(1018+i*13,297,8,15);}g.fillStyle='#c3b17e';g.fillRect(1033,375,35,5);
// Entry marker and scattered mushrooms.
g.fillStyle='#6d5335';g.fillRect(44,243,5,32);poly(g,[[27,235],[66,235],[73,245],[27,251]],'#ae8d54');g.fillStyle='#503d2a';g.font='bold 12px sans-serif';g.fillText('→',40,247);for(const [x,y] of [[179,549],[609,438],[336,199],[854,277]]){g.fillStyle='#c6b993';g.fillRect(x,y,3,9);ellipse(g,x+1,y,7,4,'#b27454');}const vignette=g.createRadialGradient(550,350,200,550,350,650);vignette.addColorStop(0,'#11291b00');vignette.addColorStop(1,'#102b244f');g.fillStyle=vignette;g.fillRect(0,0,W,H);}
landscape();
function drawTower(t){const [x,y]=sites[t.site],c=types[t.type].color;ellipse(ctx,x+4,y+8,29,12,'#243b2b70');ellipse(ctx,x,y,25,13,'#7a8264');ctx.fillStyle='#b8b498';ctx.fillRect(x-17,y-35,34,35);ctx.fillStyle='#888e77';ctx.fillRect(x+7,y-35,10,35);for(let i=0;i<3;i++){ctx.strokeStyle='#757d6555';ctx.beginPath();ctx.moveTo(x-16,y-8-i*10);ctx.lineTo(x+16,y-8-i*10);ctx.stroke();}if(t.type===0){ctx.fillStyle='#715939';ctx.fillRect(x-21,y-46,42,17);for(let i=0;i<4;i++)ctx.fillRect(x-23+i*13,y-53,7,12);ctx.strokeStyle=c;ctx.lineWidth=3;ctx.beginPath();ctx.arc(x,y-42,13,.2,2.9);ctx.stroke();ctx.beginPath();ctx.moveTo(x,y-55);ctx.lineTo(x,y-28);ctx.stroke();}if(t.type===1){poly(ctx,[[x-23,y-34],[x,y-67],[x+23,y-34]],'#65577c');ellipse(ctx,x,y-58,11,11,'#b99de72a');poly(ctx,[[x,y-78],[x-7,y-64],[x,y-55],[x+7,y-64]],c);}if(t.type===2){ellipse(ctx,x,y-32,22,13,'#886d4b');ctx.save();ctx.translate(x,y-34);ctx.rotate((t.aim??-.8)+Math.PI/2);ctx.fillStyle='#353e36';ctx.fillRect(-9,-27,18,29);ellipse(ctx,0,-27,9,4,'#1e2823');ctx.strokeStyle='#a5a488';ctx.lineWidth=3;ctx.strokeRect(-9,-24,18,17);ctx.restore();}if(t.type===3){poly(ctx,[[x-17,y-30],[x,y-79],[x+15,y-30]],'#76adb8');poly(ctx,[[x,y-79],[x,y-28],[x+15,y-30]],'#aedee1');ellipse(ctx,x,y-45,25,22,'#aadfe313');}ctx.fillStyle='#233526';ctx.beginPath();ctx.roundRect(x-13,y+5,26,13,5);ctx.fill();ctx.fillStyle=c;ctx.font='bold 9px sans-serif';ctx.textAlign='center';ctx.fillText('★'.repeat(t.level),x,y+15);}
function draw(){ctx.clearRect(0,0,W,H);ctx.drawImage(terrain,0,0);const hovered=hover?siteAt(hover):-1;
// Keep the selected tower visible while independently previewing a hovered plot.
const focused=new Set();if(selected!==null)focused.add(selected);if(hovered>=0)focused.add(hovered);
for(const site of focused){
  const t=towers.find(t=>t.site===site),spec=types[t?t.type:choice],r=t?towerRange(t):spec.range,[x,y]=sites[site];
  ctx.save();ctx.fillStyle=spec.color+'1c';ctx.strokeStyle=spec.color+'99';ctx.lineWidth=1.5;
  ctx.beginPath();ctx.arc(x,y,r,0,Math.PI*2);ctx.fill();ctx.stroke();
  ctx.strokeStyle=spec.color+'55';ctx.lineWidth=1;ctx.setLineDash([3,7]);ctx.beginPath();ctx.arc(x,y,r-5,0,Math.PI*2);ctx.stroke();ctx.setLineDash([]);
  if(t&&site===selected&&upgradePreview&&t.level<3){ctx.strokeStyle='#f1e5af';ctx.setLineDash([5,5]);ctx.beginPath();ctx.arc(x,y,r+18,0,Math.PI*2);ctx.stroke();ctx.setLineDash([]);}
  ctx.fillStyle='#17281de8';ctx.beginPath();ctx.roundRect(x-57,y+r-10,114,21,5);ctx.fill();
  ctx.fillStyle=spec.color;ctx.font='bold 9px sans-serif';ctx.textAlign='center';ctx.fillText((t?'RANGE ':'BUILD RANGE ')+r+(t&&site===selected&&upgradePreview&&t.level<3?' → '+(r+18):''),x,y+r+4);ctx.restore();
}
for(let i=0;i<sites.length;i++){if(towers.some(t=>t.site===i))continue;const [x,y]=sites[i];ellipse(ctx,x,y+6,28,14,'#283d2c75');ellipse(ctx,x,y,27,18,i===hovered?'#a8b785':'#92967b');ellipse(ctx,x,y,21,13,'#657551');ctx.strokeStyle=i===hovered?'#e0efaa':'#b5bc93';ctx.lineWidth=1.5;ctx.setLineDash([4,5]);ctx.beginPath();ctx.ellipse(x,y,23,15,0,0,Math.PI*2);ctx.stroke();ctx.setLineDash([]);ctx.fillStyle=i===hovered?'#edf3be':'#c4ce9c';ctx.font='24px sans-serif';ctx.textAlign='center';ctx.fillText('+',x,y+7);}
const objects=[...towers.map(t=>({y:sites[t.site][1],t})),...enemies.map(e=>({y:e.y,e}))].sort((a,b)=>a.y-b.y);for(const o of objects){if(o.t){drawTower(o.t);continue;}const e=o.e,r=e.kind==='boss'?19:e.kind==='brute'?13:9,bob=Math.sin(time*10+e.phase)*2;ellipse(ctx,e.x+2,e.y+6,r,5,'#20302466');ctx.fillStyle=e.kind==='brute'?'#6a7776':e.kind==='boss'?'#56465a':e.kind==='runner'?'#b08254':'#71854c';ctx.beginPath();ctx.roundRect(e.x-r*.75,e.y-r+bob,r*1.5,r*1.4,4);ctx.fill();ellipse(ctx,e.x,e.y-r+bob,r*.65,r*.63,e.kind==='boss'?'#bc8c73':'#a3b279');poly(ctx,[[e.x-r,e.y-r-4+bob],[e.x-r*.5,e.y-r-5+bob],[e.x-r*.6,e.y-r+2+bob]],'#a4b376');ctx.fillStyle='#233123';ctx.fillRect(e.x-4,e.y-r-1+bob,2,2);ctx.fillRect(e.x+3,e.y-r-1+bob,2,2);ctx.strokeStyle='#473e30';ctx.lineWidth=3;ctx.beginPath();ctx.moveTo(e.x-4,e.y+3);ctx.lineTo(e.x-5+Math.sin(time*12+e.phase)*3,e.y+9);ctx.moveTo(e.x+4,e.y+3);ctx.lineTo(e.x+5-Math.sin(time*12+e.phase)*3,e.y+9);ctx.stroke();if(e.kind==='brute'||e.kind==='boss'){ctx.fillStyle='#566466';ctx.fillRect(e.x-r-2,e.y-r,r*.7,r+4);}if(e.slow){ctx.strokeStyle='#a6e2ed';ctx.lineWidth=2;ctx.beginPath();ctx.ellipse(e.x,e.y+5,r+4,6,0,0,Math.PI*2);ctx.stroke();}ctx.fillStyle='#26362b';ctx.fillRect(e.x-r,e.y-r*2-8,r*2,4);ctx.fillStyle=e.hp/e.max>.4?'#c2db7d':'#df9277';ctx.fillRect(e.x-r,e.y-r*2-8,r*2*Math.max(0,e.hp/e.max),4);}
for(const s of shots){ctx.strokeStyle=types[s.type].color;ctx.lineWidth=s.type===0?2:3;ctx.beginPath();ctx.moveTo(s.x,s.y);const a=Math.atan2(s.ty-s.y,s.tx-s.x);ctx.lineTo(s.x-Math.cos(a)*10,s.y-Math.sin(a)*10);ctx.stroke();ellipse(ctx,s.x,s.y,s.type===2?5:3,s.type===2?5:3,s.type===2?'#3b4033':types[s.type].color);}for(const p of particles){
  const fade=Math.max(0,p.life/p.maxLife);ctx.save();ctx.globalAlpha=fade*(p.kind==='smoke'?.22:1);
  if(p.kind==='ring'){ctx.strokeStyle=p.color;ctx.lineWidth=2*fade;ctx.beginPath();ctx.arc(p.x,p.y,p.size*(1-fade),0,Math.PI*2);ctx.stroke();}
  else if(p.kind==='smoke')ellipse(ctx,p.x,p.y,p.size*(2-fade),p.size*(2-fade),p.color);
  else{ctx.globalCompositeOperation='lighter';const size=p.size*(.4+fade*.6);ellipse(ctx,p.x,p.y,size,size,p.color);if(p.kind==='ember')ellipse(ctx,p.x,p.y,size*2.1,size*2.1,p.color+'24');if(p.kind==='frost'){ctx.strokeStyle=p.color;ctx.lineWidth=1;ctx.beginPath();ctx.moveTo(p.x-4,p.y);ctx.lineTo(p.x+4,p.y);ctx.moveTo(p.x,p.y-4);ctx.lineTo(p.x,p.y+4);ctx.stroke();}}ctx.restore();
}ctx.globalAlpha=1;if(paused&&!ended){ctx.fillStyle='#14251b88';ctx.fillRect(0,0,W,H);ctx.fillStyle='#eff1d6';ctx.font='600 38px Georgia';ctx.textAlign='center';ctx.fillText('Battle paused',W/2,H/2);ctx.font='14px sans-serif';ctx.fillText('Take a breath. Plan your next move.',W/2,H/2+30);}}
let last=performance.now();function frame(now){const dt=Math.min((now-last)/1000,.05);last=now;if(!paused&&!$('#guide').open)update(dt*speed);draw();requestAnimationFrame(frame);}refresh();requestAnimationFrame(frame);
