"""A phone's view of production media, for the simulator.

GET /api/v1/media/<key>  -> (latency) 302 to /s3/<key>, as the API does
GET /s3/<key>            -> (latency) the real bytes from production S3, Range
                            honoured, streamed under ONE bandwidth budget
                            shared by every connection (a phone has one link)
GET /dead/<key>          -> connection refused-like failure (dead host stand-in)

Usage: mobile_proxy.py <port> <latency-ms> <kbit/s or 0 for unlimited> <log>
"""
import sys, time, threading, urllib.request, urllib.error
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

PORT, LAT, KBPS, LOG = int(sys.argv[1]), int(sys.argv[2]) / 1000, int(sys.argv[3]), sys.argv[4]
API = "https://api.lokips.com/api/v1/media/"
log = open(LOG, "a", buffering=1)
lock = threading.Lock()
signed = {}          # key -> (presigned url, minted at)
bucket = [0.0, time.time()]  # shared token bucket: bytes available, last refill


def presigned(key):
    with lock:
        hit = signed.get(key)
        if hit and time.time() - hit[1] < 2400:
            return hit[0]
    class NoRedirect(urllib.request.HTTPRedirectHandler):
        def redirect_request(self, *a, **k):
            return None
    opener = urllib.request.build_opener(NoRedirect)
    try:
        opener.open(API + key, timeout=20)
    except urllib.error.HTTPError as e:
        if e.code in (301, 302):
            loc = e.headers["Location"]
            with lock:
                signed[key] = (loc, time.time())
            return loc
        raise
    raise RuntimeError("no redirect")


def spend(n):
    """Blocks until n bytes fit the shared budget."""
    if KBPS <= 0:
        return
    rate = KBPS * 1000 / 8  # bytes per second
    while True:
        with lock:
            now = time.time()
            bucket[0] = min(rate * 0.25, bucket[0] + (now - bucket[1]) * rate)
            bucket[1] = now
            if bucket[0] >= n:
                bucket[0] -= n
                return
            wait = (n - bucket[0]) / rate
        time.sleep(min(wait, 0.05))


class H(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"

    def do_GET(self):
        t0 = time.time()
        rng = self.headers.get("Range")
        time.sleep(LAT)
        if self.path.startswith("/api/v1/media/"):
            key = self.path[len("/api/v1/media/"):]
            self.send_response(302)
            self.send_header("Location", f"http://127.0.0.1:{PORT}/s3/{key}")
            self.send_header("Cache-Control", "public, max-age=3000")
            self.send_header("Content-Length", "0")
            self.end_headers()
            log.write(f"{t0:.3f} 302 {key} range={rng}\n")
            return
        if self.path.startswith("/dead/"):
            self.close_connection = True
            self.connection.shutdown(2)
            log.write(f"{t0:.3f} DEAD {self.path}\n")
            return
        if not self.path.startswith("/s3/"):
            self.send_error(404)
            return
        key = self.path[len("/s3/"):]
        req = urllib.request.Request(presigned(key), headers={"Range": rng} if rng else {})
        try:
            up = urllib.request.urlopen(req, timeout=30)
        except urllib.error.HTTPError as e:
            up = e
        self.send_response(up.status if hasattr(up, "status") else up.code)
        for h in ("Content-Type", "Content-Length", "Content-Range", "Accept-Ranges", "ETag", "Last-Modified"):
            v = up.headers.get(h)
            if v:
                self.send_header(h, v)
        self.end_headers()
        sent = 0
        try:
            while True:
                chunk = up.read(16384)
                if not chunk:
                    break
                spend(len(chunk))
                self.wfile.write(chunk)
                sent += len(chunk)
        except (BrokenPipeError, ConnectionResetError):
            pass
        finally:
            up.close()
        log.write(f"{t0:.3f} S3 {key} range={rng} sent={sent} in {time.time()-t0:.2f}s\n")

    def log_message(self, *a):
        pass


ThreadingHTTPServer(("127.0.0.1", PORT), H).serve_forever()
