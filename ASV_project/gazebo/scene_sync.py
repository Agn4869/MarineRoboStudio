"""Gazebo owns object positions. Persist only confirmed full snapshots."""
import json,math,os,re,subprocess,threading,time
from pathlib import Path

NAME=re.compile(r'(?:Reef|Buoy)[0-9]{0,4}|GoalBeacon(?:West|East)')
def valid(p):
    return (isinstance(p,list) and len(p)==2 and
            all(type(n) in (float,int) and -260<=n<=260 for n in p)
            and -170<=p[1]<=250)

def scene_path():
    return Path(os.environ.get('MARINE_SCENE_FILE',Path.home()/'.local/share/marinesim/objects.json'))

def restore():
    file=scene_path()
    if not file.exists():return
    obj=json.loads(file.read_text())
    if not isinstance(obj,dict) or not all(NAME.fullmatch(k) and valid(p) for k,p in obj.items()):
        raise ValueError(f'Invalid saved scene: {file}')
    (Path(os.environ['ASV_STATION_DIR'])/'objects.json').write_text(json.dumps(obj))

class Scene:
    def __init__(self,client):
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
            tmp.write_text(json.dumps(self.objects,sort_keys=True,indent=2))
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
            if (not isinstance(name,str) or not NAME.fullmatch(name) or not valid(xy)
                or op not in ('move','add','delete') or (op=='add')==(name in self.objects)
                or (op=='add' and len(self.objects)>=96)):
                self.send('ack',dict(id=key,result='invalid',rev=self.rev))
                return
            self.pending=(key,name,None if op=='delete' else xy,time.monotonic())
            try:self.write(f'{op} {name} {xy[0]} {xy[1]} 0 0 0')
            except OSError:self.finish('failed')

    def read(self):
        for line in self.proc.stdout:
            with self.lock:
                parts=line.split()
                if parts[0]=='failed':
                    if self.pending and parts[1]==self.pending[1]:self.finish('failed')
                    continue
                objects={parts[i]:[round(float(parts[i+1]),4),round(float(parts[i+2]),4)]
                         for i in range(1,len(parts),3) if NAME.fullmatch(parts[i])}
                if not all(valid(p) for p in objects.values()):continue
                self.last=time.monotonic()
                if self.objects!=objects:
                    self.rev+=1
                    self.objects=objects
                    self.save()
                    print('Gazebo scene',self.rev,objects,flush=True)
                self.send('snapshot',dict(objects=objects,rev=self.rev,saved=self.saved))
                if self.pending:
                    key,name,target,start=self.pending
                    actual=objects.get(name)
                    if (target is None and actual is None) or (
                        target and actual and math.dist(target,actual)<.01):
                        self.finish('ok')
                    elif self.last-start>3:self.finish('timeout')

if __name__=='__main__':restore()

