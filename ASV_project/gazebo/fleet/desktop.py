import tkinter as tk, subprocess as sp, threading,os,json,base64,queue
from pathlib import Path
from PIL import Image,ImageTk
os.chdir(Path(__file__).resolve().parents[3]/'dist'/'gallery')
s=Path('asv_demo.sdf').read_text(encoding='utf8')
cam="""<model name="preview_cam"><static>true</static><pose>-20 -32 17 0 0.44 0.97</pose><link name="link"><sensor name="cam" type="camera"><always_on>true</always_on><update_rate>3</update_rate><topic>/galleryshot</topic><camera><horizontal_fov>1.05</horizontal_fov><image><width>960</width><height>540</height></image><clip><near>0.2</near><far>4500</far></clip></camera></sensor></link></model>"""
Path('camera.sdf').write_text(s.replace('</world>',cam+'</world>'),encoding='utf8')
win=tk.Tk()
win.title('MarineSIM | Gazebo Live')
win.configure(bg='#102632')
win.geometry('960x580+80+70')
status=tk.Label(win,text='Gazebo starting',fg='white',bg='#102632',font=('Segoe UI',13))
status.pack(pady=6)
im=ImageTk.PhotoImage(Image.new('RGB',(960,540),'#102632'))
view=tk.Label(win,image=im,borderwidth=0)
view.pack()
win.attributes('-topmost',True)
win.after(4500,lambda:win.attributes('-topmost',False))
q=queue.Queue(2)
cmd='source /opt/ros/jazzy/setup.bash; export GZ_PARTITION=marine_win_'+str(os.getpid())+'''; gz sim -s -r camera.sdf >&2 & server=$!
trap 'kill "$server" 2>/dev/null' EXIT
stdbuf -oL gz topic -e -t /galleryshot --json-output'''
log=open('desktop.log','wb')
p=sp.Popen(['wsl','--cd',os.getcwd(),'-e','bash','-c',cmd],stdout=sp.PIPE,stderr=log,creationflags=sp.CREATE_NO_WINDOW)
def receive():
 for line in p.stdout:
  if not line.startswith(b'{'):continue
  try:
   d=json.loads(line)
   if not q.full():q.put((d['header']['stamp'],Image.frombytes('RGB',(960,540),base64.b64decode(d['data']))))
  except Exception as e:print(e,file=log if False else None)
threading.Thread(target=receive,daemon=True).start()
def refresh():
 global im
 if not q.empty():
  stamp,img=q.get()
  im=ImageTk.PhotoImage(img)
  view.configure(image=im)
  status.configure(text='MarineSIM   |   Gazebo LIVE    %.2f s'%(stamp.get('sec',0)+stamp.get('nsec',0)/1e9))
 if p.poll()!=None:status.configure(text='Stream stopped | desktop.log')
 win.after(100,refresh)
refresh()
win.mainloop()
p.stdout.close()
