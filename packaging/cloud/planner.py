"""Static ENU route planner for the browser simulator. All lengths in metres."""
from math import dist
from heapq import heappop, heappush
from time import monotonic


def point(p):
    if not isinstance(p,list) or len(p)!=2 or not all(type(x) in (float,int) and abs(x)<=500 for x in p):
        raise ValueError('coordinates')
    return tuple(p)


def plan(data):
    start=point(data['start'])
    route=list(map(point,data['route']))
    if not 1<=len(route)<=32 or len(data['objects'])>180:
        raise ValueError('limits')
    radii={'Reef':7,'Buoy':1,'GoalBeaconWest':3,'GoalBeaconEast':3,
           'IslandA':47,'IslandB':56,'IslandC':76,'ShipYacht':4.6,
           'ShipAsv':1,'ShipSail':2.7,'ShipRobot':1,'ShipSub':1.4}
    circles=[(*point(p),radii[n.rstrip('0123456789')]+3.5)
             for n,p in data['objects'].items() if n.rstrip('0123456789') in radii]
    circles.extend((x,y,4.3) for x in range(10,113,4) for y in [192])
    circles.extend((x,y,4.3) for x in range(112,131,4) for y in range(166,193,4))
    deadline=monotonic()+1.3
    def clear(a,b):
        u,v=b[0]-a[0],b[1]-a[1]
        length=u*u+v*v or 1
        for x,y,r in circles:
            dx,dy=x-a[0],y-a[1]
            t=max(0,min(1,(dx*u+dy*v)/length))
            if (dx-u*t)**2+(dy-v*t)**2<r*r:return False
        return True
    path=[]
    for goal in route:
        if not clear(start,start) or not clear(goal,goal):raise ValueError('blocked')
        if not clear(start,goal):
            queue=[(0,0,start)]
            costs={start:0}
            prev={}
            while queue:
                if monotonic()>deadline:raise ValueError('complex')
                _,cost,p=heappop(queue)
                if cost>costs[p]:continue
                if clear(p,goal):break
                for x,y in ((4,0),(-4,0),(0,4),(0,-4),(4,4),(4,-4),(-4,4),(-4,-4)):
                    q=p[0]+x,p[1]+y
                    g=cost+dist(p,q)
                    if max(map(abs,q))>500 or g>=costs.get(q,1e9) or not clear(p,q):continue
                    prev[q]=p
                    costs[q]=g
                    heappush(queue,(g+dist(q,goal),g,q))
            else:raise ValueError('blocked')
            back=[p]; last=p
            while p!=start:
                p=prev[p]
                if not clear(p,back[-1]):back.append(last)
                last=p
            path.extend(reversed(back))
        path.append(goal)
        start=goal
    return path

