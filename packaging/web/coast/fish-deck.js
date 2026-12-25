// Shared collection and short, turn-based encounters on the turbine platform.
(function(global){
  'use strict';
  const {collection,battle}=global.seaCards;
  global.createFishDeck=function(ctx){
    let storage;try{storage=global.localStorage;}catch{}
    const book=collection(storage),body=document.body;
    const journal=global.createVoyageLog(ctx,book,storage);
    const button=document.createElement('button'),toast=document.createElement('div'),panel=document.createElement('dialog');
    button.id='fishBag';button.title='海洋卡册 · B';button.hidden=true;
    button.innerHTML='<svg viewBox="0 0 24 24"><path d="M9 6V4q0-2 3-2t3 2v2M4 11q0-5 5-5h6q5 0 5 5v9q0 2-2 2H6q-2 0-2-2zm4 9v-6h8v6M9 10h6"/></svg><span>背包</span>';
    ctx.el('toolsBar').prepend(button);
    toast.id='catchNotice';toast.setAttribute('role','status');toast.hidden=true;
    panel.id='cardCabinet';panel.setAttribute('aria-label','海洋卡册');body.append(toast,panel);
    let match,timer,awarded=false;
    function notify(c){
      if(!c)return;
      toast.textContent=c.name+'  ·  '+c.rarity+'卡已收入背包'+(c.saved?'':'（仅本次）');
      toast.hidden=false;clearTimeout(timer);timer=setTimeout(()=>toast.hidden=true,3200);
    }
    function piece(c,action='',i=0,selected=false){
      const tag=action?'button':'div',act=action?' data-action="'+action+'" data-i="'+i+'"':'';
      const status=(selected?' marked':c.ready===false&&action==='pick'?' spent':'')+(c.gold?' gilded':'');
      const short=c.stunned?'冰封':c.rushOnly?'突袭':c.taunt?'嘲讽':c.spell?(c.id===4?'恢复 3':'抽 2 张'):c.id===3?'结群 +1/+1':c.id===7?'巨浪 2':c.rush?'突袭':'';
      const effect=action&&c.ready===false&&action==='pick'&&!c.stunned?'休息中':short;
      const title=c.name+' · '+c.rarity+' · 潮能 '+c.cost+(!c.spell?' · 攻击 '+c.attack+' · 生命 '+c.health:' · 法术')+' · '+(c.effect||'');
      return '<'+tag+act+' title="'+title+'" aria-label="'+title+'" class="specimen tier'+c.grade+status+'">'+
        '<div class="cardImage">'+global.seaCardArt(c.id)+'</div><b class="price">'+c.cost+'</b>'+
        '<div class="facts"><strong>'+(c.spell?'':c.attack)+'</strong><b>'+c.name+'</b><em>'+(c.spell?'':c.health)+'</em></div>'+
        (effect?'<i class="ability">'+effect+'</i>':'')+
        (c.effect&&(!action||action==='play')?'<p class="skillDesc">'+c.effect+'</p>':'')+
        (!action?'<small>'+c.rarity+(c.cm?' · '+c.cm+' cm':'')+'　×'+c.copies+'</small>':'')+'</'+tag+'>';
    }
    const onDeck=()=>ctx.trips?.onDeck;
    function open(fight=false){
      if(!ctx.env.harborMode||body.classList.contains('chart-open'))return;
      if(!panel.open){
        window.dispatchEvent(new Event('blur'));
        ctx.trips?.stop();panel.showModal();
      }
      if(fight&&onDeck()){
        match=battle(book.list());awarded=false;render();return;
      }
      match=null;
      const items=book.list(),n=book.total();
      const badge=journal.awarded?'<div class="seaMedal"><svg viewBox="0 0 60 60"><circle cx="30" cy="30" r="26"/><circle cx="30" cy="30" r="20"/><path d="M30 5l5 20 20 5-20 5-5 20-5-20-20-5 20-5z"/><circle cx="30" cy="30" r="4"/></svg><div><b>近海领航员</b><span>守塔人签发　·　四幕航海日志已完成</span></div></div>':'';
      panel.className='catalog';
      panel.innerHTML='<div class="cardHead"><h2>海洋卡册</h2><span>'+n+' 张收藏　·　'+book.wins+' 胜</span><button data-action="close" aria-label="关闭">×</button></div>'+
        badge+'<div class="shelf">'+(items.length?items.map(c=>piece(c)).join(''):'<div class="noCatch"><div>'+global.seaCardArt(2)+'</div><b>从第一条鱼开始</b>在码头绿灯旁海钓，或沿藏宝图寻找金色闪光。<br>风机平台提供基础牌，空背包也能开局。</div>')+'</div>'+
        '<div class="cardFoot"><span>蓝色为潮能消耗，左下为攻击，右下为生命。<br>同类卡保留最大尺寸，出战不消耗收藏。</span>'+
        '<button class="cardMain" data-action="'+(onDeck()?'battle':'go')+'">'+(onDeck()?'开始对战':'前往风机')+'</button></div>';
    }
    function render(){
      const {me,bot,selected,note,turn,over,healing,healIndex}=match.game;
      if(over==='胜利'&&!awarded){awarded=true;book.win();}
      const row=(list,act)=>list.map((c,i)=>piece(c,act,i,act==='pick'?selected===i:act==='play'&&healing&&healIndex===i)).join('');
      panel.className='arena';
      panel.innerHTML='<div class="cardHead"><h2>风机对战</h2><span>第 '+turn+' 回合　·　先将对方生命降至 0</span><button data-action="rules">规则</button><button data-action="close" aria-label="退出对战">×</button></div>'+
        '<div class="cardField"><div class="enemyLine"><button class="opponent '+(selected>=0?'target':'')+'" data-action="strike" data-i="-1">守塔员　♥ '+bot.hp+'</button><div class="cardRow">'+(row(bot.field,'strike')||'<span>对方场地为空，可直接攻击守塔员</span>')+'</div></div>'+
        '<div class="playerLine"><button data-action="pick" data-i="-1" class="playerHp '+(healing?'target':'')+'"><b>G1　♥ '+me.hp+'</b><small>潮能 '+me.energy+' / '+Math.min(8,turn)+'</small></button><div class="cardRow">'+(row(me.field,'pick')||'<span>从下方手牌中选一张出场</span>')+'</div></div></div>'+
        '<div class="cardFoot"><span role="status">'+note+'</span><button data-action="end" class="cardMain">结束回合</button></div>'+
        '<div class="cardRow hand">'+(row(me.hand,'play')||'本回合手牌已用完')+'</div>'+
        (over?'<div class="verdict"><b>'+over+'</b><span>'+turn+' 回合　·　累计 '+book.wins+' 胜</span>'+(over==='胜利'&&!book.found&&journal.qualified?'<span>灯塔西侧的深海传来了鲸鸣。</span>':'')+'<div><button data-action="book">查看背包</button><button data-action="battle" class="cardMain">再来一局</button></div></div>':'');
    }
    button.onclick=()=>open();
    panel.onclick=e=>{
      const btn=e.target.closest('button');if(!btn)return;
      const a=btn.dataset.action;
      if(a==='close'){panel.close();return;}
      if(a==='rules'){
        panel.insertAdjacentHTML('beforeend','<div class="verdict guide"><b>潮汐牌局</b><p>双方各 20 生命。蓝色为费用，左下是攻击，右下是生命。每回合抽 1 张，潮能从 1 增至 8。场上最多 3 个随从，手牌上限 6 张。牌库耗尽后，每次抽牌会受到递增的疲劳伤害。</p><p>点手牌出场。随从下回合才能攻击，突袭可立即打随从。先选己方随从，再选敌方随从或守塔员。随从交锋会互相造成伤害，有嘲讽时必须先击败它。</p><p>海星可治疗 G1 或己方随从，海马抽两张牌。真鲷与其他鱼结群会增强。座头鲸对敌方全场随从造成 2 点伤害并冰封一回合。</p><button class="cardMain" data-action="resume">返回牌局</button></div>');
        return;
      }
      if(a==='resume'){render();return;}
      if(a==='go'){panel.close();ctx.el('walkWindView').click();return;}
      if(a==='battle'||a==='book'){open(a==='battle');return;}
      if(!match||match.game.over)return;
      const fn={play:'summon',pick:'choose',strike:'attack',end:'end'}[a];
      if(fn){match[fn](Number(btn.dataset.i));render();}
    };
    window.addEventListener('keydown',e=>{
      if(panel.open){
        e.stopImmediatePropagation();if(e.code==='Escape'||e.code==='KeyB'){e.preventDefault();panel.close();}
      }else if(ctx.env.harborMode&&!e.repeat&&!e.ctrlKey&&!e.metaKey&&!e.altKey&&
        !e.target.matches?.('input,select,textarea')&&!body.matches('.chart-open,.room-view,.angling-mode,.hoist-mode')){
        if(e.code==='KeyB'||(e.code==='KeyT'&&onDeck())){
          e.preventDefault();e.stopImmediatePropagation();open(e.code==='KeyT');
        }
      }
    },true);

    // A matte compass lodged in a brass ring on the stable section of the
    // whale's back. Neither the map nor the sparkle pool knows its position.
    const whale=ctx.scene.getObjectByName('Humpback');
    let token=null;
    if(whale&&!book.found){
      const T=ctx.T;
      token=new T.Group();token.position.set(.45,-.20,.76);token.rotation.x=.26;
      const metal=new T.MeshPhongMaterial({color:0xb68c4c,shininess:4});
      const disk=new T.Mesh(new T.CylinderGeometry(.136,.147,.045,28),new T.MeshPhongMaterial({color:0x234247}));
      disk.rotation.x=Math.PI/2;token.add(disk);
      const rim=new T.Mesh(new T.TorusGeometry(.138,.014,7,32),metal);rim.position.z=.024;token.add(rim);
      for(let i=0;i<4;i++){
        const needle=new T.Mesh(new T.ConeGeometry(.028,.12,4),metal);
        const a=i*Math.PI/2;needle.rotation.z=a;needle.position.set(-.055*Math.sin(a),.055*Math.cos(a),.038);token.add(needle);
      }
      whale.add(token);
    }
    // The first vacated cargo bay reveals a one-time pearl. No map icon,
    // emission or hint. The visible case can be tapped from the hoist.
    const bays=ctx.site.cargo.map(([x,y])=>({x,y}));
    let cache;
    function cargoSecret(){
      if(book.uncovered||!ctx.env.harborMode){if(cache)cache.visible=false;return;}
      const free=bays.find(({x,y})=>ctx.site.cargo.every(([a,b])=>Math.abs(a-x)>.98||Math.abs(b-y)>.96));
      if(!free){if(cache)cache.visible=false;return;}
      if(!cache){
        const T=ctx.T;cache=new T.Group();cache.name='Lost pearl case';
        const gold=new T.MeshPhongMaterial({color:0xd6a66a,shininess:12});
        const velvet=new T.MeshPhongMaterial({color:0x173340});
        const oak=new T.MeshPhongMaterial({color:0x734134});
        function part(g,m,x,y,z){
          const item=new T.Mesh(g,m);item.position.set(x,y,z);cache.add(item);return item;
        }
        function box(w,d,h,m,x,y,z){return part(new T.BoxGeometry(w,d,h),m,x,y,z);}
        box(.51,.36,.12,oak,0,0,.06);
        box(.52,.37,.024,gold,0,0,.12);box(.47,.32,.017,velvet,0,0,.14);
        box(.51,.055,.34,oak,0,.217,.286).rotation.x=-.26;
        box(.469,.018,.299,gold,0,.186,.294).rotation.x=-.26;
        box(.432,.019,.266,velvet,0,.174,.295).rotation.x=-.26;
        for(const x of [-.18,.18])box(.036,.367,.129,gold,x,0,.066);
        part(new T.SphereGeometry(.109,20,12),new T.MeshPhongMaterial({color:0xf4eee3,
          specular:0xb8f8fd,shininess:23}),0,0,.223);
        ctx.scene.add(cache);
      }
      cache.visible=true;cache.position.set(free.x,free.y,1.827);
      const p=ctx.captain.fix;
      if(!ctx.site.crane.active&&p&&Math.hypot(p.x-free.x,p.y-free.y)<1.08&&!p.swimming)recover();
    }
    function recover(){
      if(!cache?.visible||book.uncovered)return;
      cache.visible=false;notify(book.pearl());
    }
    ctx.canvas.addEventListener('pointerdown',e=>{
      if(!cache?.visible||!ctx.site.crane.active||ctx.isPaused()||e.button!==0)return;
      const r=ctx.canvas.getBoundingClientRect(),ray=new ctx.T.Raycaster();
      ray.setFromCamera(new ctx.T.Vector2(2*(e.clientX-r.left)/r.width-1,1-2*(e.clientY-r.top)/r.height),ctx.camera);
      if(ray.intersectObject(cache,true).length){e.stopImmediatePropagation();recover();}
    },true);
    function update(){
      const here=ctx.env.harborMode;
      if(button.hidden===here)button.hidden=!here;
      if(!ctx.isPaused()&&!panel.open)cargoSecret();
      if(!here&&panel.open)panel.close();
      journal.refresh();
      if(!token)return;
      token.visible=here&&journal.qualified;
      if(!token.visible)return;
      if(!here||ctx.isPaused()||!whale.visible||!whale.parent.visible||panel.open||body.classList.contains('chart-open'))return;
      const p=ctx.captain?.fix,q=whale.position;
      if(!p||Math.hypot(q.x-p.x,q.y-p.y)>3.8)return;
      const z=ctx.trips?.depthZ??0;
      if(Math.abs(z-q.z-.76)>3.3)return;
      whale.remove(token);token=null;book.relic();journal.refresh();open();
    }
    return {collect:book.collect,get firstCatch(){return !book.fished;},treasure(){const c=book.treasure();notify(c);return c;},open,update,get active(){return panel.open;}};
  };
})(window);
