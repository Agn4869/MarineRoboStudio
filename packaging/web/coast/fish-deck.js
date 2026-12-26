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
    const signs=['先锋','游鱼','突袭','结群','治疗','嘲讽','抽牌','冰封','嘲讽','引航','群伤','突袭','祝福','潮汲'];
    const lore=[
      '夜潮的第一道黑影，循着灯塔的钟声探路。','小鳍下的金线传说由海神亲手点亮。','海风来得再快，也追不上它冲过礁石的速度。',
      '红鳞随同伴亮起，像点燃了一片海。','断臂能从海床再生，伤口亦能。','守卫珍珠的贝壳只在月圆时打开。',
      '它驮着两封海底来信，从浪沫中探出头。','守塔员说，暮冬的第一声长鸣会使海峡凝固。','它用沉船的碎片，修补甲壳上的每一道伤。',
      '黑暗中摇曳的暖光，为迷航者引路。','它的裙边拂过水面，整座礁石就泛起红晕。','翼下藏着弯月，掠过海床时寂静无声。',
      '十二株珊瑚编成的古冠，记住每个并肩的名字。','它向海面借来一口气，再还给同行的人。'];
    const catalogue=global.seaCards.index();
    const discoveries=global.seaDiscoveries.info;
    global.bindDuelPreview(panel,()=>match?.game);
    function collect(item){
      const first=item?.odd===true&&!book.hasDiscovery(item.id);
      const c=book.collect(item);
      if(first&&c)journal.unlocked(c);
      return c;
    }
    let reward,drag,filter='all',blockedClick=0;
    function piece(c,action='',i=0,selected=false){
      const album=action==='inspect',field=action==='pick'||action==='strike';
      const label=c.name+' · '+c.rarity+' · 潮能 '+c.cost+' · '+c.effect;
      const status=[selected?'marked':'', c.gold?'gilded':'', c.ready===false&&action==='pick'?'spent':'',
        c.stunned?'icy':'',action==='play'&&c.cost<=match.game.me.energy?'playable':'',field?'onBoard':''].join(' ');
      const effect=c.stunned?'冰封':c.rushOnly?'突袭':!c.ready&&action==='pick'?'休息':c.sign||signs[c.id];
      const stat=c.spell?'<span class="spell">法术</span>':'<strong>'+c.attack+'</strong><em>'+c.health+'</em>';
      return '<button type="button" data-action="'+action+'" data-i="'+i+'" aria-label="'+label+'" class="specimen tier'+c.grade+' '+status+'">'+
        '<div class="cardImage">'+global.seaCardArt(c.id)+'</div><b class="price">'+c.cost+'</b>'+
        '<div class="facts"><b>'+c.name+'</b>'+stat+'</div>'+
        '<i class="ability">'+effect+'</i>'+
        (!field?'<p class="skillDesc">'+c.effect.replace(' · 金框 · 攻击 +1','').replace('法术 · ','')+'</p>':'')+
        (album?'<small>'+(c.copies?c.rarity+'　× '+c.copies:c.discovery?discoveries[c.discovery][0]:c.id===7?'鲸背秘藏':c.id>=8?'对战奖励':'基础借用')+'</small>':'')+'</button>';
    }
    const onDeck=()=>ctx.trips?.onDeck;
    const closeBtn='<button data-action="close" aria-label="关闭" class="exitDuel">×</button>';
    function open(fight=false){
      if(!ctx.env.harborMode||body.classList.contains('chart-open'))return;
      if(!panel.open){
        window.dispatchEvent(new Event('blur'));
        ctx.trips?.stop();panel.showModal();
      }
      if(fight&&onDeck()){
        match=battle(book.list());awarded=false;reward=null;render();return;
      }
      match=null;filter='all';album();
    }
    function collectionView(){
      const items=book.list();
      if(filter==='mine')return items;
      return catalogue.map(c=>items.filter(t=>c.id===t.id).sort((a,b)=>b.grade-a.grade)[0]||c);
    }
    function album(){
      const items=collectionView();
      panel.className='catalog';
      panel.innerHTML=global.seaArenaArt()+'<div class="cardHead"><h2>海洋卡册</h2><span>'+book.total()+' 张收藏　·　'+book.wins+' 胜</span>'+closeBtn+'</div>'+
        '<div class="tabs"><button data-action="all" aria-pressed="'+(filter==='all')+'">全部图鉴　'+catalogue.length+'</button><button data-action="mine" aria-pressed="'+(filter==='mine')+'">我的收藏</button>'+
        (journal.awarded?'<span class="seaMedal" title="守塔人签发 · 四幕航海日志已完成">✦ 近海领航员</span>':'')+'</div>'+
        '<div class="shelf">'+(items.length?items.map((c,i)=>piece(c,'inspect',i)).join(''):'<div class="noCatch">'+global.seaCardArt(5)+'<b>从第一条鱼开始</b>在码头绿灯旁海钓，或沿海图寻找闪光。<br>登上风机就能借牌对战。</div>')+'</div>'+
        '<div class="cardFoot"><span>点开卡牌查看技能与来历。对战不消耗收藏，胜利可获守塔员赠卡。</span>'+
        '<button class="cardMain" data-action="'+(onDeck()?'battle':'go')+'">'+(onDeck()?'开始对战':'前往风机')+'</button></div>';
    }
    const pips=(n,max)=>'<div class="pips" aria-label="潮能 '+n+' / '+max+'">'+Array.from({length:8},(_,i)=>'<i class="'+(i<n?'spark':i<max?'empty':'')+'"></i>').join('')+'</div>';
    function render(fx='',delta=0){
      const {me,bot,selected,note,turn,over,healing,healIndex}=match.game;
      if(over==='胜利'&&!awarded){awarded=true;reward=book.win(true);journal.refresh();}
      const row=(list,act)=>list.map((c,i)=>piece(c,act,i,act==='pick'?selected===i:act==='play'&&healing&&healIndex===i)).join('');
      const line=(who,en)=>{
        const target=en?selected>=0:healing;
        return '<div class="'+(en?'enemyLine':'playerLine')+'"><button class="hero '+(en?'opponent':'playerHp')+(target?' target':'')+'" data-action="'+(en?'strike':'pick')+'" data-i="-1">'+
          '<div class="portrait">'+global.seaPortrait(en)+'</div><span>'+(en?'守塔员':'G1')+'</span><b>♥ '+who.hp+'</b></button>'+
          '<div class="cardRow">'+row(who.field,en?'strike':'pick')+
          '<div class="berths" aria-hidden="true">'+('<i>✧</i>').repeat(3)+'</div></div>'+
          '<div class="remaining"><b>'+who.deck.length+'</b><small>牌库</small></div></div>';
      };
      panel.className='arena'+(fx?' '+fx:'');
      panel.innerHTML=global.seaArenaArt()+'<div class="cardHead"><h2>风机对战</h2><span>第 '+turn+' 回合</span><button data-action="rules">规则</button>'+closeBtn+'</div>'+
        '<div class="cardField">'+line(bot,true)+line(me,false)+'</div>'+
        '<div class="cardFoot"><div class="energy">潮能 '+me.energy+' / '+Math.min(8,turn)+pips(me.energy,Math.min(8,turn))+'</div>'+
        '<span role="status">'+(turn===1&&note.startsWith('选择手牌')?'拖手牌至己方海域，或轻点出牌。':note)+'</span><button data-action="end" class="cardMain">结束回合</button></div>'+
        '<div class="cardRow hand">'+(row(me.hand,'play')||'手牌已用完')+'</div>'+
        (fx==='newRound'?'<div class="surge">第 '+turn+' 回合'+(delta>0?'　−'+delta+' ♥':'')+'</div>':'')+
        (over?'<div class="verdict"><b>'+over+'</b><span>'+turn+' 回合　·　累计 '+book.wins+' 胜</span>'+(reward?'<div class="prize">'+global.seaCardArt(reward.id)+'</div>获得 '+reward.name+' · '+reward.rarity+'卡':'')+(over==='胜利'&&!book.found&&journal.qualified?'<span>灯塔西侧的深海传来了鲸鸣。</span>':'')+'<div><button data-action="book">查看背包</button><button data-action="battle" class="cardMain">再来一局</button></div></div>':'');
      if(selected>=0){
        const taunt=bot.field.some(t=>t.taunt);
        panel.querySelectorAll('[data-action=strike]').forEach(el=>{
          const j=+el.dataset.i;
          el.classList.toggle('target',taunt?!!bot.field[j]?.taunt:j>=0||!me.field[selected]?.rushOnly);
        });
      }
      if(healing)panel.querySelectorAll('[data-action=pick]').forEach(el=>el.classList.add('target'));
    }
    function impact(x,y,label,colour='#ffdc87'){
      const r=panel.getBoundingClientRect(),burst=document.createElement('div');
      burst.className='impact';burst.style.cssText='left:'+(x-r.left)+'px;top:'+(y-r.top)+'px;color:'+colour;
      burst.innerHTML='<b>'+label+'</b>'+Array.from({length:12},(_,j)=>'<i style="--deg:'+j*30+'deg"></i>').join('');
      panel.append(burst);setTimeout(()=>burst.remove(),840);
    }
    function command(a,i,from,target){
      if(!match||match.game.over)return;
      const g=match.game,prev=g.me.hp;
      const healing=g.healing,attacker=g.me.field[from??g.selected];
      const card=g.me.hand[i];
      let ok=false;
      if(a==='attack'){
        ok=(from===g.selected||match.choose(from))&&match.attack(i);
      }else if(a==='drop'){
        if(card?.id===4&&target){
          ok=(g.healing&&i===g.healIndex||match.summon(i))&&match.choose(+target.dataset.i);
        }else ok=match.summon(i);
      }else ok=match[{play:'summon',pick:'choose',strike:'attack',end:'end'}[a]](i);
      const hit=a==='attack'||a==='strike',play=a==='drop'||a==='play';
      const at=target?.getBoundingClientRect();
      render(!ok?'invalid':a==='end'?'newRound':play?'played':hit?'struck':'',prev-g.me.hp);
      if(ok&&hit&&at)impact(at.x+at.width/2,at.y+at.height*.5,'−'+attacker.attack);
      if(ok&&(a==='pick'&&healing||a==='drop'&&card.id===4)&&at)impact(at.x+at.width/2,at.y+at.height*.5,'治疗','#9bffd4');
      if(ok&&play&&card.spell&&card.id!==4){
        const hostile=card.id===10||card.discovery==='slipper'||card.discovery==='spyglass';
        const wave=panel.querySelector(hostile?'.enemyLine':'.playerLine').getBoundingClientRect();
        impact(wave.x+wave.width/2,wave.y+wave.height/2,card.sign||signs[card.id],hostile?'#ff947c':'#9ff5f0');
      }
    }
    function release(){
      if(!drag)return;
      drag.source.classList.remove('carried');drag.ghost?.remove();
      panel.classList.remove('dragging','aiming');panel.querySelector('.landing')?.classList.remove('landing');
      drag=null;
    }
    const under=e=>document.elementFromPoint(e.clientX,e.clientY);
    panel.addEventListener('pointerdown',e=>{
      if(!match||match.game.over||drag||e.button!==0||panel.querySelector('.verdict'))return;
      const source=e.target.closest('.specimen[data-action=play],.specimen[data-action=pick]');
      if(!source)return;
      if(match.game.healing&&source.dataset.action==='pick')return;
      drag={source,x:e.clientX,y:e.clientY,id:e.pointerId,i:+source.dataset.i,play:source.dataset.action==='play'};
      source.setPointerCapture(e.pointerId);
    });
    function dropArea(el){
      if(!el||!panel.contains(el))return null;
      if(!drag.play)return el.closest('[data-action=strike]');
      const id=match.game.me.hand[drag.i]?.id;
      if(id===4)return el.closest('[data-action=pick]');
      if(id===10||id===14||id===17)return el.closest('.cardField');
      return el.closest('.playerLine');
    }
    panel.addEventListener('pointermove',e=>{
      if(!drag||e.pointerId!==drag.id)return;
      const d=drag,r=panel.getBoundingClientRect();
      if(!d.ghost){
        if(Math.hypot(e.clientX-d.x,e.clientY-d.y)<6)return;
        const ghost=d.source.cloneNode(true);
        ghost.removeAttribute('data-action');ghost.classList.add('ghost');ghost.tabIndex=-1;
        ghost.setAttribute('aria-hidden','true');ghost.style.width=d.source.offsetWidth+'px';
        ghost.style.height=d.source.offsetHeight+'px';panel.append(ghost);d.ghost=ghost;
        d.source.classList.add('carried');panel.classList.add(d.play?'dragging':'aiming');
      }
      e.preventDefault();
      d.ghost.style.transform='translate3d('+(e.clientX-r.left)+'px,'+(e.clientY-r.top)+'px,0) translate(-50%,-60%) rotate('+Math.max(-12,Math.min(12,(e.clientX-d.x)/17))+'deg)';
      panel.querySelector('.landing')?.classList.remove('landing');
      dropArea(under(e))?.classList.add('landing');
    });
    panel.addEventListener('pointerup',e=>{
      if(!drag||e.pointerId!==drag.id)return;
      const d=drag,tar=dropArea(under(e));
      release();
      if(!d.ghost)return;
      blockedClick=performance.now()+90;e.preventDefault();
      if(!tar)return;
      if(d.play)command('drop',d.i,null,tar);
      else command('attack',+tar.dataset.i,d.i,tar);
    });
    panel.addEventListener('pointercancel',release);panel.addEventListener('close',release);
    window.addEventListener('blur',release);
    button.onclick=()=>open();
    panel.onclick=e=>{
      if(e.detail&&performance.now()<blockedClick)return;
      const btn=e.target.closest('button');if(!btn)return;
      const a=btn.dataset.action;
      if(a==='close'){panel.close();return;}
      if(a==='all'||a==='mine'){filter=a;album();return;}
      if(a==='inspect'){
        const c=collectionView()[Number(btn.dataset.i)];
        if(!c)return;
        const source=c.discovery?discoveries[c.discovery][2]:c.id<4?'海钓':c.id===7?'鲸背秘藏':c.id>=8?'风机对战胜利奖励':'海底寻宝';
        panel.insertAdjacentHTML('beforeend','<div class="verdict detail"><div class="detailArt">'+global.seaCardArt(c.id)+'</div><b>'+c.name+'</b><span>'+source+(c.copies?'　·　'+c.rarity+' × '+c.copies+(c.cm?'　'+c.cm+' cm / '+c.kg+' kg':''):'　·　尚未收藏')+'</span><p>'+ (c.discovery?discoveries[c.discovery][3]:lore[c.id]) +'</p><strong>'+c.effect+'</strong><button data-action="back" class="cardMain">返回卡册</button></div>');
        return;
      }
      if(a==='back'){btn.closest('.verdict').remove();return;}
      if(a==='rules'){
        panel.insertAdjacentHTML('beforeend','<div class="verdict guide"><b>潮汐牌局</b><p>双方各 20 生命。蓝色为费用，左下是攻击，右下是生命。每回合抽 1 张，潮能从 1 增至 8。场上最多 3 个随从，手牌上限 6 张。牌库耗尽后，每次抽牌会受到递增的疲劳伤害。</p><p>将手牌拖至己方海域，或点手牌出场。拖动己方随从到敌方目标即可攻击，也可分两次点击。随从下回合才能攻击，突袭可立即打随从。先选己方随从，再选敌方随从或守塔员。随从交锋会互相造成伤害，有嘲讽时必须先击败它。</p><p>海星可治疗 G1 或己方随从，海马抽两张牌。真鲷与其他鱼结群会增强。座头鲸对敌方全场随从造成 2 点伤害并冰封一回合。</p><p>新海域有 6 种援军。灯笼鱼能抽牌，珊瑚冠强化己方，绯潮水母攻击敌阵，深渊巨章每次出击能回血。战胜守塔员可依次获得一张赠卡。</p><p>探索卡每种只带一张，最近收集的一张会在第 2 回合抽到。悬停或长按对方场上的牌可查看技能。</p><button class="cardMain" data-action="resume">返回牌局</button></div>');
        return;
      }
      if(a==='resume'){render();return;}
      if(a==='go'){panel.close();ctx.el('walkWindView').click();return;}
      if(a==='battle'||a==='book'){open(a==='battle');return;}
      if(!match||match.game.over)return;
      if(['play','pick','strike','end'].includes(a))command(a,Number(btn.dataset.i),null,btn);
    };
    window.addEventListener('keydown',e=>{
      if(journal.active)return;
      if(panel.open){
        e.stopImmediatePropagation();
        if(e.code==='Escape'&&panel.querySelector('.detail,.guide')){e.preventDefault();panel.querySelector('.detail,.guide').remove();return;}if(e.code==='Escape'||e.code==='KeyB'){e.preventDefault();panel.close();}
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
      const z=ctx.trips?.depthZ??p.z??0;
      if(Math.abs(z-q.z-.76)>3.3)return;
      whale.remove(token);token=null;book.relic();journal.refresh();open();
    }
    return {collect,discover:journal.discover,get firstCatch(){return !book.fished;},treasure(){const c=book.treasure();notify(c);return c;},open,update,get active(){return panel.open||journal.active;}};
  };
})(window);
