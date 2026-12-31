"""Station presentation and editable ENU chart."""
from PyQt5 import QtWidgets as W, QtGui as G, QtCore as C
from math import degrees,cos,sin
from coast import map_geometry
Q=C.Qt
COL=['#0077ec','#8053cc','#d66b19']
STYLE="""
QWidget {color:#172337;font: 14px 'Microsoft YaHei UI';background:transparent}
QMainWindow {background:#f1f3f7}
QFrame#card {background:white;border-radius:17px}
QLabel#title {font-size:22px;font-weight:600}
QLabel#head {font-size:16px;font-weight:600}
QLabel#muted {font-size:12px;color:#637185}
QLabel#badge {font-size:13px;background:#e1f4eb;color:#16694a;padding:6px 12px;border-radius:12px}
QPushButton,QComboBox,QDoubleSpinBox {border:0;background:#eaf0f6;border-radius:9px;padding:8px 12px}
QPushButton:hover {background:#d7e5f5}
QPushButton:checked,QPushButton#primary {background:#087af1;color:white}
QPushButton#primary:hover {background:#0066d1}
QPushButton#stop {background:#ffebe8;color:#bf3326}
QPushButton:disabled {color:#95a4b7;background:#e9edf2}
QComboBox {background:#eef4fc;font-size:16px;font-weight:600}
QComboBox QAbstractItemView {background:white;selection-background-color:#d6e9ff;selection-color:#122333}
QSlider::groove:horizontal {height:5px;background:#e0e6ef;border-radius:2px}
QSlider::sub-page:horizontal {background:#1687f7;border-radius:2px}
QSlider::handle:horizontal {width:16px;margin:-6px 0;background:white;border:1px solid #a6bbd0;border-radius:8px}
QToolTip {background:white}
"""
class Chart(W.QWidget):
    def __init__(self,s):
        super().__init__()
        self.s=s;self.geo=map_geometry();self.setMinimumHeight(208)
        self.setCursor(Q.CrossCursor)
        self.setToolTip('左键添加航点，右键撤销。地图单位为米。')
    def mousePressEvent(self,e):
        if e.button()==Q.RightButton:self.s.edit(-1);return
        if not hasattr(self,'scale'):return
        x=round((e.x()-self.ox)/self.scale,1);y=round((self.oy-e.y())/self.scale,1)
        if len(self.s.craft.draft)<32:self.s.edit((x,y))
    def paintEvent(self,e):
        p=G.QPainter(self);p.setRenderHint(G.QPainter.Antialiasing)
        w,h=self.width(),self.height()
        self.scale=k=min((w-12)/540,(h-12)/440)
        self.ox=w/2-15*k;self.oy=h/2+40*k
        def pt(x,y):return C.QPointF(self.ox+x*k,self.oy-y*k)
        def pen(c,n=1):p.setPen(G.QPen(G.QColor(c),n))
        def fill(c):p.setBrush(G.QColor(c))
        p.setPen(Q.NoPen);fill('#e3f1f7');p.drawRoundedRect(self.rect(),12,12)
        pen('#d1e5ed')
        for i in range(-400,401,50):
            p.drawLine(pt(i,-400),pt(i,400));p.drawLine(pt(-450,i),pt(450,i))
        for shape in self.geo['islands']+[self.geo['harbor']]:
            pen('#a2bcae');fill('#c5d9c2' if shape!=self.geo['harbor'] else '#afbbc9')
            p.drawPolygon(G.QPolygonF([pt(*v) for v in shape]))
        for x,y in self.geo['buoys']:
            p.setPen(Q.NoPen);fill('#e5a84c');p.drawEllipse(pt(x,y),2.,2.)
        for ob in self.s.course['obstacles']:
            fill('#e58862');pen('#fff');r=max(3.,k*ob['radius_m']);p.drawEllipse(pt(*ob['center_enu']),r,r)
        for i,c in enumerate(self.s.fleet):
            pen(COL[i],1.7);p.setBrush(Q.NoBrush)
            if len(c.track)>1:p.drawPolyline(G.QPolygonF([pt(*a) for a in c.track]))
            if c is self.s.craft:
                route=c.draft
                if route:
                    p.setPen(G.QPen(G.QColor(COL[i]),1.5,Q.DashLine))
                    p.drawPolyline(G.QPolygonF([pt(c.x,c.y)]+[pt(*a) for a in route]))
                    for j,a in enumerate(route):
                        fill('#ffffff');pen(COL[i],1.4);p.drawEllipse(pt(*a),7.,7.)
                        p.drawText(C.QRectF(pt(*a)-C.QPointF(10,10),C.QSizeF(20,20)),Q.AlignCenter,str(j+1))
            p.save();p.translate(pt(c.x,c.y));p.rotate(-degrees(c.yaw));fill(COL[i]);pen('#ffffff',1.5)
            if c is self.s.craft:p.drawEllipse(C.QPointF(),10.,10.);fill('white')
            p.drawPolygon(G.QPolygonF([C.QPointF(8,0),C.QPointF(-5,5),C.QPointF(-3,0),C.QPointF(-5,-5)]));p.restore()
        pen('#506779');p.drawText(10,18,'N ↑')
        p.drawLine(12,h-12,12+int(50*k),h-12);p.drawText(12,h-17,'50 m')
        p.end()

def layout(s,view):
    s.setWindowTitle('海试控制台  ·  MarineSIM')
    s.resize(1390,880)
    main=W.QWidget();s.setCentralWidget(main);outer=W.QVBoxLayout(main)
    outer.setContentsMargins(18,12,18,16);outer.setSpacing(12)
    def line(col):
        r=W.QHBoxLayout();r.setSpacing(7);col.addLayout(r);return r
    def label(col,text,kind=''):
        t=W.QLabel(text);t.setObjectName(kind);col.addWidget(t);return t
    def btn(row,text,fn,kind=''):
        b=W.QPushButton(text);b.setObjectName(kind);b.clicked.connect(lambda:fn());row.addWidget(b);return b
    def card(parent):
        f=W.QFrame();f.setObjectName('card');parent.addWidget(f)
        l=W.QVBoxLayout(f);l.setContentsMargins(16,14,16,14);l.setSpacing(8);return l
    head=line(outer);label(head,'海试控制台','title');label(head,'   MarineSIM   /   近海试验区','muted');head.addStretch()
    s.status=label(head,'正在连接 Gazebo','badge')
    btn(head,'打开记录',lambda:__import__('os').startfile(s.root))
    row=line(outer);row.setSpacing(14)
    left=card(row);row.setStretch(0,1)
    head=line(left);s.caption=label(head,'实时视角','head');head.addStretch()
    s.fps=label(head,'等待首帧','muted')
    s.view=view;s.view.setMinimumSize(500,305);s.view.setAlignment(Q.AlignCenter)
    s.view.setSizePolicy(W.QSizePolicy.Ignored,W.QSizePolicy.Expanding)
    s.view.setStyleSheet('background:#112631;color:#ccdde4;border-radius:12px')
    left.addWidget(s.view,1)
    line1=line(left);s.views={}
    for n in ['跟随','侧视','尾随','码头','岸线','全景']:
        b=btn(line1,n,lambda n=n:s.camera(n));b.setCheckable(True);s.views[n]=b
    label(left,'左键旋转   ·   右键平移   ·   滚轮缩放   ·   点击机位重置视角','muted')
    s.readout=label(left,'等待定位','head')
    s.info=label(left,'','muted')
    side=card(row);side.parentWidget().setFixedWidth(388)
    r=line(side);label(r,'航行器','head');s.modeLabel=label(r,'','muted');r.addStretch()
    s.picker=W.QComboBox();s.picker.addItems(['01    无人艇   ·   ASV','02    潜航器   ·   AUV','03    帆船   ·   Sail'])
    side.addWidget(s.picker);s.picker.currentIndexChanged.connect(s.select)
    r=line(side);s.manual=btn(r,'手动',lambda:s.switch(False));s.auto=btn(r,'自动航线',lambda:s.switch(True))
    for b in (s.manual,s.auto):b.setCheckable(True)
    label(side,'航线规划','head')
    s.chart=Chart(s);side.addWidget(s.chart,1)
    r=line(side);s.summary=label(r,'','muted');r.addStretch()
    btn(r,'撤销',lambda:s.edit(-1));btn(r,'清空',lambda:s.edit(None))
    s.note=label(side,'','muted')
    def slider(title,lo,hi):
        r=line(side);label(r,title)
        t=W.QSlider(Q.Horizontal);t.setRange(lo,hi);r.addWidget(t)
        n=label(r,'0');n.setFixedWidth(50);n.setAlignment(Q.AlignRight|Q.AlignVCenter)
        t.valueChanged.connect(lambda v:n.setText(str(v)+(' %' if lo==0 else ' °')))
        return t
    s.powerBar=slider('油门',0,100);s.helm=slider('舵角',-30,30)
    r=line(side);s.go=btn(r,'下达指令',s.apply,'primary');btn(r,'停车',s.stop,'stop')
    s.diver=W.QWidget();box=W.QVBoxLayout(s.diver);box.setContentsMargins(0,0,0,0)
    r=line(box);label(r,'目标深度');s.spin=W.QDoubleSpinBox();s.spin.setRange(1,15);s.spin.setValue(9);s.spin.setSuffix(' m');r.addWidget(s.spin)
    btn(r,'下潜',lambda:s.dive(s.spin.value()));btn(r,'悬停',lambda:s.dive(s.actual or s.depth));btn(r,'上浮',lambda:s.dive(.55))
    side.addWidget(s.diver)
