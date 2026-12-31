import os,math,subprocess,threading,tkinter as tk
from PIL import Image,ImageTk
from pathlib import Path
os.chdir(Path(__file__).resolve().parent)
win=tk.Tk()
win.title('MarineSIM - Gazebo | Interactive coast')
win.geometry('960x585+110+90')
win.configure(bg='#112933')
label=tk.Label(win,fg='white',bg='#112933',font=('Segoe UI',11),text='Starting Gazebo camera...')
label.pack(pady=8)
view=tk.Label(win,bd=0,bg='#112933')
view.pack(fill='both',expand=True)
log=open('shore_window.log','wb')
p=subprocess.Popen(['wsl.exe','--cd',os.getcwd(),'-e','bash','shore_stream.sh'],stdin=subprocess.PIPE,stdout=subprocess.PIPE,stderr=log,creationflags=subprocess.CREATE_NO_WINDOW)
frame=None
count=0
def receive():
 global frame,count
 while True:
  data=p.stdout.read(960*540*3)
  if len(data)!=960*540*3:return
  frame=data
  count+=1
threading.Thread(target=receive,daemon=True).start()
def reset(e=None):
 global yaw,pitch,d,x,y,z,dirty
 yaw,pitch,d=1.14,.34,31
 x,y,z=-95+d*math.cos(pitch)*math.cos(yaw),-51+d*math.cos(pitch)*math.sin(yaw),11-d*math.sin(pitch)
 dirty=True
reset()
def press(e):
 global last
 last=e.x,e.y
def drag(e,pan):
 global yaw,pitch,x,y,last,dirty
 dx,dy=e.x-last[0],e.y-last[1]
 press(e)
 if pan:
  x+=d*(-math.sin(yaw)*dx+math.cos(yaw)*dy)/650
  y+=d*(math.cos(yaw)*dx+math.sin(yaw)*dy)/650
 else:
  yaw-=dx*.005
  pitch=max(-.25,min(1.52,pitch+dy*.005))
 dirty=True
def zoom(e):
 global d,dirty
 d=max(2,min(360,d*1.14**(-e.delta/120)))
 dirty=True
for b in (1,2,3):
 view.bind(f'<ButtonPress-{b}>',press)
 view.bind(f'<B{b}-Motion>',lambda e,b=b:drag(e,b!=1))
win.bind('<MouseWheel>',zoom)
win.bind('r',reset)
win.bind('R',reset)
seen=0
def tick():
 global seen,dirty,photo
 if count!=seen:
  if not seen:
   win.lift()
   win.attributes('-topmost',True)
   win.after(2200,lambda:win.attributes('-topmost',False))
  seen=count
  a=Image.frombytes('RGB',(960,540),frame)
  a=a.resize((view.winfo_width(),view.winfo_height()))
  photo=ImageTk.PhotoImage(a)
  view.configure(image=photo)
  label.configure(text=f'LIVE  {seen}     |     Left drag: orbit     Right drag: pan     Wheel: zoom     R: reset')
 if p.poll()!=None: label.configure(text='Camera stopped - see shore_window.log')
 elif dirty and seen:
  h=d*math.cos(pitch)
  p.stdin.write(('%f %f %f %f %f\n'%(x-h*math.cos(yaw),y-h*math.sin(yaw),z+d*math.sin(pitch),pitch,yaw)).encode())
  p.stdin.flush()
  dirty=False
 win.after(50,tick)
tick()
win.mainloop()
p.stdin.close()
