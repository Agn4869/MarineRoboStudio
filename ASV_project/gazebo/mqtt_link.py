"""Local simulation only. The ROS executor handles incoming commands."""
import json, math, os, time
import paho.mqtt.client as mqtt
from sensor_msgs.msg import PointCloud2
from sensor_msgs_py.point_cloud2 import read_points_numpy
from rclpy.qos import qos_profile_sensor_data

class Link:
    def __init__(self,node,station):
        self.station=station
        self.latest=None
        self.next_scan=0
        self.client=c=mqtt.Client()
        c.username_pw_set('marine',os.environ['MARINE_KEY'])
        from scene_sync import Scene
        from web_fleet import WebFleet
        self.fleet=WebFleet()
        self.sent={}
        self.scene=Scene(c,self.fleet)
        def connected(client,*args):
            client.subscribe([('marine/asv/cmd',0),('marine/scene/pose',0)])
        c.on_connect=connected
        c.on_message=self.message
        c.connect('127.0.0.1',21883,10)
        c.loop_start()
        node.create_subscription(PointCloud2,'/asv/points',self.scan,qos_profile_sensor_data)

    def message(self,client,userdata,msg):
        if msg.retain or len(msg.payload)>4096:return
        try:
            d=json.loads(msg.payload)
            if msg.topic=='marine/scene/pose':
                if isinstance(d,dict):self.scene.edit(d)
                return
            if not isinstance(d,dict) or d.get('mode') not in ('stop','auto','manual'):return
            def valid(v,m):return type(v) in (int,float) and -m<=v<=m
            if d['mode']=='manual' and not all(valid(d.get(k),1) for k in ('power','helm')):return
            if d['mode']=='auto':
                route=d.get('route')
                if not isinstance(route,list) or not 1<=len(route)<=32:return
                if not all(isinstance(p,list) and len(p)==2 and all(valid(x,400) for x in p) for p in route):return
            if d.get('vehicle','asv')!='asv':
                if d['vehicle'] in self.scene.enabled():
                    self.fleet.command(d)
                return
            self.latest=(time.monotonic(),d)
        except (ValueError,RecursionError):return

    def poll(self):
        s=self.station
        latest=self.latest
        if latest is None or time.monotonic()-latest[0]>2 or not self.client.is_connected():
            s.mode,s.force,s.rudder='stop',-60.,0.
            return
        if latest is getattr(self,'last',None):return
        self.last=latest
        d=latest[1];s.seq+=1
        s.mode=d['mode']
        s.force,s.rudder=-60.,0.
        if s.mode=='auto':s.route=tuple(map(tuple,d['route']))
        if s.mode=='manual':s.force,s.rudder=60*d['power'],math.radians(30)*d['helm']

    def scan(self,msg):
        now=time.monotonic()
        if now<self.next_scan:return
        self.next_scan=now+.2
        pts=read_points_numpy(msg,field_names=['x','y','z'],skip_nans=True)
        self.publish('points',dict(count=len(pts),xy=pts[::max(1,math.ceil(len(pts)/600)),:2].round(2).tolist()))

    def publish(self,key,data):
        if key=='state':
            enabled=self.scene.enabled()
            data['fleet']={k:v for k,v in self.fleet.update(data['sim']).items() if k in enabled}
            for vessel,name in [('sub','surfaced_submarine'),('sail','sailboat'),('uvdms','uvdms')]:
                if vessel not in data['fleet']:
                    self.sent.pop(name,None)
                    continue
                pose=data['fleet'][vessel]['pose']
                line='move '+name+' '+' '.join(f'{v:.6f}' for v in pose)
                if self.sent.get(name)!=line:
                    self.scene.write(line)
                    self.sent[name]=line
        if self.client.is_connected():
            self.client.publish('marine/asv/'+key,json.dumps(data,allow_nan=False,separators=(',',':')))

