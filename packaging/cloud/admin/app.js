'use strict'
const $=id=>document.getElementById(id)
const names={asv:'无人艇',sail:'帆船',sub:'巡航 AUV',blue:'BlueROV2',work:'机械爪 ROV',drone:'四旋翼 X500',uvdms:'水下双臂'}
const colors={asv:'#0676ed',sail:'#e88619',sub:'#7657d6',blue:'#0478ae',work:'#bc650a',drone:'#5148b3',uvdms:'#049d91'}
const icons={asv:'M2 12H22L18 18H6ZM7 12L9 7H15L17 12M12 7V3M3 21H21',sail:'M3 16H21L17 21H7ZM11 3V13H4ZM14 6V13H20Z',sub:'M6 10H18A4 4 0 0 1 18 18H6A4 4 0 0 1 6 10ZM10 10V6H14V10M12 6V3M5 14H7',uvdms:'M4 5H20V13H4ZM8 5V13M16 5V13M6 13L3 18L7 21M18 13L21 18L17 21M11 9H13'}
icons.blue=icons.work=icons.uvdms
icons.drone='M5 5L19 19M5 19L19 5M2 5a3 3 0 1 0 6 0a3 3 0 1 0 -6 0M16 5a3 3 0 1 0 6 0a3 3 0 1 0 -6 0M2 19a3 3 0 1 0 6 0a3 3 0 1 0 -6 0M16 19a3 3 0 1 0 6 0a3 3 0 1 0 -6 0'
const ids=Object.keys(names),states={},pending={},logs=[],series=[],base='agnsim/v1/lab/'
const url='wss://'+location.host+'/mqtt'
const sources={web:'网页手动',route:'自动航线',external:'外部 MQTT'}
let client,selected='asv',last=0,count=0,timer,feedback,page='home',seq=Date.now()*100,scan
function notify(msg){$('toast').textContent=msg;$('toast').hidden=false;clearTimeout(feedback);feedback=setTimeout(()=>$('toast').hidden=true,2600)}
function log(text){
 logs.unshift('<div class="logline"><time>'+new Date().toTimeString().slice(0,8)+'</time>'+text+'</div>')
 logs.length=Math.min(100,logs.length)
 $('recent').innerHTML=logs.slice(0,4).join('');$('records').innerHTML=logs.join('')
}
const fresh=()=>client?.connected&&Date.now()-last<2500
function send(k,channel,data){
 if(!fresh()||!states[k])return
 const msg={...data,v:1,epoch:states[k].epoch,seq:++seq}
 client.publish(base+k+'/cmd/'+channel,JSON.stringify(msg),{qos:channel==='admin'?1:0,retain:false})
}
function admin(k,op,changes={}){
 if(!fresh())return notify('遥测离线，暂时无法操作')
 const id=crypto.randomUUID()
 const desc=names[k]+' · '+(op==='skin'?'切换外观':op==='reset'?'重置起点':op==='stop'?'停车':changes.enabled?(changes.source===states[k].source?'启用':sources[changes.source]):'停用')
 pending[id]=desc
 send(k,'admin',{op,id,...changes})
 setTimeout(()=>{if(pending[id]){delete pending[id];notify('未收到回执，请检查连接')}},4500)
}
function render(){
 const online=fresh()
 $('status').textContent=online?'MQTT 已连接':'遥测离线'
 $('status').className=online?'good':''
 const list=Object.values(states)
 $('total').innerHTML=online?list.filter(s=>s.enabled).length+' <span>/ '+ids.length+'</span>':'—'
 $('moving').textContent=online?list.filter(s=>s.speed>.01).length:'—'
 $('modes').textContent=online?list.filter(s=>s.source==='route').length+' 艘使用自动航线':'等待连接'
 for(const k of ids){
  const s=states[k],r=$(k)
  if(!s)continue
  const tag=r.querySelector('.tag')
  tag.textContent=!online?'离线':!s.enabled?'已停用':s.speed>.01?'航行中':s.reason==='timeout'?'超时停车':'待机'
  tag.className='tag'+(online&&s.enabled&&s.speed>.01?' run':'')
  r.querySelector('.speed').textContent=online?s.speed.toFixed(2)+' m/s':'—'
  const sel=r.querySelector('select')
  if(document.activeElement!==sel)sel.value=s.source
  sel.disabled=!online
  r.querySelector('.toggle').setAttribute('aria-checked',s.enabled)
  r.querySelector('.toggle').disabled=!online
 }
 const s=states[selected]
 $('skinRow').hidden=selected!=='sub'
 if(s&&selected==='sub'&&document.activeElement!==$('skin'))$('skin').value=s.skin
 if(s&&$('detail').open)$('metrics').innerHTML='东 / 北　'+s.east.toFixed(2)+' / '+s.north.toFixed(2)+' m<br>航向　'+s.heading.toFixed(1)+'°<br>'+(selected==='drone'?'高度':'深度')+'　'+(s.altitude??s.depth).toFixed(2)+' m<br>控制源　'+sources[s.source]+'<br>动力学　基础运动学'
 if(page==='mqtt'&&states.asv){
  $('live').textContent=JSON.stringify(states.asv,null,2)
  $('sample').textContent=JSON.stringify({v:1,op:'manual',epoch:states.asv.epoch,seq:Math.max(1,states.asv.seq+1),throttle:0,rudder:0},null,2)
 }
}
$('endpoint').textContent=url+'\n\n订阅  '+base+'+/state\n订阅  '+base+'asv/sensor/lidar\n发布  '+base+'asv/cmd/external\n艇号  '+ids.join(' · ')
for(const k of ids){
 $('rows').insertAdjacentHTML('beforeend','<div class="row" id="'+k+'"><div class="identity"><i class="icon" style="color:'+colors[k]+';background:'+colors[k]+'12"><svg viewBox="0 0 24 24"><path d="'+icons[k]+'"/></svg></i><div>'+names[k]+'<small>'+k.toUpperCase()+'</small></div></div><span class="tag">连接中</span><span class="speed">—</span><select aria-label="'+names[k]+'控制源">'+Object.entries(sources).map(([id,n])=>'<option value="'+id+'">'+n+'</option>').join('')+'</select><button role="switch" aria-label="启用'+names[k]+'" class="toggle"></button><button class="details">详情 ›</button></div>')
 const r=$(k)
 r.querySelector('select').onchange=e=>{admin(k,'configure',{source:e.target.value,enabled:states[k].enabled});e.target.blur()}
 r.querySelector('.toggle').onclick=()=>admin(k,'configure',{enabled:!states[k].enabled,source:states[k].source})
 r.querySelector('.details').onclick=()=>{selected=k;$('title').textContent=names[k]+' · '+k.toUpperCase();$('detail').showModal();render()}
 $('legend').insertAdjacentHTML('beforeend','<span style="color:'+colors[k]+'">● '+names[k]+'</span>')
}
function show(p){
 page=p
 for(const b of document.querySelectorAll('nav button')){
  const chosen=b.dataset.page===p
  b.classList.toggle('active',chosen)
  if(chosen)$('crumb').textContent=$('heading').textContent=b.textContent
 }
 for(const name of ['home','mqtt','log','sim'])$(name).hidden=name!==p&&!(p==='fleet'&&name==='home')
 for(const name of ['summary','lower'])$(name).hidden=p==='fleet'
 if(p==='sim'){
  if(!$('sim').src)$('sim').src='/?lab=1#'+selected
  else $('sim').contentWindow.location.hash=selected
 }
 render()
}
document.querySelectorAll('nav button').forEach(b=>b.onclick=()=>show(b.dataset.page))
$('halt').onclick=()=>ids.forEach(k=>admin(k,'stop'))
$('close').onclick=()=>$('detail').close()
$('drive').onclick=()=>{$('detail').close();show('sim')}
$('skin').onchange=e=>{admin('sub','skin',{skin:e.target.value});e.target.blur()}
$('reset').onclick=()=>admin(selected,'reset')
$('more').onclick=()=>show('log')
$('logout').onclick=()=>{client.end(true);location.reload()}
function chart(){
 const g=$('graph').getContext('2d')
 g.clearRect(0,0,1000,280);g.font='21px sans-serif';g.fillStyle='#8291a7'
 for(let i=0;i<=5;i++){const y=16+i*46;g.fillText(5-i,32,y+8);g.fillStyle='#e9edf3';g.fillRect(70,y,900,1);g.fillStyle='#8291a7'}
 for(const k of ids){
  g.beginPath();g.strokeStyle=colors[k];g.lineWidth=4
  series.forEach((s,i)=>g.lineTo(970-(series.length-1-i)*15,246-s[k]*46-ids.indexOf(k)*2))
  g.stroke()
 }
}
const w=$('water').getContext('2d')
for(let j=0;j<26;j++){w.strokeStyle='rgba(197,242,255,.33)';w.lineWidth=1.5;w.beginPath();for(let x=0;x<660;x+=3)w.lineTo(x,215-x*.17+j*4+22*Math.sin(x/78+j*.09));w.stroke()}
setInterval(()=>{
 if($('app').hidden)return
 $('rate').innerHTML=count+' <span>条/s</span>';count=0
 if(fresh()){
  series.push(Object.fromEntries(ids.map(k=>[k,states[k]?.speed||0])))
  if(series.length>61)series.shift()
  chart()
 }
 if(!fresh()||!states.asv?.enabled)$('echo').textContent='—'
 render()
},1000)
$('signin').onsubmit=e=>{
 e.preventDefault()
 $('error').textContent='';$('submit').disabled=true;$('submit').textContent='正在连接…'
 const c=client=mqtt.connect(url,{username:'admin',password:$('secret').value,clientId:'console-'+crypto.randomUUID(),connectTimeout:8000,reconnectPeriod:0,queueQoSZero:false})
 $('secret').value=''
 function fail(){
  if(c!==client)return
  clearTimeout(timer)
  if(!$('app').hidden){log('连接断开，正在重连');render();return}
  client=null;c.end(true);$('error').textContent='无法登录，请检查密码与服务连接';$('submit').disabled=false;$('submit').textContent='登录'
 }
 timer=setTimeout(fail,13000)
 c.on('error',()=>{if($('app').hidden)fail()})
 c.on('close',fail)
 c.on('connect',()=>{c.subscribe([base+'+/state',base+'+/ack',base+'asv/sensor/lidar']);log('已连接 · 近海试验区')})
 c.on('message',(topic,raw)=>{
  const d=JSON.parse(raw.toString()),k=topic.split('/')[3]
  if(topic.endsWith('/ack')){
   if(pending[d.id]){const msg=pending[d.id]+(d.result==='ok'?' · 已确认':' · 未执行');log(msg);notify(msg);delete pending[d.id]}
   return
  }
  if(topic.endsWith('/lidar')){scan=d;$('echo').innerHTML=d.count+' <span>点</span>';return}
  states[k]=d;last=Date.now();count++
  if(ids.every(id=>states[id])&&$('app').hidden){
   clearTimeout(timer);c.options.reconnectPeriod=2500;$('login').hidden=true;$('app').hidden=false;render()
  }
  if(k==='asv')render()
 })
}
window.labBridge={states,send,fresh,get scan(){return scan},notify}

