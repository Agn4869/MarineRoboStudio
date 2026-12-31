"""Offline Windows station with an embedded WebGL viewport."""
import json,math,sys,time
from PyQt5.QtWebEngineWidgets import QWebEngineView,QWebEnginePage,QWebEngineSettings
from station import Station,W,C,STYLE,HERE,HARBOR,FROZEN
from native_motion import FleetMotion

class Page(QWebEnginePage):
    def javaScriptConsoleMessage(self,level,msg,line,source):
        self.window.log.write(f'{source}:{line} {msg}\n'.encode())
        self.window.log.flush()
        if level==self.ErrorMessageLevel:
            self.window.status.setText('三维视图异常，请打开记录查看 station.log')

class Lite(Station):
    local=True
    def start_backend(self):
        self.setWindowTitle('MarineSIM Lite  ·  海试控制台')
        self.status.setText('正在加载本地海域')
        self.physics=FleetMotion(self.fleet)
        self.web=QWebEngineView(self.view)
        self.web.setAttribute(C.Qt.WA_TransparentForMouseEvents)
        box=W.QVBoxLayout(self.view);box.setContentsMargins(0,0,0,0);box.addWidget(self.web)
        page=Page(self.web);page.window=self;self.web.setPage(page)
        page.settings().setAttribute(QWebEngineSettings.LocalContentCanAccessFileUrls,True)
        self.path=(HERE.parents[1] if FROZEN else HERE.parents[1]/'dist'/'MarineSIM')/'scene'/'index.html'
        if not self.path.exists():raise FileNotFoundError(str(self.path))
        self.ready=self.pending=False
        self.sim=self.saved=0
        self.history=(self.root/'trajectory.jsonl').open('w',encoding='utf8')
        self.timer=C.QTimer(self);self.timer.timeout.connect(self.tick);self.timer.start(100)
        self.web.load(C.QUrl.fromLocalFile(str(self.path)))
    def reply(self,ok):
        self.pending=False
        if not ok:return
        if not self.ready:
            self.ready=True;self.mark=self.prev=time.monotonic();self.timer.start(33)
        else:self.frames_drawn+=1
    def tick(self):
        if self.pending:return
        self.pending=True
        if not self.ready:
            self.web.page().runJavaScript('!!window.ready',self.reply);return
        now=time.monotonic();dt=min(.15,now-self.prev);self.prev=now;self.sim+=dt
        self.depth,angle=self.physics.step(dt,self.target);self.actual=self.depth
        b,u,s=self.fleet;c=self.craft
        d=dict(sim=self.sim,east=b.x,north=b.y,speed=b.speed,heading=90-math.degrees(b.yaw),
               route_index=b.index,mode=b.mode,hits=0,seq=0)
        self.update_state(d,now)
        self.info.setText((f'潜深 {self.depth:.2f} m    目标 {self.target:.2f} m    ·    ' if c is u else '')+'运动学演示   ·   无碰撞与自动避障')
        if now-self.mark>=1:
            self.fps.setText(f'Lite  ·  WebGL   {(self.frames_drawn-self.frames)/(now-self.mark):.1f} fps')
            self.frames=self.frames_drawn;self.mark=now
        x,y,z=c.x,c.y,-self.depth if c is u else 2.25 if c is s else .16
        if self.cam=='侧视':x,y,z=self.fixed
        elif self.cam=='全景':x,y,z=12,38,0
        elif self.cam=='码头':x,y,z=HARBOR[0],HARBOR[1]+12,1
        elif self.cam=='岸线':x,y,z=-155,-5,1
        yaw=self.yaw+(c.yaw if self.cam=='尾随' else 0)
        h=self.distance*math.cos(self.pitch)
        target=[x+self.dx,y+self.dy,z+self.dz]
        eye=[target[0]-h*math.cos(yaw),target[1]-h*math.sin(yaw),target[2]+self.distance*math.sin(self.pitch)]
        if c is u and self.cam in ('跟随','尾随'):eye[2]=max(-19,min(-1.2,eye[2]))
        state=dict(eye=eye,target=target,boat=[b.x,b.y,0,b.yaw,0],sub=[u.x,u.y,-self.depth,u.yaw,angle],sail=[s.x,s.y,0,s.yaw,0],time=self.sim)
        raw=json.dumps(state,allow_nan=False)
        if self.sim-self.saved>=.2:
            self.history.write(raw+'\n');self.history.flush();self.saved=self.sim
        self.web.page().runJavaScript('window.renderFrame('+raw+');true',self.reply)
    def closeEvent(self,event):
        self.timer.stop();self.history.close();event.accept()

if __name__=='__main__':
    app=W.QApplication(sys.argv);app.setStyle('Fusion');app.setStyleSheet(STYLE)
    win=Lite();win.show()
    if '--verify' in sys.argv:
        def verify():
            if win.frames_drawn<12:return
            name=['surface','dive','sail','overview'][verify.i]
            win.grab().save(str(win.root/(name+'.png')))
            if verify.i==0:
                win.picker.setCurrentIndex(1);win.dive(6);win.powerBar.setValue(55);win.apply()
            elif verify.i==1:
                win.picker.setCurrentIndex(2);win.switch(True);win.edit((137,62));win.apply()
            elif verify.i==2:win.camera('全景')
            else:win.close()
            verify.i+=1
        verify.i=0
        check=C.QTimer();check.timeout.connect(verify);check.start(4500)
        C.QTimer.singleShot(80000,lambda:app.exit(2))
    sys.exit(app.exec_())
