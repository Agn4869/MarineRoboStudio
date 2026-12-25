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
      flash.hidden=false;flash.textContent=text;clearTimeout(timer);
      timer=setTimeout(()=>flash.hidden=true,4800);
    }
    action.onclick=()=>{
      if(next==='book'){ctx.fishDeck.open();return;}
      if(next==='map'){ctx.el('nav')?.click();return;}
      if(next==='sub'){ctx.explorePort('subdock');return;}
      ctx.explorePort(next);
    };
    function refresh(){
      const atPort=ctx.env.harborMode;
      if(root.hidden===atPort)root.hidden=!atPort;
      if(!atPort){flash.hidden=true;guide.hidden=true;stamp='';return;}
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
        ['码头启程','老守塔人留下了一本空白图鉴。去绿灯旁按 F 取竿，按住空格蓄力，松开抛竿。第一条鱼会自动入册。','前往绿灯钓位','angler'],
        ['寻宝与深潜','“海面有星，海底有路。”','打开藏宝图','map'],
        ['风机对决','“南边的守塔员在等你。” 游近黄梯按 F，登上平台按 T。先将对手生命降至零即可获胜。','前往风机梯口','wind'],
        ['巨鲸之秘','灯塔西侧的深海传来鲸鸣。打开「深海生物」，游到鲸背旁，或驾潜艇靠近。守塔人没在图上留下记号。','前往南端潜艇','sub'],
        ['近海领航员','图鉴最后一页多了一枚金色徽章。守塔人写道，“下一次，换你带人出海。”','查看我的徽章','book']
      ];
      let [heading,hint,label,link]=chapters[chapter];
      if(chapter===1){
        hint+=' 信物 '+stars+'/3　管道 '+(state.dive?'已观察':'待观察')+'。';
        if(stars<3){
          hint+=ctx.el('nav')?'在航海图上点金星，按 F 闪现，或自行靠近。':'走近岛上、码头和海里的金色星光。';
          if(!ctx.el('nav'))label='';
        }else{
          hint+=' 在南端按 F 登艇，按 C 切至第一人称，自动巡游会经过管道。';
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
    return {refresh,get qualified(){return book.fished&&book.sparks>=3&&!!state.dive&&book.wins>0;},
      get awarded(){return !!state.award;}};
  };
})(window);
