import os,json
from http.server import ThreadingHTTPServer,BaseHTTPRequestHandler
from pathlib import Path
from mimetypes import guess_type
from coast import map_geometry
class Page(BaseHTTPRequestHandler):
    def do_GET(self):
        if self.headers.get('Host')!='127.0.0.1:18765':return self.send_error(403)
        path=self.path.split('?')[0].lstrip('/') or 'index.html'
        if path=='config.json':
            raw=json.dumps(dict(key=os.environ['MARINE_KEY'],geo=map_geometry(),
                course=json.loads(Path('harbor_course.json').read_text()))).encode()
        else:
            base=Path('web').resolve()
            if path.startswith('scene/'):
                base=Path('../../dist/MarineSIM/scene').resolve();path=path[6:]
            file=(base/path).resolve()
            if not file.is_relative_to(base) or not file.is_file():return self.send_error(404)
            raw=file.read_bytes()
        self.send_response(200)
        self.send_header('Content-Type',guess_type(path)[0] or 'application/octet-stream')
        self.send_header('Content-Length',str(len(raw)))
        self.send_header('Cache-Control','no-store')
        self.send_header('X-Frame-Options','SAMEORIGIN')
        self.end_headers();self.wfile.write(raw)
ThreadingHTTPServer(('127.0.0.1',18765),Page).serve_forever()
