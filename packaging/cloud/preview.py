"""Loopback preview with the same ENU planner, without ROS or managed control."""
import argparse
import json
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

from planner import plan

SITE = Path(__file__).resolve().parents[2] / 'dist' / 'cloud'


class Preview(SimpleHTTPRequestHandler):
    def do_POST(self):
        if self.path != '/api/plan':
            return self.send_error(404)
        if self.headers.get_content_type() != 'application/json':
            return self.send_error(415)
        try:
            size = int(self.headers.get('Content-Length', 0))
            if not 0 < size <= 65536:
                return self.send_error(413)
            points = plan(json.loads(self.rfile.read(size)))
        except (ValueError, KeyError, TypeError, AttributeError, OverflowError):
            return self.send_error(422)
        body = json.dumps({'engine': 'local planner', 'path': points}).encode()
        self.send_response(200)
        self.send_header('Content-Type', 'application/json')
        self.send_header('Content-Length', str(len(body)))
        self.end_headers()
        self.wfile.write(body)


if __name__ == '__main__':
    options = argparse.ArgumentParser(description=__doc__)
    options.add_argument('--port', type=int, default=8776)
    args = options.parse_args()
    if not (SITE / 'index.html').is_file():
        options.error('Build the preview with python packaging/cloud/build.py first.')
    with ThreadingHTTPServer(('127.0.0.1', args.port), partial(Preview, directory=str(SITE))) as server:
        print(f'http://127.0.0.1:{server.server_port}/?scene=team', flush=True)
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            pass
