#!/usr/bin/env python3
"""Slow HTTP download source for testing offline downloads (127.0.0.1:5398).

Usage in WSL:
  wsl.exe -e bash -lc "nohup python3 /mnt/d/Projects/openlist-web/scripts/slow-server.py >/tmp/olw-slow.log 2>&1 &"
Stop:
  wsl.exe -e bash -lc "pkill -f slow-server.py"
"""
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import parse_qs, quote, urlparse
import time


class Handler(BaseHTTPRequestHandler):
    def log_message(self, fmt, *args):
        pass

    def _send_slow_headers(self, size: int, cd: str):
        self.send_response(200)
        self.send_header("Content-Type", "application/octet-stream")
        self.send_header("Content-Length", str(size))
        if cd:
            self.send_header("Content-Disposition", f"attachment; filename*=UTF-8''{quote(cd)}")
        self.end_headers()

    def _parse_slow(self):
        q = parse_qs(urlparse(self.path).query)
        size = max(0, int(q.get("size", ["100000"])[0]))
        secs = max(0.0, float(q.get("secs", ["4"])[0]))
        cd = q.get("cd", [""])[0]
        return size, secs, cd

    def do_HEAD(self):
        p = urlparse(self.path).path
        if p == "/slow":
            size, _, cd = self._parse_slow()
            self._send_slow_headers(size, cd)
        elif p == "/404":
            self.send_response(404)
            self.end_headers()
        elif p == "/hang":
            time.sleep(3600)
        else:
            self.send_response(404)
            self.end_headers()

    def do_GET(self):
        p = urlparse(self.path).path
        if p == "/slow":
            size, secs, cd = self._parse_slow()
            self._send_slow_headers(size, cd)
            chunks = 20
            base, rem = divmod(size, chunks)
            pause = secs / chunks if chunks else 0.0
            try:
                for i in range(chunks):
                    n = base + (1 if i < rem else 0)
                    if n:
                        self.wfile.write(b"x" * n)
                        self.wfile.flush()
                    if pause > 0:
                        time.sleep(pause)
            except (BrokenPipeError, ConnectionResetError):
                pass
        elif p == "/hang":
            try:
                time.sleep(3600)
            except Exception:
                pass
        else:
            self.send_response(404)
            self.end_headers()


if __name__ == "__main__":
    server = ThreadingHTTPServer(("127.0.0.1", 5398), Handler)
    server.serve_forever()
