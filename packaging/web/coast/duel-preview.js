// The opponent's field is public. No prediction, draws or hidden cards.
(function(global){
  'use strict';
  const bindings=new WeakMap();
  const selector='.specimen:is([data-action=play],[data-action=pick],[data-action=strike])';

  function status(g,c,action,i){
    if(action==='play'){
      if(g.healing&&g.healIndex===i)return '已选择，点己方目标治疗';
      if(c.cost>g.me.energy)return '还缺 '+(c.cost-g.me.energy)+' 点潮能';
      if(!c.spell&&g.me.field.length>=3)return '己方场上已满';
      return '当前潮能 '+g.me.energy+' · 费用 '+c.cost;
    }
    if(action==='strike'){
      const guard=g.bot.field.some(unit=>unit.taunt);
      const target=c.taunt?'嘲讽 · 须优先攻击':guard?'受嘲讽随从保护':g.selected>=0?'可选为攻击目标':'在场';
      return c.stunned?'冰封 · 下回合无法攻击'+(c.taunt?' · 嘲讽':''):target;
    }
    if(c.stunned)return '冰封 · 本回合无法攻击';
    if(!c.ready)return '休息 · 本回合无法攻击';
    if(c.rushOnly)return '突袭 · 只能攻击随从';
    return g.selected===i?'已选中 · 请选择攻击目标':'本回合可攻击';
  }

  function position(panel,button,tip){
    const box=panel.getBoundingClientRect(),anchor=button.getBoundingClientRect();
    const w=panel.clientWidth,h=panel.clientHeight;
    const x=anchor.left-box.left-panel.clientLeft,y=anchor.top-box.top-panel.clientTop;
    const tw=tip.offsetWidth,th=tip.offsetHeight,gap=15;
    const right=x+anchor.width+gap,left=x-tw-gap;
    let tx=x+(anchor.width-tw)/2,ty=y+(anchor.height-th)/2;
    // Keep the hovered card visible. Portrait screens use the opposite row.
    if(left>=8&&x+anchor.width/2<w/2)tx=left;
    else if(right+tw+8<=w)tx=right;
    else if(left>=8)tx=left;
    else ty=y+anchor.height/2<h/2?y+anchor.height+gap:y-th-gap;
    tip.style.left=Math.max(8,Math.min(tx,w-tw-8))+'px';
    tip.style.top=Math.max(8,Math.min(ty,h-th-8))+'px';
  }

  global.bindDuelPreview=function(panel,getGame){
    bindings.get(panel)?.();
    const controller=new AbortController();
    const on=(node,type,listener,capture=false)=>node.addEventListener(type,listener,{signal:controller.signal,capture});
    const tip=document.createElement('aside');
    tip.className='duelPreview';
    tip.id=panel.id+'Preview';
    tip.setAttribute('role','tooltip');
    let source,timer,touch,suppress,focusMode=false;
    function close(){
      clearTimeout(timer);
      if(source?.getAttribute('aria-describedby')===tip.id)source.removeAttribute('aria-describedby');
      tip.remove();
      source=touch=null;
      focusMode=false;
    }
    const active=()=>panel.open&&panel.matches('.arena:not(.dragging,.aiming)')&&!panel.querySelector('.verdict');
    function show(){
      if(!source||!panel.contains(source)||!active())return close();
      const game=getGame();
      if(!game||game.over)return close();
      const action=source.dataset.action,i=Number(source.dataset.i);
      const c=(action==='strike'?game.bot.field:action==='pick'?game.me.field:game.me.hand)[i];
      if(!c)return close();
      tip.dataset.side=action;
      tip.innerHTML='<div class="peekArt" aria-hidden="true">'+global.seaCardArt(c.id)+'</div>'+
        '<div class="peekText"><div class="peekOwner"></div><b class="peekName"></b>'+
        '<div class="peekNumbers"><span>潮能 <b>'+c.cost+'</b></span>'+
        (c.spell?'法术':'<span>攻击 <b>'+c.attack+'</b></span><span>生命 <b>'+c.health+'/'+c.maxHealth+'</b></span>')+
        '</div><p></p><div class="peekState"></div></div>';
      const text=(selector,value)=>{tip.querySelector(selector).textContent=value;};
      text('.peekOwner',({strike:'敌方随从',pick:'我方随从',play:'我的手牌'})[action]+' · '+c.rarity);
      text('.peekName',c.name);
      text('p',c.effect.replace(/^法术 · /,''));
      text('.peekState',status(game,c,action,i));
      panel.append(tip);
      position(panel,source,tip);
      source.setAttribute('aria-describedby',tip.id);
      if(touch)suppress=source;
    }
    on(panel,'pointerover',e=>{
      const card=e.target.closest(selector);
      if(!card||card===source||e.pointerType!=='mouse'||e.buttons||!active())return;
      close();source=card;timer=setTimeout(show,155);
    });
    on(panel,'pointerout',e=>{
      if(!focusMode&&!touch&&source?.contains(e.target)&&!source.contains(e.relatedTarget))close();
    });
    on(panel,'focusin',e=>{
      const card=e.target.closest(selector);
      if(!card||touch||!card.matches(':focus-visible'))return;
      close();source=card;focusMode=true;show();
    });
    on(panel,'focusout',e=>{if(focusMode&&source===e.target)close();});
    on(panel,'pointerdown',e=>{
      close();suppress=null;
      const card=e.target.closest(selector);
      if(!card||e.pointerType!=='touch'||!e.isPrimary||!active())return;
      source=card;
      touch={id:e.pointerId,x:e.clientX,y:e.clientY};
      timer=setTimeout(show,430);
    },true);
    on(panel,'pointermove',e=>{
      if(touch?.id===e.pointerId&&Math.hypot(e.clientX-touch.x,e.clientY-touch.y)>=6)close();
    },true);
    on(panel,'contextmenu',e=>{if(touch&&source?.contains(e.target))e.preventDefault();});
    on(panel,'pointerup',e=>{if(touch?.id===e.pointerId)close();},true);
    // A long hold ends with a synthetic click on many touchscreen browsers.
    // Eat only that click. The next pointerdown always starts a fresh gesture.
    on(panel,'click',e=>{
      if(suppress?.contains(e.target)&&e.detail){
        e.preventDefault();e.stopImmediatePropagation();
      }
      suppress=null;
    },true);
    on(global,'keydown',e=>{
      if(e.key==='Escape'&&tip.isConnected){
        e.preventDefault();e.stopImmediatePropagation();close();
      }
    },true);
    function reset(){close();suppress=null;}
    on(panel,'pointercancel',reset);
    on(panel,'close',reset);
    on(global,'blur',reset);
    on(global,'resize',close);
    on(panel,'scroll',close,true);
    const observer=new MutationObserver(()=>{
      if(source&&(!panel.contains(source)||!active()))close();
      if(suppress&&!panel.contains(suppress))suppress=null;
    });
    observer.observe(panel,{childList:true,attributeFilter:['open','class']});
    function dispose(){
      observer.disconnect();controller.abort();reset();bindings.delete(panel);
    }
    bindings.set(panel,dispose);
    return dispose;
  };
})(window);
