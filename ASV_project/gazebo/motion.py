"""Replace advance() with a vehicle model. ENU metres, seconds, yaw CCW from east."""
from dataclasses import dataclass,field
from math import cos,sin,atan2,hypot,pi,radians

@dataclass
class Craft:
    name:str
    x:float
    y:float
    yaw:float=0
    speed:float=0
    mode:str='stop'
    power:float=0
    rudder:float=0
    route:list=field(default_factory=list)
    draft:list=field(default_factory=list)
    index:int=0
    track:list=field(default_factory=list)
    def advance(self,dt):
        if self.mode=='auto':
            if self.index>=len(self.route):
                self.mode='stop'
            else:
                x,y=self.route[self.index]
                if hypot(x-self.x,y-self.y)<2:
                    self.index+=1
                    if self.index==len(self.route):self.mode='stop'
                heading=atan2(y-self.y,x-self.x)
                turn=(heading-self.yaw+pi)%(2*pi)-pi
                self.yaw+=max(-.6*dt,min(.6*dt,turn))
                self.speed=3.2*max(0,cos(turn))
        elif self.mode=='manual':
            self.speed=5*self.power
            self.yaw-=self.rudder*radians(22)*dt*min(1,self.speed)
        if self.mode=='stop':self.speed=0
        self.x+=self.speed*cos(self.yaw)*dt
        self.y+=self.speed*sin(self.yaw)*dt
    def trace(self):
        if not self.track or hypot(self.track[-1][0]-self.x,self.track[-1][1]-self.y)>.4:
            self.track.append((self.x,self.y))
            self.track=self.track[-900:]
