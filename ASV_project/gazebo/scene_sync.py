"""Gazebo owns object positions. Persist only confirmed full snapshots."""
import json,math,os,re,subprocess,threading,time
from pathlib import Path

from ship_scene import VESSELS,STARTS,DEPTH,initial
NAME=re.compile(r'(?:Reef|Buoy|Island[ABC]|Ship(?:Yacht|Asv|Sail|Sub|Robot))[0-9]{0,4}|GoalBeacon(?:West|East)')
def valid(p):
    return (isinstance(p,list) and len(p)==2 and
            all(type(n) in (float,int) and -260<=n<=260 for n in p)
            and -170<=p[1]<=250)

def scene_path():
    return Path(os.environ.get('MARINE_SCENE_FILE',Path.home()/'.local/share/marinesim/objects.json'))

def restore():
    file=scene_path()
    if not file.exists():return
    data=json.loads(file.read_text())
    if 'version' not in data:
        from coast import ISLANDS
        obj={**{'Island'+k:list(p[:2]) for k,p in zip('ABC',ISLANDS)},'ShipYacht1':[-170,-34],**data}
        starts=STARTS.copy()
        backup=file.with_suffix('.v1.json')
        if not backup.exists():backup.write_text(json.dumps(data,indent=2))
    elif data['version']==2:
        obj=data['objects'];starts=data['starts']
    else:raise ValueError('Unsupported scene version')
    if (not isinstance(obj,dict) or not all(NAME.fullmatch(k) and valid(p) for k,p in obj.items())
        or 'asv' not in starts or not all(k in VESSELS and valid(v) for k,v in starts.items())):
        raise ValueError(f'Invalid saved scene: {file}')
    root=Path(os.environ['ASV_STATION_DIR'])
    ships={k:v for k,v in obj.items() if k.startswith('Ship')}
    (root/'objects.json').write_text(json.dumps({k:v for k,v in obj.items() if k not in ships}))
    (root/'ships.json').write_text(json.dumps(dict(starts=starts,ships=ships)))

class Scene:
    def enabled(self):
        return {VESSELS[k] for k in self.starts}

    def __init__(self,client,fleet):
        self.fleet=fleet
        self.starts=initial()['starts']
        for name,p in self.starts.items():
            if name!='asv':self.fleet.reset_pose(VESSELS[name],*p)
        self.client=client
        self.lock=threading.Lock()
        self.pipe_lock=threading.Lock()
        self.objects=None
        self.rev=0
        self.pending=None
        self.last=0
        self.saved=False
        self.file=scene_path()
        self.proc=subprocess.Popen([os.environ['MARINE_SYNC']],stdin=subprocess.PIPE,
                                   stdout=subprocess.PIPE,text=True,bufsize=1)
        threading.Thread(target=self.read,daemon=True).start()

    def save(self):
        self.saved=False
        try:
            self.file.parent.mkdir(parents=True,exist_ok=True)
            tmp=self.file.with_suffix('.tmp')
            tmp.write_text(json.dumps(dict(version=2,objects=self.objects,starts=self.starts),sort_keys=True,indent=2))
            tmp.replace(self.file)
            self.saved=True
        except OSError as exc:print('Scene save failed:',exc,flush=True)

    def send(self,topic,obj):
        if self.client.is_connected():
            self.client.publish('marine/scene/'+topic,json.dumps(obj,allow_nan=False))

    def finish(self,result):
        if self.pending:
            self.send('ack',dict(id=self.pending[0],result=result,rev=self.rev,saved=self.saved))
            self.pending=None

    def write(self,line):
        with self.pipe_lock:
            self.proc.stdin.write(line+'\n')
            self.proc.stdin.flush()

    def edit(self,msg):
        with self.lock:
            key=msg.get('id')
            if not isinstance(key,str) or len(key)>80:return
            op=msg.get('op','move')
            name=msg.get('name','')
            xy=msg.get('xy',[0,0])
            if (self.pending or self.objects is None or msg.get('rev')!=self.rev
                or time.monotonic()-self.last>2):
                self.send('ack',dict(id=key,result='conflict',rev=self.rev))
                return
            if op=='save':
                self.save()
                self.send('ack',dict(id=key,result='ok',rev=self.rev,saved=self.saved))
                return
            if not isinstance(name,str):return
            vessel=name in VESSELS
            if ((not vessel and not NAME.fullmatch(name)) or not valid(xy)
                or (name=='asv' and op!='move') or op not in ('move','add','delete')
                or (op=='add')==(name in (self.starts if vessel else self.objects))
                or (op=='add' and len(self.objects)>=96)):
                self.send('ack',dict(id=key,result='invalid',rev=self.rev))
                return
            self.pending=(key,name,None if op=='delete' else xy,time.monotonic())
            if vessel and name!='asv' and op=='move':
                self.fleet.reset_pose(VESSELS[name],*xy)
            z=DEPTH.get(name.rstrip('0123456789'),0)
            yaw=math.radians(20) if name=='asv' else 0
            try:self.write(f'{op} {name} {xy[0]} {xy[1]} {z} {yaw} 0')
            except OSError:self.finish('failed')

    def read(self):
        for line in self.proc.stdout:
            with self.lock:
                parts=line.split()
                if parts[0]=='failed':
                    if self.pending and parts[1]==self.pending[1]:self.finish('failed')
                    continue
                positions={parts[i]:[round(float(parts[i+1]),4),round(float(parts[i+2]),4)]
                           for i in range(1,len(parts),3)}
                objects={k:v for k,v in positions.items() if NAME.fullmatch(k)}
                if not all(valid(p) for p in objects.values()):continue
                self.last=time.monotonic()
                updated=self.objects!=objects
                confirmed=False
                if self.pending:
                    key,name,target,start=self.pending
                    actual=positions.get(name)
                    tol=.12 if name=='asv' else .01
                    confirmed=(target is None and actual is None) or (
                        target is not None and actual is not None and math.dist(target,actual)<tol)
                    if confirmed and name in VESSELS:
                        starts=self.starts.copy()
                        if target is None:starts.pop(name,None)
                        else:
                            starts[name]=target
                            if name!='asv':self.fleet.reset_pose(VESSELS[name],*target)
                        self.starts=starts
                        updated=True
                    elif not confirmed and self.last-start>3:self.finish('timeout')
                if updated:
                    self.rev+=1
                    self.objects=objects
                    self.save()
                    print('Gazebo scene',self.rev,objects,'starts',self.starts,flush=True)
                self.send('snapshot',dict(objects=objects,starts=self.starts,rev=self.rev,saved=self.saved))
                if confirmed:self.finish('ok')

if __name__=='__main__':restore()
