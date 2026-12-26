// The log reads the actual collection. Prior activities can count out of order.
(function(global){
  'use strict';
  global.createVoyageLog=function(ctx,book,storage){
    const stateKey='marine.harbor.journal.v1';
    let state={};
    try{state=JSON.parse(storage.getItem(stateKey))||{};}catch{}
    if(typeof state!=='object'||Array.isArray(state))state={};
    if(state.small===undefined&&global.innerWidth<680)state.small=true;
    function save(){try{storage.setItem(stateKey,JSON.stringify(state));}catch{}}
    const root=document.createElement('section'),flash=document.createElement('div');
    root.id='voyageLog';root.hidden=true;
    root.innerHTML='<button id="logFold" aria-expanded="true"><svg viewBox="0 0 24 24"><path d="M6 3h13v18H6q-3 0-3-3V6q0-3 3-3Zm1 0v18m4-12h5m-5 4h3"/></svg>航海日志 <b></b><i></i></button>'+
      '<div id="logPage"><div class="logTicks"></div><h3></h3><p></p><button id="logAction"></button></div>';
    flash.id='logAward';flash.hidden=true;flash.setAttribute('role','status');
    (ctx.el('sceneTasks')||document.body).append(root);document.body.append(flash);
    const fold=ctx.el('logFold'),page=ctx.el('logPage'),action=ctx.el('logAction');
    let stamp='',next='',timer,operating=false;
    const intro=ctx.el('storyIntroCard'),toggle=ctx.el('ambienceStory');
    const steps=Array.from(intro?.querySelectorAll('ol li')||[]);
    const guide=document.createElement('button');
    guide.id='guideAction';guide.hidden=true;
    const progress=document.createElement('span');progress.className='logCount';
    steps[1]?.append(progress);intro?.append(guide);
    guide.onclick=()=>{
      if(!intro.hidden)toggle.click();
      action.click();
    };
    function minimize(){
      fold.setAttribute('aria-expanded',String(!state.small));page.hidden=!!state.small;
    }
    fold.onclick=()=>{state.small=!state.small;minimize();save();};minimize();
    function announce(text){
      flash.classList.remove('discovered');flash.hidden=false;flash.textContent=text;clearTimeout(timer);
      timer=setTimeout(()=>flash.hidden=true,4800);
    }
    action.onclick=()=>{
      if(next==='book'){ctx.fishDeck.open();return;}
      if(next==='map'){ctx.el('nav')?.click();return;}
      if(next==='sub'){ctx.explorePort('subdock');return;}
      ctx.explorePort(next);
    };
    const {info,places,tracker}=global.seaDiscoveries;
    const special=new Map(global.seaCards.index().filter(c=>c.discovery).map(c=>[c.discovery,c]));
    const atlas=document.createElement('dialog');
    atlas.id='voyageAtlas';atlas.setAttribute('aria-label','航海日志');
    atlas.innerHTML='<div class="atlasTop"><div><small>航海日志</small><h2></h2></div><button type="button" aria-label="收起日志">×</button></div>'+
      '<div class="atlasTabs"><button data-tab="seals">探索成就</button><button data-tab="visits">实景漫游</button></div><section class="atlasSheet"></section>';
    const row=atlas.querySelector('.atlasTabs');
    document.body.append(atlas);
    const shelf=atlas.querySelector('.atlasSheet');
    const controls=document.createElement('div');controls.className='logExtras';
    controls.innerHTML='<button data-tab="seals">探索成就 <b></b></button><button data-tab="visits">实景漫游 <b>↗</b></button>';
    page.append(controls);
    let lastTick=null,earned=0;
    function recount(){
      earned=Object.keys(info).filter(id=>book.hasDiscovery(id)).length;
      for(const b of document.querySelectorAll('.logExtras [data-tab=seals] b'))b.textContent=earned+' / '+special.size;
    }
    recount();
    function unlocked(c){
      recount();
      clearTimeout(timer);
      flash.classList.add('discovered');
      flash.innerHTML='<div>'+global.seaCardArt(c.id)+'</div><span><small>成就解锁　·　'+info[c.discovery][0]+'</small><b>'+c.name+'</b> '+(c.saved?'已入册':'本次有效')+'</span>';
      flash.hidden=false;
      timer=setTimeout(()=>{flash.hidden=true;flash.classList.remove('discovered');},3900);
    }
    const explorer=tracker(ctx,book,unlocked);
    function visits(){
      return places.map(([name])=>{try{return storage?.getItem('marine.harbor.visit.'+name)==='1';}catch{return false;}});
    }
    // The reef is a separate dive, outside the four-location passport.
    const reefEntry=`<a class="reefEntry" href="reef.html">
      <svg class="reefScene" viewBox="0 0 368 98" aria-hidden="true" focusable="false">
        <path fill="#b0ffed" opacity=".1" d="M133 0H180L60 98H0ZM194 0h9L94 98H72Zm16 0h32l-72 98h-52ZM260 0h13l-28 98h-43Z"/>
        <g transform="translate(166 44) rotate(-12)" stroke="#acf8e7" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round">
          <path fill="#0f4f66" d="M-11-12q-8-3-10-10-5 7 0 13C-38-7-55 1-86-5c9 9 33 18 53 21q13 2 24 12l9-4 9 4q11-10 24-12C53 13 77 4 86-5 55 1 38-7 21-9q5-6 0-13-2 7-10 10Q0-16-11-12Z"/>
          <path fill="none" d="M0 24Q4 46 39 51t55 18M-26-3q11 5 15 20M26-3q-11 5-15 20M-6-6q6-2 12 0"/>
          <path fill="none" stroke-width="3" stroke-dasharray=".3 6" opacity=".75" d="M-51 3l21 6M51 3 30 9M-8 5h16M-5 12h10"/>
        </g>
        <g fill="#b3f9ef" opacity=".7">
          <path id="reefMinnow" d="M275 31q7-6 14-1l5-3-1 4 1 4-5-3q-7 5-14-1Z"/>
          <use href="#reefMinnow" transform="translate(16 11)"/><use href="#reefMinnow" transform="translate(-11 17)"/>
          <circle cx="75" cy="24" r="1.7"/><circle cx="118" cy="61" r="1.3"/><circle cx="252" cy="14" r="2"/>
        </g>
        <path stroke="#0c4558" stroke-width="5" opacity=".7" fill="none" stroke-linecap="round" d="M246 102q-1-18 4-38m-3 23q-13-5-15-16m16 9q12-4 15-23m-4 12 13-5m-25 32q19-4 26-18M73 102Q63 88 67 75m2 19q15-6 18-19M350 100q-9-21-4-35m1 26q11-4 14-15"/>
      </svg>
      <span><b>珊瑚海 · 水下漫游</b><small>跟随 60 秒导览，或自由潜游</small></span>
      <svg class="reefArrow" aria-hidden="true" viewBox="0 0 24 24"><path d="M5 12h14m-6-6 6 6-6 6" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>
    </a>`;
    function display(tab){
      const seals=tab==='seals',seen=visits(),count=seen.filter(Boolean).length;
      atlas.querySelectorAll('[data-tab]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.tab===tab)));
      atlas.querySelector('h2').textContent=seals?(earned===special.size?'八枚印记已集齐':'海上的八枚印记'):(count===4?'四境领航员':'海岸、湖泊与珊瑚海');
      let html='';
      if(seals){
        html='<div class="atlasBlurb">每枚印记对应一张可上场的卡。<b>'+earned+' / '+special.size+'</b></div><div class="sealList">';
        for(const [key,[name,clue,source]] of Object.entries(info)){
          const got=book.hasDiscovery(key),card=special.get(key);
          html+='<details class="sealRow '+(got?'earned':'')+'"><summary><span class="sealArt">'+global.seaCardArt(card.id)+'</span>'+
            '<span><b>'+name+'</b><small>'+(got?card.name:clue)+'</small></span><i>'+(got?'✓':'＋')+'</i></summary>'+
            '<div class="sealText">'+(got?'<b>'+card.cost+' 费 · '+card.name+'</b>　'+card.effect+'<small>'+source+'</small>':'线索　'+source)+'</div></details>';
        }
        html+='</div>';
      }else{
        html=reefEntry+'<div class="atlasBlurb">'+(count===4?'四处足迹已集齐，获得四境领航员徽章。':'在下方实景停留 3 秒即可留下足迹。')+'<b>'+count+' / 4</b></div><div class="travelGrid">';
        places.forEach(([id,name,area,label],i)=>{
          html+='<a href="locations.html?place='+id+'&amp;tour=1"><img alt="" src="coast/visit-'+id+'.jpg"><span class="region">'+area+'</span>'+(seen[i]?'<em>✓ 已到访</em>':'')+'<span class="travelInfo"><b>'+name+'</b><small>'+label+'</small></span></a>';
        });
        html+='</div>';
      }
      shelf.innerHTML=html;shelf.scrollTop=0;
      if(!atlas.open){global.dispatchEvent(new Event('blur'));atlas.showModal();}
    }
    atlas.querySelector('.atlasTop button').onclick=()=>atlas.close();
    function switchTab(e){const b=e.target.closest('[data-tab]');if(b)display(b.dataset.tab);}
    row.onclick=controls.onclick=switchTab;
    global.addEventListener('keydown',e=>{
      if(!atlas.open)return;
      e.stopImmediatePropagation();
      if(e.code==='Escape'){e.preventDefault();atlas.close();}
    },true);
    // setupSceneActions mounts the menu after the viewer creates this journal.
    function mountLinks(){
      const menu=ctx.el('suiteMenu');
      if(!menu)return;
      const original=menu.querySelector('a[href*="locations.html"]');
      const link=original||document.createElement('a');
      link.href='locations.html?place=hongkong&tour=1';
      link.innerHTML='实景漫游<span>珊瑚海 · 香港 · 布特岛 · 武汉</span>';
      if(!original)menu.appendChild(link);
      link.onclick=e=>{
        if(e.metaKey||e.ctrlKey||e.shiftKey||e.altKey)return;
        e.preventDefault();
        if(!menu.hidden)ctx.el('suiteToggle')?.click();
        display('visits');
      };
      if(intro){
        const access=controls.cloneNode(true);access.onclick=switchTab;
        intro.append(access);
      }
    }
    queueMicrotask(mountLinks);
    function refresh(){
      const now=performance.now();
      if(lastTick===null||now-lastTick>=85){
        explorer.tick(lastTick===null?0:(now-lastTick)/1000,
          document.hidden||ctx.fishDeck?.active||document.body.classList.contains('chart-open'));
        lastTick=now;
      }
      const atPort=ctx.env.harborMode;
      if(root.hidden===atPort)root.hidden=!atPort;
      if(!atPort){if(!flash.classList.contains('discovered'))flash.hidden=true;guide.hidden=true;stamp='';return;}
      const busy=document.body.matches('.trip-mode,.angling-mode,.hoist-mode');
      if(busy&&!operating&&intro&&!intro.hidden)toggle.click();
      operating=busy;
      const s=ctx.trips;
      if(!state.dive&&s?.inCabin&&s.depthZ< -1.2&&!ctx.isPaused()){
        const {x,y}=ctx.captain.fix;
        if(ctx.env._clearance(x,y)<1.8){
          state.dive=true;save();announce('潜航记录  ·  已在舱内观察到 PL-01 管道');
        }
      }
      const caught=book.fished,stars=Math.min(3,book.sparks),won=book.wins>0;
      const chapter=!caught?0:stars<3||!state.dive?1:!won?2:!book.found?3:4;
      const key=[chapter,stars,!!state.dive,won,book.found,!!ctx.el('nav')].join('.');
      if(key===stamp)return;
      stamp=key;
      const chapters=[
        ['码头启程','绿灯下的鱼竿还在等人。第一条鱼，留给图鉴。','前往绿灯钓位','angler'],
        ['寻宝与深潜','“海面有星，海底有路。”','打开藏宝图','map'],
        ['风机对决','南边的黄梯尽头，有人在等你打第一局。','前往风机梯口','wind'],
        ['巨鲸之秘','灯塔西侧传来鲸鸣。守塔人没在图上留下记号。','前往南端潜艇','sub'],
        ['近海领航员','图鉴最后一页多了一枚金色徽章。守塔人写道，“下一次，换你带人出海。”','查看我的徽章','book']
      ];
      let [heading,hint,label,link]=chapters[chapter];
      if(chapter===1){
        hint+=' 信物 '+stars+'/3　管道 '+(state.dive?'已观察':'待观察')+'。';
        if(stars<3){
          hint+=' 寻找海上的金色星光。';
          if(!ctx.el('nav'))label='';
        }else{
          hint+=' 去潜艇舱里看看 PL-01。';
          label='前往南端潜艇';link='sub';
        }
      }
      if(chapter===3&&state.page!==3)announce('守台员  ·  灯塔西侧传来一声悠长的鲸鸣');
      if(chapter===4&&!state.award){
        state.award=true;announce('✧　近海领航员　·　四幕航海日志已完成');
      }
      if(state.page!==chapter){state.page=chapter;save();}
      fold.querySelector('b').textContent=chapter===4?'已完成':('0'+(chapter+1)+' / 04');
      page.querySelector('.logTicks').innerHTML=[0,1,2,3].map(n=>'<i class="'+(n<chapter?'passed':n===chapter?'current':'')+'"></i>').join('');
      page.querySelector('h3').textContent=heading;page.querySelector('p').textContent=hint;
      action.hidden=!label;action.textContent=label;next=link;
      const done=[caught,stars===3&&!!state.dive,won,book.found];
      steps.forEach((li,i)=>li.dataset.state=done[i]?'done':i===chapter?'current':'pending');
      progress.textContent='信物 '+stars+'/3　·　第一人称观察管道 '+(state.dive?'✓':'待完成');
      guide.hidden=!label;guide.textContent=label+'　→';
    }
    return {refresh,discover:explorer.earn,unlocked,display,get active(){return atlas.open;},get qualified(){return book.fished&&book.sparks>=3&&!!state.dive&&book.wins>0;},
      get awarded(){return !!state.award;}};
  };
})(window);
