"""Start the local MarineRoboStudio site on loopback. Python 3.9+."""
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from threading import Timer
import webbrowser


class Preview(ThreadingHTTPServer):
    request_queue_size = 128


class Handler(SimpleHTTPRequestHandler):
    def end_headers(self):
        # Allow 304 responses after edits and on browser reloads.
        self.send_header("Cache-Control", "no-cache")
        super().end_headers()

    def log_message(self, fmt, *args):
        if len(args) > 1 and str(args[0]).startswith("GET") and args[1] == "200":
            return
        super().log_message(fmt, *args)


if __name__ == "__main__":
    root = Path(__file__).resolve().parent
    if not (root / "index.html").exists():
        root = root.parents[1] / "dist/cloud"
    if not (root / "index.html").exists():
        raise SystemExit("Build the cloud site first or unpack the web archive.")
    address = "http://127.0.0.1:8776/"
    with Preview(("127.0.0.1", 8776), partial(Handler, directory=str(root))) as server:
        print("MarineRoboStudio", address, " (Ctrl+C to stop)")
        Timer(.2, webbrowser.open, (address,)).start()
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            pass
