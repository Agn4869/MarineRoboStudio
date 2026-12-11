"""AgnSim v1, single-authority simulation for the private lab."""
import json, math, os, secrets, time
from pathlib import Path

from motion import Craft
from native_motion import FleetMotion

BASE = 'agnsim/v1/lab/'
START = {'asv':(-80,-70,0), 'sail':(118,55,0), 'sub':(-47,-92,3),'blue':(-55,-85,4),'work':(-62,-90,5),'drone':(-70,-57,8), 'uvdms':(-76,-84,6)}
SLOT = {'asv':0,'sail':2,'sub':1,'uvdms':1,'blue':1,'work':1,'drone':1}
STORE = Path(os.getenv('STATE_DIRECTORY','.')) / 'fleet.json'


def number(x, lo, hi):
    if type(x) not in (int,float) or not lo <= x <= hi:
        raise ValueError('range')
    return x


class Vessel:
    def __init__(self, name, settings):
        self.name=name
        self.skin=settings.get('skin','survey')
        self.source=settings.get('source','web')
        self.enabled=settings.get('enabled',True)
        self.slot=SLOT[name]
        self.reset()

    def reset(self):
        x,y,self.target=START[self.name]
        self.boat=Craft(self.name,x,y,math.radians(20) if self.name=='asv' else 0)
        group=[Craft('unused',0,0) for _ in range(3)]
        group[self.slot]=self.boat
        self.model=FleetMotion(group)
        self.grip=.65
        if self.name in ('blue','work','drone'):
            speed={'blue':1.5,'work':1.3,'drone':6}[self.name]
            self.model._limits=(self.model._limits[0],(speed,1.1,.65,1.0,35.),self.model._limits[2])
        self.model.depth=self.target
        self.brake('reset')

    def brake(self, reason):
        b=self.boat
        b.mode='stop'
        b.power=b.rudder=b.speed=0
        b.route=[]
        b.index=0
        self.model._yaw_rate[self.slot]=self.model._vertical_speed=self.model.pitch=0
        self.target=self.model.depth
        self.epoch=secrets.token_hex(8)
        self.seq=-1
        self.expires=0
        self.reason=reason

    def command(self, channel, d):
        if d['v']!=1 or d['epoch']!=self.epoch:raise ValueError('stale')
        op=d['op']
        if channel=='admin':
            if op=='reset':self.reset()
            elif op=='stop':self.brake('stop')
            elif op=='skin' and self.name=='sub' and d['skin'] in ('survey','classic'):
                self.skin=d['skin']
            elif op=='configure':
                if type(d['enabled'])!=bool or d['source'] not in ('web','route','external'):raise ValueError('config')
                self.brake('switch')
                self.enabled,self.source=d['enabled'],d['source']
            else:raise ValueError('op')
            return
        if not self.enabled:raise ValueError('disabled')
        if channel!=('external' if self.source=='external' else 'web'):raise ValueError('source')
        seq=number(d['seq'],0,2**53-1)
        if type(seq)!=int or seq<=self.seq:raise ValueError('sequence')
        if op=='grip' and self.name=='work':
            self.grip=number(d['grip'],0,1)
            self.seq=seq
            return
        if op=='stop':
            self.brake('stop')
            return
        mode='auto' if self.source=='route' else 'manual'
        vertical='altitude' if self.name=='drone' else 'depth'
        if op==vertical and self.slot==1:
            self.target=number(d[vertical],.55,15)
            self.seq=seq
            self.expires=time.monotonic()+1.8
            return
        if op!=mode:raise ValueError('mode')
        b=self.boat
        target=number(d.get(vertical,self.target),.55,15) if self.slot==1 else 0
        if mode=='auto':
            route=d['route']
            if not isinstance(route,list) or not 1<=len(route)<=128:raise ValueError('route')
            points=[(number(x,-500,500),number(y,-500,500)) for x,y in route]
            if b.route!=points:b.route,b.index=points,0
            if b.index==len(points):
                self.seq=seq
                return
        else:
            power=number(d['throttle'],0,1)
            helm=number(d['rudder'],-1,1)
            b.power,b.rudder=power,helm
        self.target=target
        self.seq=seq
        self.reason=''
        b.mode=mode
        self.expires=time.monotonic()+1.8

    def tick(self,dt,now):
        if self.expires and now>=self.expires:self.brake('timeout')
        if self.enabled:self.model.step(dt,self.target)
        if self.boat.route and self.boat.index==len(self.boat.route):
            self.expires=0

    def state(self,sim):
        b=self.boat
        depth=self.model.depth if self.slot==1 else 0
        air=self.name=='drone'
        return dict(v=1,vehicle=self.name,skin=self.skin if self.name=='sub' else self.name,sim=round(sim,3),enabled=self.enabled,source=self.source,
                    epoch=self.epoch,seq=self.seq,reason=self.reason,mode=b.mode,east=b.x,north=b.y,
                    heading=(90-math.degrees(b.yaw))%360,speed=b.speed,target=self.target,
                    **({'altitude':depth} if air else {'depth':depth}),
                    **({'grip':self.grip} if self.name=='work' else {}),
                    route_index=b.index,complete=bool(b.route and b.index==len(b.route)),
                    pose=[b.x,b.y,depth if air else -depth,b.yaw,b.speed*.025 if air else self.model.pitch if self.slot==1 else 0])


def main():
    import paho.mqtt.client as mqtt
    settings=json.loads(STORE.read_text()) if STORE.exists() else {}
    fleet={k:Vessel(k,settings.get(k,{})) for k in START}
    client=mqtt.Client(mqtt.CallbackAPIVersion.VERSION2,client_id='engine-'+secrets.token_hex(12))
    client.username_pw_set('engine',(Path(os.environ['CREDENTIALS_DIRECTORY'])/'engine').read_text().strip())
    def send(topic,data):
        client.publish(BASE+topic,json.dumps(data,separators=(',',':')))
    def connected(c,*args):
        c.subscribe(BASE+'+/cmd/+',qos=1)
    def receive(c,user,msg):
        name,_,channel=msg.topic[len(BASE):].split('/')
        if name not in fleet or msg.retain:return
        ticket=''
        try:
            d=json.loads(msg.payload)
            ticket=str(d.get('id',''))[:48]
            fleet[name].command(channel,d)
            if channel=='admin' and d['op'] in ('configure','skin'):
                tmp=STORE.with_suffix('.tmp')
                tmp.write_text(json.dumps({k:dict(enabled=b.enabled,source=b.source,skin=b.skin) for k,b in fleet.items()}))
                tmp.replace(STORE)
            result='ok'
        except (ValueError,KeyError,TypeError,AttributeError,RecursionError,OverflowError):
            result='rejected'
        if ticket or result!='ok':send(name+'/ack',dict(v=1,id=ticket,result=result))
    client.on_connect=connected
    client.on_message=receive
    client.connect('127.0.0.1',19084,30)
    start=last=time.monotonic()
    publish=scan=0
    while True:
        if client.loop(timeout=.035)!=mqtt.MQTT_ERR_SUCCESS:raise SystemExit(1)
        now=time.monotonic()
        for boat in fleet.values():boat.tick(min(.15,now-last),now)
        last=now
        if now>=publish:
            publish=now+.18
            for name,boat in fleet.items():send(name+'/state',boat.state(now-start))
        if now>=scan and fleet['asv'].enabled:
            scan=now+.45
            b=fleet['asv'].boat
            points=[]
            for x,y,r in [(-41,-48,7),(10,24,3),(60,24,3),(-183,-21,1),(-168,-18,1),(-153,-16,1),(-138,-15,1),(150,-84,1),(150,-69,1),(150,-54,1)]:
                for i in range(48):
                    u,v=math.cos(i*math.pi/24),math.sin(i*math.pi/24)
                    if (b.x-x)*u+(b.y-y)*v>r and math.hypot(b.x-x-r*u,b.y-y-r*v)<100:
                        points.append([round(x+r*u,2),round(y+r*v,2)])
            send('asv/sensor/lidar',dict(v=1,sim=now-start,frame='ENU',xy=points,count=len(points),simulated=True))


if __name__=='__main__':main()

