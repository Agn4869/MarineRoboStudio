"""HTTP over a private Unix socket, with ROS 2 topic request/reply."""
import json, os, socketserver, threading, uuid
from http.server import BaseHTTPRequestHandler
from queue import Queue, Empty
import rclpy
from rclpy.executors import SingleThreadedExecutor
from std_msgs.msg import String
from planner import plan

rclpy.init()
nav=rclpy.create_node('marine_planner')
gateway=rclpy.create_node('marine_gateway')
requests=gateway.create_publisher(String,'/marine/plan_request',10)
results=nav.create_publisher(String,'/marine/plan_result',10)
pending={}


def compute(msg):
    task=json.loads(msg.data)
    try:
        reply=dict(path=plan(task),engine='ROS 2 Jazzy')
    except (ValueError,TypeError,KeyError,AttributeError,OverflowError) as error:
        reply=dict(error=str(error)[:48])
    results.publish(String(data=json.dumps(dict(id=task['id'],**reply))))


def deliver(msg):
    reply=json.loads(msg.data)
    target=pending.get(reply.pop('id'))
    if target:target.put(reply)


nav.create_subscription(String,'/marine/plan_request',compute,10)
gateway.create_subscription(String,'/marine/plan_result',deliver,10)
executor=SingleThreadedExecutor()
executor.add_node(nav)
executor.add_node(gateway)
threading.Thread(target=executor.spin,daemon=True).start()


class Handler(BaseHTTPRequestHandler):
    def log_message(self,*args):pass
    def do_POST(self):
        key=uuid.uuid4().hex
        try:
            size=int(self.headers.get('Content-Length',0))
            if not 0<size<=16384:raise ValueError()
            task=json.loads(self.rfile.read(size))
            if not isinstance(task,dict):raise ValueError()
            task['id']=key
            pending[key]=Queue()
            requests.publish(String(data=json.dumps(task)))
            reply=pending[key].get(timeout=3)
            status=422 if 'error' in reply else 200
        except (ValueError,RecursionError):
            status,reply=400,dict(error='invalid')
        except Empty:
            status,reply=503,dict(error='timeout')
        finally:
            pending.pop(key,None)
        raw=json.dumps(reply).encode()
        self.send_response(status)
        self.send_header('Content-Type','application/json')
        self.send_header('Content-Length',str(len(raw)))
        self.end_headers()
        self.wfile.write(raw)


sock='/ipc/nav.sock'
if os.path.exists(sock):os.unlink(sock)
with socketserver.UnixStreamServer(sock,Handler) as server:
    os.chmod(sock,0o666)
    server.serve_forever()

