"""Reef translation in ENU metres. Only Gazebo feedback commits an edit."""
import json,math,os,subprocess,threading,time

class Scene:
    def __init__(self,client):
        self.client=client
        self.lock=threading.Lock()
        self.xy=None
        self.rev=0
        self.pending=None
        self.last=0
        self.proc=subprocess.Popen([os.environ['MARINE_SYNC']],stdin=subprocess.PIPE,
                                   stdout=subprocess.PIPE,text=True,bufsize=1)
        threading.Thread(target=self.read,daemon=True).start()

    def send(self,topic,obj):
        if self.client.is_connected():
            self.client.publish('marine/scene/'+topic,json.dumps(obj,allow_nan=False))

    def finish(self,result):
        if self.pending:
            self.send('ack',dict(id=self.pending[0],result=result,rev=self.rev))
            self.pending=None

    def edit(self,msg):
        with self.lock:
            key=msg.get('id')
            if not isinstance(key,str) or len(key)>80:return
            p=msg.get('xy')
            if (msg.get('name')!='Reef' or not isinstance(p,list) or len(p)!=2
                or not all(type(x) in (int,float) and -260<=x<=260 for x in p)
                or not -170<=p[1]<=250):return
            if (self.pending or self.xy is None or msg.get('rev')!=self.rev
                or time.monotonic()-self.last>2):
                self.send('ack',dict(id=key,result='conflict',rev=self.rev))
                return
            self.pending=(key,p,time.monotonic())
            try:
                self.proc.stdin.write(f'{p[0]} {p[1]}\n')
                self.proc.stdin.flush()
            except OSError:self.finish('failed')

    def read(self):
        for line in self.proc.stdout:
            with self.lock:
                if line.strip()=='failed':
                    self.finish('failed')
                    continue
                xy=list(map(float,line.split()[1:]))
                self.last=time.monotonic()
                if not self.xy or math.dist(self.xy,xy)>.001:
                    self.rev+=1
                    self.xy=xy
                    print('Confirmed Gazebo Reef',self.rev,xy,flush=True)
                self.send('snapshot',dict(name='Reef',xy=self.xy,rev=self.rev))
                if self.pending:
                    if math.dist(xy,self.pending[1])<.01:self.finish('ok')
                    elif self.last-self.pending[2]>2:self.finish('timeout')

