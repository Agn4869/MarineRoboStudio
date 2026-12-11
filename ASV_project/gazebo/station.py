"""Local Gazebo station. No external network or vehicle endpoints."""
import json,math,os,subprocess,sys,threading,time
from pathlib import Path
from PyQt5 import QtWidgets as W, QtCore as C, QtGui as G
from golden_protocol import mavlink as mav
from fleet_ui import layout,STYLE
from motion import Craft
from coast import SAILBOAT,SUBMARINE,HARBOR

FROZEN=getattr(sys,'frozen',False)
HERE=Path(sys.executable).resolve().parent/'ASV_project'/'gazebo' if FROZEN else Path(__file__).resolve().parent
os.chdir(HERE)

class View(W.QLabel):
    def mousePressEvent(self,e):
        self.prev=e.pos()
    def mouseMoveEvent(self,e):
        if not hasattr(self,'prev'):return
        delta=e.pos()-self.prev
        self.prev=e.pos()
        s=self.window()
        dx,dy=delta.x(),delta.y()
        if e.buttons() & C.Qt.LeftButton:
            s.yaw-=dx*.005
            s.pitch=max(-1.38,min(1.48,s.pitch+dy*.005))
        else:
            s.dx+=-math.sin(s.yaw)*dx*s.distance/700
            s.dy+=math.cos(s.yaw)*dx*s.distance/700
            s.dz+=dy*s.distance/700
    def wheelEvent(self,e):
        s=self.window()
        s.distance=max(.7,min(620,s.distance*1.14**(-e.angleDelta().y()/120)))

class Station(W.QMainWindow):
    def __init__(self):
        super().__init__()
        records=Path(os.environ['LOCALAPPDATA'])/'MarineSIM'/'Runs' if FROZEN else HERE.parent/'results'
        self.root=records/time.strftime('station-%Y%m%d-%H%M%S-{}'.format(os.getpid()))
        self.root.mkdir(parents=True)
        self.mav=mav.MAVLink(None)
        self.mode='stop'; self.power=self.rudder=self.seq=0
        self.depth=self.target=.55
        self.actual=None
        self.data={};self.frame=None;self.last_frame=None;self.last_sim=None
        self.last_send=self.last_seen=0
        self.course=json.loads((HERE/'course.json').read_text(encoding='utf8'))
        self.fleet=[Craft('无人艇',*self.course['start']['enu'],math.radians(20)),
                    Craft('潜航器',*SUBMARINE),Craft('帆船',*SAILBOAT)]
        self.fleet[0].draft=[*self.course['route']['waypoints'],self.course['route']['finish']]
        self.craft=self.fleet[0]
        self.frames=self.framecount=self.frames_drawn=0
        self.mark=time.monotonic()
        layout(self,View('正在载入海域与航行器…'))
        self.select(0)
        self.log=(self.root/'station.log').open('wb')
        self.start_backend()
    def start_backend(self):
        self.p=subprocess.Popen(['wsl.exe','--cd',str(HERE),'-e','bash','station.sh',str(self.root)],
            stdin=subprocess.PIPE,stdout=subprocess.PIPE,stderr=self.log,creationflags=subprocess.CREATE_NO_WINDOW)
        threading.Thread(target=self.receive,daemon=True).start()
        self.timer=C.QTimer(self);self.timer.timeout.connect(self.tick);self.timer.start(40)
    def select(self,i):
        self.craft=c=self.fleet[i]
        self.powerBar.setValue(round(c.power*100))
        self.helm.setValue(round(c.rudder*30))
        self.diver.setVisible(i==1)
        self.switch(c.mode=='auto')
        self.camera('跟随')
        self.edit('update')
    def switch(self,auto):
        self.manual.setChecked(not auto);self.auto.setChecked(auto)
        self.powerBar.setEnabled(not auto);self.helm.setEnabled(not auto)
        self.go.setText('执行航线' if auto else '下达指令')
        self.note.setText('点图添加航点，执行后生效' if auto else '左舵为负，右舵为正。调整后下达指令')
        self.go.setEnabled(not auto or bool(self.craft.draft))
    def edit(self,v):
        c=self.craft
        if v is None:c.draft.clear()
        elif v==-1:
            if c.draft:c.draft.pop()
        elif isinstance(v,tuple):c.draft.append(v)
        distance=sum(math.dist(a,b) for a,b in zip([(c.x,c.y)]+c.draft,c.draft))
        self.summary.setText(f'{len(c.draft)} 点  ·  {distance:.0f} m')
        self.go.setEnabled(not self.auto.isChecked() or bool(c.draft))
        self.chart.update()
    def apply(self):
        c=self.craft
        if self.auto.isChecked():
            if not c.draft:return
            if c.route!=c.draft or c.index>=len(c.route):c.index=0
            c.route=c.draft.copy();c.mode='auto'
        else:
            c.mode='manual';c.power=self.powerBar.value()/100;c.rudder=self.helm.value()/30
        self.last_send=0
        self.note.setText('指令已提交  ·  '+c.name)
    def stop(self):
        self.craft.mode='stop';self.craft.power=self.craft.rudder=0
        self.powerBar.setValue(0);self.helm.setValue(0)
        if self.craft is self.fleet[1]:self.target=self.depth
        self.last_send=0;self.note.setText('已请求停车')
    def camera(self,n):
        self.cam=n;self.dx=self.dy=self.dz=0.
        sub=self.craft is self.fleet[1]
        sail=self.craft is self.fleet[2]
        self.yaw,self.pitch,self.distance={'跟随':(-1.68,.085,4.7) if sub else (1.205,.1,13) if sail else (.86,.36,3.8),
          '侧视':(-1.57,.05 if sub else .18,5 if sub else 13 if sail else 4),
          '尾随':(.35,.11 if sub else .26,5 if sub else 14 if sail else 4.5),
          '码头':(1.32,.40,152),'岸线':(1.14,.34,48),'全景':(1.48,.78,589)}[n]
        self.fixed=(self.craft.x,self.craft.y,-self.depth if sub else 2.25 if sail else .16)
        for key,b in self.views.items():b.setChecked(n==key)
        self.caption.setText(self.craft.name+'   /   '+n)
    def dive(self,target):
        self.target=max(.55,min(15,target))
        if self.cam not in ('跟随','侧视','尾随'):self.camera('跟随')
    def update_state(self,d,now):
        dt=0 if self.last_sim is None else max(0,min(.6,d['sim']-self.last_sim))
        if not getattr(self,'local',False):self.depth+=max(-dt,min(dt,self.target-self.depth))
        self.last_sim=d['sim'];self.last_seen=now;self.data=d
        boat=self.fleet[0]
        boat.x,boat.y,boat.speed=d['east'],d['north'],d['speed']
        boat.yaw=math.radians(90-d['heading']);boat.index=d.get('route_index',0)
        if not getattr(self,'local',False):
            for c in self.fleet[1:]:c.advance(dt)
        for c in self.fleet:c.trace()
        c=self.craft
        mode=d['mode'] if c is boat else c.mode
        title={'manual':'手动','auto':'自动','stop':'已停车'}[mode]
        if mode=="auto":title+=f'   {min(c.index+1,len(c.route))}/{len(c.route)}'
        if c is boat and mode=='auto':
            if d.get('complete'): title='已到达'
            elif d.get('reason') in ('no_safe_route','near_obstacle'): title='航路受阻 · 请调整航点'
        self.modeLabel.setText(title)
        self.readout.setText(f'{c.speed:.2f} m/s     ·     {(90-math.degrees(c.yaw))%360:.1f}°     ·     东 {c.x:.1f} m     北 {c.y:.1f} m')
        self.info.setText((f'潜深 {self.actual:.2f} m    目标 {self.target:.2f} m    ·    ' if c is self.fleet[1] and self.actual is not None else '')+
          (f"激光雷达 {d['hits']} 点    指令回执 #{d['seq']}" if c is boat else "运动学演示    ·    未加载水动力模型"))
        self.status.setText(f"仿真在线   {d['sim']:.1f} s")
        self.chart.update()
    def receive(self):
        while True:
            b=self.p.stdout.read(960*540*3)
            if len(b)!=960*540*3:return
            self.frame=b;self.framecount+=1
    def tick(self):
        now=time.monotonic()
        if self.p.poll() is not None or (self.root/'run'/'trajectory.jsonl').exists():
            self.status.setText('仿真已停止，请打开记录查看 station.log');self.view.setText('请检查 WSL、ROS 2 Jazzy 和 Gazebo Harmonic。详情请查看 station.log');return
        boat,sub,sail=self.fleet
        if now-self.last_send>.36:
            self.seq+=1
            packet=mav.MAVLink_hil_actuator_controls_message(int(time.time()*1e6),
                    [boat.power,boat.rudder]+[0.]*14,1,0).pack(self.mav).hex()
            tmp=self.root/'control.tmp'
            try:
                tmp.write_text(json.dumps(dict(mode=boat.mode,seq=self.seq,packet=packet,route=boat.route if boat.mode=="auto" else [])),encoding='ascii')
                tmp.replace(self.root/'control.json');self.last_send=now
            except OSError:pass
        try:
            d=json.loads((self.root/'telemetry.json').read_text())
            if d['sim']!=self.last_sim:self.update_state(d,now)
            self.actual=-float((self.root/'surfaced_submarine.txt').read_text().split()[2])
        except (OSError,ValueError,IndexError):pass
        if self.data and now-self.last_seen>3:
            self.status.setText('遥测中断');boat.mode='stop'
        if now-self.mark>=2:
            self.fps.setText(f'Gazebo   ·   {(self.frames_drawn-self.frames)/(now-self.mark):.1f} fps')
            self.mark=now;self.frames=self.frames_drawn
        b=self.frame
        if b is not None and b is not self.last_frame:
            self.last_frame=b;self.frames_drawn+=1
            img=G.QImage(b,960,540,2880,G.QImage.Format_RGB888)
            self.view.setPixmap(G.QPixmap.fromImage(img).scaled(self.view.size(),C.Qt.KeepAspectRatio,C.Qt.SmoothTransformation))
        if b is None or now-getattr(self,'sent',0)<.15:return
        self.sent=now
        c=self.craft
        x,y,z=c.x,c.y,-self.depth if c is sub else 2.25 if c is sail else .16
        if self.cam=='侧视':x,y,z=self.fixed
        elif self.cam=='全景':x,y,z=12,38,0
        elif self.cam=='码头':x,y,z=HARBOR[0],HARBOR[1]+12,1
        elif self.cam=='岸线':x,y,z=-155,-5,1
        yaw=self.yaw+(c.yaw if self.cam=='尾随' else 0)
        h=self.distance*math.cos(self.pitch)
        z+=self.dz+self.distance*math.sin(self.pitch)
        if c is sub and self.cam in ('跟随','尾随'):z=max(-19,min(-1.2,z))
        args=(x+self.dx-h*math.cos(yaw),y+self.dy-h*math.sin(yaw),z,self.pitch,yaw,self.depth,
              max(-.14,min(.14,(self.target-self.depth)*.12)),sub.x,sub.y,sub.yaw,sail.x,sail.y,sail.yaw)
        if args==getattr(self,'previous',None) and self.actual is not None and abs(self.actual-self.depth)<.01:return
        self.previous=args
        try:
            self.p.stdin.write((' '.join(map(str,args))+'\n').encode());self.p.stdin.flush()
        except OSError:self.timer.stop();self.status.setText('相机连接已关闭')
    def closeEvent(self,event):
        self.timer.stop()
        (self.root/'stop').touch()
        self.p.stdin.close()
        event.accept()

if __name__=='__main__':
    app=W.QApplication(sys.argv)
    app.setStyle('Fusion')
    app.setStyleSheet(STYLE)
    try:
        station=Station()
    except OSError as exc:
        W.QMessageBox.critical(None,'无法启动海试控制台',str(exc))
        sys.exit(1)
    station.show()
    if '--verify' in sys.argv:
        def verify():
            if station.frame and station.data and station.actual is not None:
                station.grab().save(str(station.root/'verified.png'))
                station.close()
        check=C.QTimer();check.timeout.connect(verify);check.start(1000)
        C.QTimer.singleShot(150000,station.close)
    sys.exit(app.exec_())
