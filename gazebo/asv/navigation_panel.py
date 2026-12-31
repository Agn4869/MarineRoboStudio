"""Gazebo adaptation of 黄金/PyQt5上位机/rosgui3.ui's display and data controls.

navigation_ui/display.ui contains the source widgets without the fixed geometry or
web view. The legacy ROS1, UDP, MQTT and real-vehicle code never starts here.
"""
from collections import deque
import json
from pathlib import Path

from PyQt5 import QtCore as C, QtGui as G, QtWidgets as W, uic

ROOT = Path(__file__).resolve().parent


class Course(W.QWidget):
    def __init__(self, parent):
        super().__init__(parent)
        self.spec = json.loads((ROOT / 'harbor_course.json').read_text(encoding='utf-8'))
        self.track = deque(maxlen=3000)
        self.heading = self.spec['start']['heading_deg']
        self.setMinimumSize(260, 205)

    def paintEvent(self, event):
        p = G.QPainter(self)
        p.setRenderHint(G.QPainter.Antialiasing)
        p.fillRect(self.rect(), G.QColor('#102d40'))
        start = self.spec['start']['enu']
        route = self.spec['route']
        points = [start, *route['waypoints'], route['finish']]
        east, north = zip(*points, *(o['center_enu'] for o in self.spec['obstacles']), *self.track)
        mid_e,mid_n = (max(east)+min(east))/2, (max(north)+min(north))/2
        scale = min((self.width()-68) / max(1,max(east)-min(east)),
                    (self.height()-54) / max(1,max(north)-min(north)))
        def xy(e,n):
            return C.QPointF(self.width()/2+(e-mid_e)*scale,
                             self.height()/2-(n-mid_n)*scale)
        p.setPen(G.QPen(G.QColor('#224658'),1))
        for x in range(0,self.width(),40):
            p.drawLine(x,0,x,self.height())
        for y in range(0,self.height(),40):
            p.drawLine(0,y,self.width(),y)
        p.setPen(G.QPen(G.QColor('#b7cddd'),1.6,C.Qt.DashLine))
        p.drawPolyline(G.QPolygonF([xy(*pt) for pt in points]))
        p.setPen(G.QColor('#e7f5fe'))
        p.drawText(12,20,'↑ 北    ·    虚线为计划航线，青线为实测航迹')
        p.drawText(xy(*route['finish'])+C.QPointF(8,0),'终点')
        for obj in self.spec['obstacles']:
            p.setBrush(G.QColor({'GoalBeaconWest':'#db6152','GoalBeaconEast':'#44ac75'}.get(obj['name'],'#bb945a')))
            radius = max(3.,obj['radius_m']*scale)
            p.drawEllipse(xy(*obj['center_enu']),radius,radius)
        if self.track:
            p.setPen(G.QPen(G.QColor('#48e6da'),2.7))
            p.drawPolyline(G.QPolygonF([xy(*pt) for pt in self.track]))
            p.translate(xy(*self.track[-1]))
            p.rotate(self.heading)
            p.setBrush(G.QColor('#ffd478'))
            p.setPen(C.Qt.NoPen)
            p.drawPolygon(G.QPolygon([C.QPoint(0,-12),C.QPoint(7,8),C.QPoint(0,5),C.QPoint(-7,8)]))


class Panel(W.QWidget):
    def __init__(self, send, parent):
        super().__init__(parent)
        uic.loadUi(str(ROOT / 'navigation_ui' / 'display.ui'), self)
        self.send = send
        self.setStyleSheet("""
        QWidget#GoldenPanel QWidget {font-family:"Microsoft YaHei UI";font-size:14px;}
        QWidget#GoldenPanel {background:#102332;}
        QWidget#GoldenPanel QLabel, QWidget#GoldenPanel QGroupBox {color:#dce8ef;}
        QWidget#GoldenPanel QLineEdit, QWidget#GoldenPanel QTextBrowser {
            background:#0c1d2a;color:#d4eee9;border:1px solid #345166;padding:5px;}
        QWidget#GoldenPanel QPushButton {background:#245269;color:white;border:0;
            padding:8px 12px;border-radius:4px;}
        QWidget#GoldenPanel QPushButton:hover {background:#38728a;}
        QWidget#GoldenPanel QPushButton#pushButton_23 {background:#a33b36;}
        QWidget#GoldenPanel QPushButton#pushButton_26 {background:#137c73;}
        QWidget#GoldenPanel QGroupBox {border:1px solid #345166;margin-top:12px;padding-top:8px;}
        """)
        layout = W.QVBoxLayout(self)
        layout.setSpacing(9)
        top = W.QVBoxLayout()
        top.setSpacing(2)
        self.label_11.setWordWrap(True)
        self.label_13.setWordWrap(True)
        self.label_11.setText('等待仿真回传')
        self.label_13.setText('本机坐标 ENU')
        top.addWidget(self.label_11,1)
        top.addWidget(self.label_13)
        layout.addLayout(top)
        self.map = Course(self)
        layout.addWidget(self.map,1)
        form = W.QGridLayout()
        self.label_10.setText('油门 %')
        self.label_7.setText('舵角 °   左负右正')
        for row,(label,field,lo,hi) in enumerate(((self.label_10,self.lineEdit_9,0,100),
                                                   (self.label_7,self.lineEdit_7,-30,30))):
            field.setValidator(G.QIntValidator(lo,hi,field))
            field.setText('0')
            field.setFixedWidth(68)
            slider = W.QSlider(C.Qt.Horizontal,self)
            slider.setRange(lo,hi)
            slider.valueChanged.connect(lambda value,widget=field: widget.setText(str(value)))
            field.textEdited.connect(lambda text,s=slider,w=field: s.setValue(int(text)) if w.hasAcceptableInput() else None)
            form.addWidget(label,row,0)
            form.addWidget(slider,row,1)
            form.addWidget(field,row,2)
            if row: self.rudder = slider
            else: self.throttle = slider
        layout.addLayout(form)
        self.pushButton_21.setText('自动导航')
        self.pushButton_23.setText('停车')
        self.pushButton_22.setText('清空航迹')
        self.pushButton_26.clicked.connect(self.manual)
        self.pushButton_21.clicked.connect(lambda: self.issue('auto'))
        self.pushButton_23.clicked.connect(lambda: self.issue('stop'))
        self.pushButton_22.clicked.connect(self.clear_track)
        buttons = W.QHBoxLayout()
        for b in (self.pushButton_26,self.pushButton_21,self.pushButton_23,self.pushButton_22):
            buttons.addWidget(b)
        layout.addLayout(buttons)
        self.textBrowser.setFixedHeight(66)
        self.textBrowser.document().setMaximumBlockCount(60)
        W.QVBoxLayout(self.groupBox_2).addWidget(self.textBrowser)
        layout.addWidget(self.groupBox_2)
        self.textBrowser.append('调节油门与舵角后点击「下达指令」。停车会主动减速。')

    def clear_track(self):
        self.map.track.clear()
        self.map.update()

    def manual(self):
        if not all(w.hasAcceptableInput() for w in (self.lineEdit_9,self.lineEdit_7)):
            self.textBrowser.append('请输入 0 至 100 的油门和 −30 至 30 的舵角。')
            return
        self.issue('manual', int(self.lineEdit_9.text())/100, int(self.lineEdit_7.text())/30)

    def issue(self,mode,throttle=0.,rudder=0.):
        if mode=='stop':
            self.throttle.setValue(0)
            self.rudder.setValue(0)
            self.lineEdit_7.setText('0')
            self.lineEdit_9.setText('0')
        self.send(mode,throttle,rudder)
        action = {'auto':'自动导航','stop':'停车','manual':f'手动  油门 {throttle:.0%}    舵角 {rudder*30:+.0f}°'}[mode]
        self.textBrowser.append(C.QTime.currentTime().toString('HH:mm:ss')+'    请求'+action)

    def telemetry(self,d):
        if not {'east','north','heading','speed'} <= d.keys():
            return
        e,n = float(d['east']),float(d['north'])
        if not self.map.track or self.map.track[-1]!=(e,n):
            self.map.track.append((e,n))
        self.map.heading=float(d['heading'])
        self.map.update()
        mode={'manual':'手动','auto':'自动','stop':'停车'}.get(d.get('mode'),'等待')
        self.label_11.setText(f"{mode}    航速 {d['speed']:.2f} m/s    航向 {self.map.heading:.1f}°")
        self.label_13.setText(f"东 {e:.1f} m    北 {n:.1f} m")


def build(send,parent=None):
    return Panel(send,parent)
