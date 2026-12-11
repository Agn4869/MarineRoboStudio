"""Local Gazebo station. No external network or vehicle endpoints."""
import json,math,os,subprocess,sys,threading,time
from pathlib import Path
from PyQt5 import QtWidgets as W, QtCore as C, QtGui as G
from golden_protocol import mavlink as mav
from golden_panel import build

HERE=Path(__file__).resolve().parent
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
        s.distance=max(3,min(620,s.distance*1.14**(-e.angleDelta().y()/120)))

class Station(W.QMainWindow):
    def __init__(self):
        super().__init__()
        self.setWindowTitle('海试控制台   /   MarineSIM · Gazebo')
        self.resize(1320,835)
        self.root=HERE.parent/'results'/time.strftime('station-%Y%m%d-%H%M%S-{}'.format(os.getpid()))
        self.root.mkdir(parents=True)
        self.mav=mav.MAVLink(None)
        self.mode='stop'; self.power=self.rudder=self.seq=0
        self.depth=self.target=.55
        self.actual=None
        self.data={};self.frame=None;self.last_frame=None;self.last_sim=None
        self.last_send=self.last_seen=0
        self.view=View('正在启动 Gazebo  ·  编译插件并加载海岸场景')
        self.view.setAlignment(C.Qt.AlignCenter)
        self.view.setSizePolicy(W.QSizePolicy.Ignored,W.QSizePolicy.Expanding)
        self.view.setStyleSheet('background:#061821;border-radius:8px;color:#96c8cf')
        self.view.setMinimumSize(530,330)
        self.status=W.QLabel('连接中')
        self.info=W.QLabel('等待深度回传')
        self.panel=build(self.command,self)
        main=W.QWidget();self.setCentralWidget(main)
        outer=W.QHBoxLayout(main);outer.setContentsMargins(15,14,15,14)
        col=W.QVBoxLayout();outer.addLayout(col,1)
        self.panel.setMaximumWidth(420)
        outer.addWidget(self.panel)
        col.addWidget(self.status)
        col.addWidget(self.view,1)
        col.addWidget(W.QLabel('左键旋转   ·   右键平移   ·   滚轮缩放   ·   选择下方机位恢复视角'))
        def row():
            line=W.QHBoxLayout();col.addLayout(line);return line
        def button(line,label,fn):
            b=W.QPushButton(label);b.clicked.connect(lambda:fn());line.addWidget(b)
        line=row()
        for name in ['水下跟随','定点侧视','艇尾跟随','无人艇','码头','全景']:
            button(line,name,lambda n=name:self.camera(n))
        line=row()
        line.addWidget(W.QLabel('潜航器   /   运动学演示'))
        line.addStretch();line.addWidget(self.info)
        line=row()
        self.spin=W.QDoubleSpinBox();self.spin.setRange(1,15);self.spin.setValue(9)
        self.spin.setSuffix(' m');self.spin.setSingleStep(.5)
        line.addWidget(W.QLabel('目标深度'));line.addWidget(self.spin)
        button(line,'下潜 / 定深',lambda:self.dive(self.spin.value()))
        button(line,'悬停',lambda:self.dive(self.actual if self.actual is not None else self.depth))
        button(line,'上浮',lambda:self.dive(.55))
        button(line,'打开记录',lambda:os.startfile(self.root))
        self.camera('水下跟随')
        self.log=(self.root/'station.log').open('wb')
        self.p=subprocess.Popen(['wsl.exe','--cd',str(HERE),'-e','bash','station.sh','../results/'+self.root.name],
            stdin=subprocess.PIPE,stdout=subprocess.PIPE,stderr=self.log,creationflags=subprocess.CREATE_NO_WINDOW)
        threading.Thread(target=self.receive,daemon=True).start()
        self.timer=C.QTimer(self);self.timer.timeout.connect(self.tick);self.timer.start(80)
    def camera(self,n):
        self.cam=n;self.dx=self.dy=self.dz=0.
        self.yaw,self.pitch,self.distance={'水下跟随':(-1.57,.12,29),'定点侧视':(-1.57,.04,36),
          '艇尾跟随':(.42,.12,27),'无人艇':(.85,.39,49),'码头':(1.32,.40,152),'全景':(1.07,.47,435)}[n]
    def command(self,mode,throttle,rudder):
        self.mode,self.power,self.rudder=mode,throttle,rudder
        self.last_send=0
        if mode!='stop':self.camera('无人艇')
    def dive(self,target):
        self.target=max(.55,min(15,target))
        if self.cam not in ('水下跟随','定点侧视','艇尾跟随'):self.camera('水下跟随')
    def receive(self):
        while True:
            b=self.p.stdout.read(960*540*3)
            if len(b)!=960*540*3:return
            self.frame=b
    def tick(self):
        now=time.monotonic()
        if self.p.poll() is not None or (self.root/'run'/'trajectory.jsonl').exists():
            self.status.setText('仿真已停止，请打开记录查看 station.log');return
        if now-self.last_send>.36:
            self.seq+=1
            packet=mav.MAVLink_hil_actuator_controls_message(int(time.time()*1e6),
                    [self.power,self.rudder]+[0.]*14,1,0).pack(self.mav).hex()
            tmp=self.root/'control.tmp'
            try:
                tmp.write_text(json.dumps(dict(mode=self.mode,seq=self.seq,packet=packet)),encoding='ascii')
                tmp.replace(self.root/'control.json');self.last_send=now
            except OSError:pass
        try:
            d=json.loads((self.root/'telemetry.json').read_text())
            if d['sim']!=self.last_sim:
                dt=0 if self.last_sim is None else max(0,min(.6,d['sim']-self.last_sim))
                self.depth+=max(-dt,min(dt,self.target-self.depth))
                self.last_sim=d['sim'];self.last_seen=now;self.data=d;self.panel.telemetry(d)
            self.actual=float((self.root/'depth.txt').read_text())
        except (OSError,ValueError):pass
        if self.data:
            d=self.data
            mode={'manual':'手动','auto':'自动','stop':'停车'}[d['mode']]
            if now-self.last_seen>3:
                mode='遥测中断';self.mode='stop'
            self.status.setText(f"GAZEBO    /    {self.cam}      {d['sim']:.1f} s       无人艇 · {mode}       激光雷达 {d['hits']} 点       回执 #{d['seq']}")
        if self.actual is not None:
            self.info.setText(f'实测 {self.actual:.2f} m     目标 {self.target:.2f} m')
        b=self.frame
        if b is not None and b is not self.last_frame:
            self.last_frame=b
            img=G.QImage(b,960,540,2880,G.QImage.Format_RGB888)
            self.view.setPixmap(G.QPixmap.fromImage(img).scaled(self.view.size(),C.Qt.KeepAspectRatio,C.Qt.SmoothTransformation))
        if b is None or now-getattr(self,'sent',0)<.15:return
        self.sent=now
        x,y,z=-47,-92,-self.depth
        if self.cam=='定点侧视':z=-7.
        elif self.cam=='无人艇':x,y,z=self.data.get('east',-80),self.data.get('north',-70),1
        elif self.cam=='全景':x,y,z=-10,0,0
        elif self.cam=='码头':x,y,z=57,132,1
        h=self.distance*math.cos(self.pitch)
        z+=self.dz+self.distance*math.sin(self.pitch)
        if self.cam in ('水下跟随','艇尾跟随'):z=min(-1.2,z)
        args=(x+self.dx-h*math.cos(self.yaw),y+self.dy-h*math.sin(self.yaw),z,self.pitch,self.yaw,self.depth,
              max(-.14,min(.14,(self.target-self.depth)*.12)))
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
    app.setStyleSheet('''QWidget{background:#102735;color:#e4f1f4;font:14px "Microsoft YaHei UI"}
    QGroupBox{border:1px solid #365266;margin-top:10px;padding-top:12px}
    QGroupBox::title{subcontrol-origin:margin;left:9px;color:#86cfcc}
    QPushButton,QDoubleSpinBox,QLineEdit{background:#1c4456;border:1px solid #386072;border-radius:5px;padding:7px}
    QPushButton:hover{background:#20656e} QPushButton:pressed{background:#108781}
    QTextBrowser{background:#091e2a;border:0}''')
    station=Station();station.show();sys.exit(app.exec_())
