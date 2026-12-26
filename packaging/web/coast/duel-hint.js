// Short-horizon coach. Replay legal actions on an isolated copy with the
// same rule engine. Opponent hands and future draws are never consulted.
(function(global){
  'use strict';
  const rules=global.seaCards;
  const blind={id:-1,cost:99};
  const copy=cards=>cards.map(u=>({...u}));
  function snapshot(g){
    const {me,bot}=g;
    return {me:{hp:me.hp,energy:me.energy,field:copy(me.field),hand:me.hand.slice(),
      deck:Array(me.deck.length).fill(blind),fatigue:me.fatigue},
      bot:{hp:bot.hp,field:copy(bot.field)},turn:g.turn};
  }
  function moves(g,first){
    const {me,bot}=g,options=[];
    const heal=(i)=>{
      if(me.hp<20)options.push(['heal',i,-1]);
      me.field.forEach((u,j)=>{if(u.health<u.maxHealth)options.push(['heal',i,j]);});
    };
    if(first?.healing){heal(first.healIndex);return options;}
    for(let i=0;i<me.field.length;i++){
      const u=me.field[i];
      if(!u.ready||u.stunned||(first?.selected>=0&&i!==first.selected))continue;
      const shield=bot.field.some(c=>c.taunt);
      if(!shield&&!u.rushOnly)options.push(['hit',i,-1]);
      bot.field.forEach((v,j)=>{if(!shield||v.taunt)options.push(['hit',i,j]);});
    }
    if(first?.selected>=0)return options;
    const ids=new Set();
    me.hand.forEach((c,i)=>{
      if(c.cost>me.energy||ids.has(c.id)||(!c.spell&&me.field.length>=3))return;
      ids.add(c.id);
      if(c.id===4)heal(i);
      else if(c.id!==6||(me.deck.length>=2&&me.hand.length<6))options.push(['play',i,-1]);
    });
    return options;
  }
  function score(g){
    const {me,bot}=g;
    if(!bot.hp)return 10000;
    if(!me.hp)return -10000;
    const value=u=>u.attack*1.38+u.health*.74+(u.taunt?1.12:0)-Number(!!u.stunned)*u.attack;
    let danger=0,v=(20-bot.hp)*1.32+me.hp*.62+me.hand.length*1.25;
    for(const u of me.field)v+=value(u);
    for(const u of bot.field){v-=value(u)*1.14;if(!u.stunned)danger+=u.attack;}
    if(!me.field.some(u=>u.taunt)&&danger>=me.hp)v-=150;
    return v;
  }
  function advise(game){
    if(game.over)return null;
    const sim=rules.battle([],()=>.5),s=sim.game;
    const start=snapshot(game);
    let best={score:score(start),move:null},pool=[{g:start}];
    // Beam width and depth cap the cost even with six cards and a full board.
    for(let depth=0;depth<9&&pool.length;depth++){
      const branches=[];
      for(const parent of pool){
        for(const m of moves(parent.g,depth===0?game:null)){
          const next=snapshot(parent.g),[kind,i,j]=m;
          Object.assign(s.me,next.me);Object.assign(s.bot,next.bot);
          Object.assign(s,{over:'',turn:game.turn,healing:false,selected:-1,healIndex:-1});
          const legal=kind==='hit'?sim.choose(i)&&sim.attack(j):
            sim.summon(i)&&(kind!=='heal'||sim.choose(j));
          if(!legal)continue;
          const move=parent.move||m;
          if(s.over==='胜利')return explain(game,move,true);
          next.me.hp=s.me.hp;next.me.energy=s.me.energy;next.bot.hp=s.bot.hp;
          const entry={g:next,move,score:score(next)};
          if(entry.score>best.score+.001)best=entry;
          branches.push(entry);
        }
      }
      pool=branches.sort((a,b)=>b.score-a.score).slice(0,32);
    }
    if(!best.move){
      if(game.healing)return {action:'play',i:game.healIndex,text:'目前无需治疗，再点一次海星保留这张牌。'};
      if(game.selected>=0)return {action:'pick',i:game.selected,text:'这次交锋不划算，再点已选随从取消选择。'};
      return {action:'end',text:'建议结束回合，保留剩余手牌。'};
    }
    return explain(game,best.move,false);
  }
  function explain(g,[kind,i,j],win){
    const {me,bot}=g;
    const head=win?'本回合可获胜，':'';
    if(kind==='hit'){
      const u=me.field[i],target=bot.field[j];
      const why=!target?'可直接造成 '+u.attack+' 点伤害':target.taunt?'先处理嘲讽':
        u.attack>=target.health?'能击败对方随从':'削减对方场上威胁';
      const text=head+'用'+u.name+'攻击'+(target?.name||'守塔员')+'，'+why+'。';
      return g.selected===i?{action:'strike',i:j,text}:{action:'pick',i,text,target:['strike',j]};
    }
    const u=me.hand[i];
    if(kind==='heal'){
      const friend=me.field[j];
      const text='用海星治疗'+(friend?.name||'G1')+'，可恢复 '+Math.min(3,friend?friend.maxHealth-friend.health:20-me.hp)+' 点生命。';
      return g.healing?{action:'pick',i:j,text}:{action:'play',i,text,target:['pick',j]};
    }
    const bonus=u.id===3&&me.field.some(v=>v.id<4||v.id===9||v.id===11);
    const reason=u.discovery?u.effect.replace('法术 · ',''):u.taunt?'用嘲讽保护 G1':u.rush&&bot.field.length?'突袭可立即攻击随从':
      u.id===7&&bot.field.length?'巨浪能伤害并冰封对方随从':bonus?'结群可额外获得 +1/+1':
      u.id===6?'补充两张手牌':u.id===9?'部署随从并抽一张牌':u.id===10?'攻击所有敌方随从':u.id===12?'为己方随从强化攻防':u.id===13?'后续攻击可恢复生命':'用 '+u.cost+' 点潮能部署 '+u.attack+'/'+u.health+' 随从';
    return {action:'play',i,text:head+'打出'+u.name+'，'+reason+'。'};
  }

  global.adviseSeaDuel=advise;
  let match,enabled=false;
  global.seaCards={...rules,battle(...args){
    match=rules.battle(...args);return match;
  }};
  global.bindDuelHints=panel=>{
    function refresh(){
      if(!match||!panel.open||!panel.classList.contains('arena')||match.game.over)return;
      const head=panel.querySelector('.cardHead');
      if(!head||head.querySelector('.hintToggle'))return;
      head.querySelector('span').dataset.round='第 '+match.game.turn+' 回合';
      const button=document.createElement('button');
      button.type='button';button.className='hintToggle';button.textContent='提示';
      head.insertBefore(button,head.querySelector('[data-action=rules]'));
      const status=panel.querySelector('[role=status]'),note=status.textContent;
      function show(){
        button.setAttribute('aria-pressed',String(enabled));
        panel.querySelectorAll('.suggest,.aimAt').forEach(c=>c.classList.remove('suggest','aimAt'));
        status.classList.toggle('advice',enabled);
        if(!enabled){status.textContent=note;return;}
        const cue=advise(match.game);
        if(!cue)return;
        const find=(a,i)=>panel.querySelector('[data-action="'+a+'"]'+(i==null?'':'[data-i="'+i+'"]'));
        const source=find(cue.action,cue.i);
        source?.classList.add('suggest');
        if(cue.target)find(...cue.target)?.classList.add('aimAt');
        if(source?.closest('.hand'))source.scrollIntoView({block:'nearest',inline:'nearest'});
        status.textContent=cue.text;
      }
      button.onclick=e=>{e.stopPropagation();enabled=!enabled;show();};
      show();
    }
    new MutationObserver(refresh).observe(panel,{childList:true});
  };
})(window);
