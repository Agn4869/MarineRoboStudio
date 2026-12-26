// Discovery ownership lives in the regular card book. No second claim ledger.
(function(global){
  'use strict';
  // Title, clue, actual source, flavour text
  const info={
    summit:['风之上','往高处走，直到栏杆外只剩海。','登上灯塔外廊或风机平台','海风从栏杆间穿过，地平线终于围成了一个圆。'],
    spyglass:['千里之外','守塔人的书架上，有一双借来的眼睛。','在守塔人小屋用望远镜观海','铜镜筒上有两道浅痕，恰好框住回港的船。'],
    dream:['枕边潮声','试着把一个傍晚留在小屋里。','在小屋的床上睡过昼夜交替','睁眼时潮水已退，枕边留着一枚带盐的贝壳。'],
    skipper:['掌舵出港','让自己的船尾留下一段白浪。','手动操舵，航行 5 米','第一次离岸，舵轮上的刻痕正对北方。'],
    sandmark:['潮间留字','退潮后的沙地，是一张空白的信纸。','在沙滩写字或画出一笔','海水抹去了笔迹，远方却有人读到了它。'],
    watch:['守夜人','留在观察室，让一段航迹从眼前经过。','在观察室观看实时画面 5 秒','屏幕上有一颗光点，每晚准时靠岸。'],
    slipper:['失物招领','鱼钩偶尔也会替人找鞋。','在绿灯旁钓起并收下拖鞋','海流只送回了左脚那只，鞋底还粘着碎贝壳。'],
    bottle:['给拾信人','有人把一封信交给了海流。','在绿灯旁钓起并收下漂流瓶','瓶塞打开的那一刻，纸上浮现出明天的潮汐。']
  };
  const places=[
    ['hongkong','香港天星码头','维多利亚港','天星小轮 · 钟楼 · 候船廊'],
    ['rothesay','布特岛外港','苏格兰','渔港 · 轮渡 · 维多利亚街'],
    ['yujiahu','喻家湖','武汉','森林绿道 · 书店庭院 · 马鞍山麓'],
    ['zuiwan','醉晚亭','华中科技大学','石荷叶 · 白栏曲桥 · 双鹤']
  ];
  function tracker(ctx,book,notify){
    let scope=0,desk=0,last=null,distance=0;
    function earn(id){
      if(!info[id]||id==='slipper'||id==='bottle'||book.hasDiscovery(id))return;
      const c=book.discover(id);
      if(c)notify(c);
    }
    function tick(dt,blocked=false){
      if(blocked||ctx.isPaused()){last=null;return;}
      dt=Math.min(.25,Math.max(0,dt));
      const observing=ctx.room?.visible&&ctx.room.atDesk;
      desk=observing?desk+dt:0;
      if(desk>=5)earn('watch');
      if(!ctx.env.harborMode){scope=distance=0;last=null;return;}
      const light=ctx.shore?.light;
      if(ctx.trips?.onDeck||light?.zone==='balcony')earn('summit');
      const visit=light?.visit;
      scope=visit?.looking?scope+dt:0;
      if(scope>=1.5)earn('spyglass');
      if(visit?.rested)earn('dream');
      if(!ctx.captain?.driving||book.hasDiscovery('skipper')){
        distance=0;last=null;return;
      }
      const {boat}=ctx.current();
      if(last&&last.boat===boat){
        const step=Math.hypot(boat.east-last.x,boat.north-last.y);
        // Exclude relocations, berth resets and idle drift.
        if(step>Math.max(.8,dt*Math.min(25,Math.abs(boat.u)*1.6+1)))distance=0;
        else if(Math.abs(boat.u)>.25)distance+=step;
      }else if(last)distance=0;
      last={boat,x:boat.east,y:boat.north};
      if(distance>=5)earn('skipper');
    }
    return {tick,earn};
  }
  global.seaDiscoveries={info,places,tracker};
})(typeof window==='undefined'?globalThis:window);
