'use strict';
const {test} = require('node:test');
const assert = require('node:assert/strict');
global.window = global;
const T = require('../packaging/web/three.min.js');
require('../packaging/web/wave_dynamics.js');
require('../packaging/web/marine_env.js');
require('../packaging/web/sensor_suite.js');
require('../packaging/web/coast/survey-dynamics.js');
require('../packaging/web/coast/navigation-guard.js');

// L1–L3, S1–S3. Hull length, beam, mass and the stern gear outside the hull.
const fleet = [
  ['launch',10.8,3.24,6500,1.14], ['ship',9,2.6,420,0], ['tender',6.5,2.2,1650,.72],
  ['sailboat',5,1.6,280,0], ['usv175',1.75,.47,30.51,0], ['catamaran',2,1.08,55,0]
];

function fixture(index, reverse = false) {
  const [name, length, beam, mass, extra] = fleet[index];
  const quay = 17.88, land = 18.16;
  const fingers = [-24.77,-30.33,-35.89,-41.45,-44.71,-47.97,-51.23].map((y,i) =>
    ({y,tip:i<4?5.48:12.68,land,width:1.56}));
  const berth = {
    id: (index<3?'L':'S') + (index%3+1), quay, tip:fingers[index+1].tip,
    y:(fingers[index].y+fingers[index+1].y)*.5, beam:index<3?4:1.7, length:index<3?12.4:5.2
  };
  const footprints = fingers.map(f=>({x:(land+f.tip)/2,y:f.y,w:(land-f.tip)/2,d:f.width/2}));
  footprints.push({x:(quay+22)/2,y:-38,w:(22-quay)/2,d:15}, {x:-44,y:-56,w:10.5,d:7.26});
  const station = {piles:[],footprints,berth,berths:[berth],fingers};
  const env = {
    reefs:[{x:-33,y:-11,r:3.5,topZ:1.1}], islands:[], buoys:[{x:8,y:-10}], station,
    seabedZ:()=>-10, harborMode:true, patrolIdx:0, patrolLoop:[[20,-18],[32,6]]
  };
  const Boat = name==='sailboat' ? WaveDynamics.SailboatWaveCoupler : WaveDynamics.VesselWaveCoupler;
  const boat = new Boat({
    length,beam,mass,east:quay-berth.length/2+(reverse?.5:-.5)*extra,
    north:berth.y,heading:reverse?Math.PI/2:-Math.PI/2,u:0
  });
  const guard = new NavigationGuard(env,new SensorSuite(new T.Scene(),T,env));
  return {env,boat,guard,berth,extra};
}

test('glancing contact preserves displacement and speed along a finger in either gear', () => {
  const {env,guard} = fixture(4);
  env.station.footprints = [{x:10,y:-39,w:6,d:.5}];
  for (const u of [-2,2]) {
    const prev = {east:10,north:-38.11,heading:-Math.PI/2,u,v:-.3,r:0,length:2,beam:.6,z:0};
    const b = {...prev,east:10-u/30,north:-38.21}, pose = {};
    assert.ok(guard.constrain(b,pose,prev,false,0,1));
    assert.ok(Math.abs(b.east-10+u/30)<1e-8 && Math.abs(b.u-u)<1e-8);
    assert.ok(b.v>=0 && b.v<=.04 && guard.clearance(b,false)>=0);
    assert.equal(pose.east,b.east);
    assert.equal(pose.north,b.north);
    assert.ok(guard.fenderUntil>1 && guard.bumpUntil<1);
    const away = {...b,north:b.north+.1};
    assert.equal(guard.constrain(away,{},b,false,0,2),false);
  }
});

test('a buoy in the departure lane still blocks the route and triggers radar braking', () => {
  for (const reverse of [true,false]) {
    const {boat,env,guard,berth} = fixture(5,reverse);
    assert.equal(guard.berthExit(boat).reverse,reverse);
    env.buoys.push({x:boat.east-1.95,y:boat.north});
    assert.equal(guard.berthExit(boat),null);
    guard.scan(boat,false,0,0,0,null,berth);
    assert.ok(guard.alert?.urgent);
    const cmd = {force:reverse?-6:12,rudder:.1};
    guard.advise(boat,cmd,true,0);
    assert.equal(cmd.force,0);
    assert.equal(cmd.rudder,0);
  }
});

for (const [i,[name]] of fleet.entries()) for (const reverse of [false,true]) {
  test(name + ' ' + (reverse?'stern':'bow') + ' first clears the slip and reaches the first harbor waypoint', () => {
    const {env,boat,guard,berth,extra} = fixture(i,reverse);
    const waves = new WaveDynamics.WaveField({hs:.55,tp:4.5,dirDeg:30});
    const exit = guard.berthExit(boat,extra);
    assert.ok(exit && exit.gate[0]<0 && exit.gate[1]===berth.y);
    let cleared = false;
    for(let i=0;i<90*30 && !env.patrolIdx;i++) {
      const t = i/30;
      const cmd = MarineEnvironment.prototype.computeAutopilot.call(env,'auto',boat,false,extra);
      if (cmd.departure) assert.ok(!cleared,'returned to departure after leaving the slip');
      else {
        if (!cleared) assert.ok(boat.east+boat.length/2+(reverse?0:extra)<berth.tip);
        cleared = true;
      }
      cmd.allowAstern = name!=='sailboat';
      cmd.windSpeed = cmd.departure||cmd.motoring ? 0 : 7.5;
      guard.scan(boat,false,t,extra,cmd.rudder,null,cmd.departure);
      guard.advise(boat,cmd,true,t);
      const prev = {...boat};
      const pose = boat.step(waves,t,1/30,cmd);
      guard.constrain(boat,pose,prev,false,extra,t);
      assert.ok(guard.clearance(boat,false,extra)>=-1e-6,'penetrated the pier');
      assert.ok(guard.bumpUntil<t,'hard stop in a clear lane');
    }
    assert.equal(env.patrolIdx,1);
  });
}

require('../packaging/web/coast/shore-walk.js');
function beach() {
  const {env,guard} = fixture(4);
  // Model a sand spit rising at 1:2 beyond the collision ellipse.
  Object.assign(env, {
    islands:[], reefs:[], buoys:[], shoreScans:{children:[]}, islandSurfaces:[],
    seabedZ:(x,y)=>Math.min(.6,(y-10)*.5)
  });
  env.station.cargo=[];
  const shore = createShoreWalk({T,env,site:env.station});
  env.shoreHeight=shore.ground;
  const boat={key:'usv175',east:0,north:8.4,z:0,length:1.75,beam:.47,draft:.224,
              heading:0,u:1,v:0,r:0,leg:0};
  return {boat,guard,shore};
}

test('the shoal alert and the draft limit detect sand beyond the island ellipse', ()=>{
  const {boat,guard} = beach();
  guard.scan(boat,false,0);
  assert.ok(guard.alert.shoal && guard.alert.urgent);
  const before=guard.clearance(boat,false);
  assert.ok(before>.07);
  const step={...boat,north:8.65};
  const pose={};
  assert.ok(guard.constrain(step,pose,boat,false,0,.03));
  assert.equal(pose.north,boat.north);
  assert.equal(step.u,0);
  assert.equal(guard.clearance(boat,true),guard.clearance(step,true));
});

test('the captain lands on sand or swims in open water, always clear of the hull', ()=>{
  const {boat,shore} = beach();
  const landing=shore.overSide(boat,[boat]);
  assert.ok(!landing.wet && landing.y>boat.north+boat.length/2);
  assert.equal(landing.z,shore.surface(landing.x,landing.y));
  boat.north=0;
  const swim=shore.overSide(boat,[boat]);
  assert.ok(swim.wet);
  assert.ok(Math.abs(swim.x)>boat.beam/2+.3 || Math.abs(swim.y)>boat.length/2+.3);
});
