"""Static file server with HTTP Range support (AVFoundation needs it — plain
`python3 -m http.server` ignores Range, so every video fails to load), for
the local UI tests. Usage: serve_clips.py <dir> <port> [latency-ms] [kbps]

The two optional numbers make it a slow phone network: each request waits
latency-ms before answering, and the bytes go out at about kbps kilobytes a
second (the feed-video test, where a clip loads for seconds)."""
import os, re, sys, time
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from functools import partial

LATENCY_S = 0.0
BYTES_PER_S = 0

class RangeHandler(SimpleHTTPRequestHandler):
    def send_head(self):
        if LATENCY_S:
            time.sleep(LATENCY_S)
        path = self.translate_path(self.path)
        if not os.path.isfile(path):
            return super().send_head()
        size = os.path.getsize(path)
        m = re.match(r'bytes=(\d*)-(\d*)$', self.headers.get('Range', '') or '')
        f = open(path, 'rb')
        ctype = self.guess_type(path)
        if not m:
            self.send_response(200)
            self.send_header('Content-Type', ctype)
            self.send_header('Content-Length', str(size))
            self.send_header('Accept-Ranges', 'bytes')
            self.end_headers()
            self.range = (0, size - 1)
            return f
        start = int(m.group(1)) if m.group(1) else max(0, size - int(m.group(2)))
        end = int(m.group(2)) if m.group(1) and m.group(2) else size - 1
        end = min(end, size - 1)
        self.send_response(206)
        self.send_header('Content-Type', ctype)
        self.send_header('Content-Range', f'bytes {start}-{end}/{size}')
        self.send_header('Content-Length', str(end - start + 1))
        self.send_header('Accept-Ranges', 'bytes')
        self.end_headers()
        self.range = (start, end)
        return f

    def copyfile(self, source, outputfile):
        start, end = getattr(self, 'range', (0, None))
        source.seek(start)
        remaining = None if end is None else end - start + 1
        while remaining is None or remaining > 0:
            chunk = source.read(64 * 1024 if remaining is None else min(64 * 1024, remaining))
            if not chunk:
                break
            outputfile.write(chunk)
            if BYTES_PER_S:
                time.sleep(len(chunk) / BYTES_PER_S)
            if remaining is not None:
                remaining -= len(chunk)

if __name__ == '__main__':
    directory, port = sys.argv[1], int(sys.argv[2])
    if len(sys.argv) > 3:
        LATENCY_S = int(sys.argv[3]) / 1000
    if len(sys.argv) > 4:
        BYTES_PER_S = int(sys.argv[4]) * 1024
    ThreadingHTTPServer(('127.0.0.1', port), partial(RangeHandler, directory=directory)).serve_forever()
