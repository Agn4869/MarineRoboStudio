// One underlying model for each berth. The selected hull is reparented into
// shipVisual, so boarding never draws a duplicate or reloads its geometry.
(function (root) {
  'use strict';
  const layout = [
    ['launch', 'L1', '高速艇', 1.14], ['ship', 'L2', '母船', 0],
    ['tender', 'L3', '舷外艇', .72], ['sailboat', 'S1', '帆船', 0],
    ['usv175', 'S2', '无人艇 175', 0], ['catamaran', 'S3', '双体艇', 0]
  ];
  const halfPI = Math.PI / 2;
  const clamp = (x, bound) => Math.max(-bound, Math.min(bound, x));
  function create(T, scene, site, specs, cache, field) {
    const group = new T.Group();
    group.name = 'Moored fleet';
    group.visible = false;
    scene.add(group);
    const boats = new Map(), pending = new Map();
    let active, hold = false, skip;
    const canFit = (r, b) => r.length + r.leg < b.length && r.beam < b.beam;
    // The saved home plan is independent of temporary practice-lane swaps.
    // Validate all six slips before moving even one hull.
    function plan(defaults = false) {
      return layout.map(([key, home, name, leg]) => {
        const r = boats.get(key);
        return {key, name, length:r.length+leg, beam:r.beam, berth:defaults ? home : r.home};
      });
    }
    function arrange(slips) {
      if (!Array.isArray(slips) || slips.length !== boats.size || new Set(slips).size !== boats.size) return false;
      const berth = slips.map(id=>site.berths.find(b=>b.id===id));
      const fleet = [...boats.values()];
      if (fleet.some((r,i)=>!berth[i] || !canFit(r,berth[i]))) return false;
      skip=null;
      fleet.forEach((r,i)=>{
        r.home=berth[i].id;
        if (group.visible) place(r,berth[i]);
      });
      if (active) {
        site.berth=active.slip;
        hold=true;
      }
      return true;
    }
    function place(r, b) {
      r.slip = b;
      r.east = b.quay - (b.length + r.leg) / 2;
      r.north = b.y;
      r.heading = -halfPI;
      r.z = r.roll = r.pitch = 0;
    }
    for (const [key, home, name, leg] of layout) {
      const {length, beam} = specs[key].couplerOpts;
      const r = {key, name, home, length, beam, leg, pivot:new T.Group()};
      r.pivot.name = 'Standby ' + key;
      group.add(r.pivot);
      boats.set(key,r);
    }
    function load(key) {
      if (cache.has(key)) return Promise.resolve(cache.get(key));
      if (!pending.has(key)) {
        pending.set(key, specs[key].load().then(entry => {
          cache.set(key,entry);
          return entry;
        }).finally(()=>pending.delete(key)));
      }
      return pending.get(key);
    }
    function enter(enabled) {
      if (enabled === group.visible) return;
      active = skip = null;
      hold = false;
      group.visible = enabled;
      for (const r of boats.values()) {
        r.pivot.visible = false;
        r.pivot.clear();
        if (enabled) place(r,site.berths.find(b=>b.id===r.home));
      }
    }
    function sync() {
      if (!group.visible) return;
      for (const r of boats.values()) {
        const hull = cache.get(r.key)?.group;
        r.pivot.visible = !!hull && r !== active && r !== skip;
        if (r.pivot.visible && hull.parent !== r.pivot) {
          r.pivot.add(hull);
          const entry = cache.get(r.key);
          entry.stow?.();
          entry.setJets?.(0,0);
          entry.setPose?.(0,0,0);
        }
      }
    }
    function stationary(boat, r) {
      for (const k of ['east','north','heading','z','roll','pitch']) boat[k]=r[k];
      boat.u=boat.v=boat.r=boat.vz=boat.vRoll=boat.vPitch=0;
    }
    function select(key, boat) {
      active = boats.get(key);
      if (skip === active) {
        // Restore the normal assignments after an incompatible practice lane.
        for (const r of boats.values()) place(r,site.berths.find(b=>b.id===r.home));
        skip=null;
      }
      site.berth=active.slip;
      hold=true;
      stationary(boat,active);
      sync();
    }
    function stage(b, boat, approach) {
      // A practice approach reserves the requested fairway. Swap like-sized
      // berths, or temporarily clear the one incompatible occupant.
      const other = [...boats.values()].find(r=>r!==active && r.slip===b);
      if (other && b!==active.slip) {
        if (canFit(other,active.slip)) {
          place(other,active.slip);
          skip=null;
        } else skip=other;
      }
      active.slip=b;
      hold=!approach;
      record(boat);
      sync();
    }
    function record(boat) {
      for (const k of ['east','north','heading','z','roll','pitch']) active[k]=boat[k];
    }
    function update(t, boat, release) {
      if (!group.visible || !active) return false;
      if (release) hold=false;
      for (const r of boats.values()) {
        if (r===active && !hold) continue;
        const w=field.sample(r.east,r.north,t);
        const c=Math.cos(halfPI-r.heading), s=Math.sin(halfPI-r.heading);
        // The small survey hulls have only centimetres of freeboard. Average
        // the water at the bow and stern instead of pinning them to a fixed tide.
        const light=r.length<=2;
        if(light){
          const a=.36*r.length;
          const fore=field.sample(r.east+a*c,r.north+a*s,t).z;
          const aft=field.sample(r.east-a*c,r.north-a*s,t).z;
          r.z=.5*w.z+.25*(fore+aft);
          r.pitch=clamp(Math.atan2(aft-fore,2*a),.235);
          r.roll=clamp(.84*(c*w.dzdy-s*w.dzdx),.18);
        }else{
          r.z=clamp(.63*w.z,.19);
          r.pitch=clamp(-.43*(c*w.dzdx+s*w.dzdy),.031);
          r.roll=clamp(.48*(c*w.dzdy-s*w.dzdx),r.key==='sailboat'?.005:.033);
        }
        if (r===active) stationary(boat,r);
        else {
          r.pivot.position.set(r.east,r.north,r.z);
          r.pivot.rotation.set(r.roll,r.pitch,halfPI-r.heading,'ZYX');
        }
      }
      return hold;
    }
    function secure(boat) {
      if (!active || !group.visible) return;
      record(boat);
      stationary(boat,active);
      hold=true;
    }
    function list() {
      if (!group.visible) return [];
      return [...boats.values()].filter(r=>r!==skip && cache.has(r.key)).map(r=>({
        key:r.key, name:r.name, berth:r.slip.id, active:r===active,
        east:r.east,north:r.north,z:r.z,heading:r.heading,roll:r.roll,pitch:r.pitch,
        length:r.length,beam:r.beam,leg:r.leg
      }));
    }
    return {enter, select, stage, load, sync, update, record, list, secure, plan, arrange,
      keys:[...boats.keys()], get held(){return hold;}};
  }
  root.createHarborFleet=create;
})(window);
