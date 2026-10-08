"""A pass-through proxy for the local UI tours that can hold chosen API calls
back, so a test sees the screen a slow network shows (the inbox before its
list arrives, a chat before its messages). LOCAL backends only.

  delay_proxy.py <listen-port> <backend-port>

Every request is forwarded to 127.0.0.1:<backend-port> as is. A test sets a
delay with  POST /__delay  {"prefix": "/api/v1/conversations", "ms": 3000}
(requests whose path starts with the prefix wait that long first; "ms": 0
removes it), or by account with  {"user": "arjunmehta", "ms": 8000}  (every
request whose bearer JWT names that username, its logout aside — requests
still on their way when it logs out), and clears them all with
POST /__delay/reset.
"""
import base64
import http.client
import json
import sys
import threading
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

DELAYS = {}
USER_DELAYS = {}
LOCK = threading.Lock()
HOP = {'connection', 'keep-alive', 'proxy-authenticate', 'proxy-authorization', 'te', 'trailers',
       'transfer-encoding', 'upgrade'}


class Proxy(BaseHTTPRequestHandler):
    protocol_version = 'HTTP/1.1'

    def log_message(self, *args):
        pass

    def _control(self):
        length = int(self.headers.get('Content-Length') or 0)
        body = json.loads(self.rfile.read(length) or b'{}')
        with LOCK:
            if self.path == '/__delay/reset':
                DELAYS.clear()
                USER_DELAYS.clear()
            elif 'user' in body:
                if body.get('ms', 0) > 0:
                    USER_DELAYS[body['user']] = body['ms']
                else:
                    USER_DELAYS.pop(body['user'], None)
            elif body.get('ms', 0) > 0:
                DELAYS[body['prefix']] = body['ms']
            else:
                DELAYS.pop(body.get('prefix', ''), None)
            state = json.dumps({'paths': DELAYS, 'users': USER_DELAYS}).encode()
        self.send_response(200)
        self.send_header('Content-Type', 'application/json')
        self.send_header('Content-Length', str(len(state)))
        self.end_headers()
        self.wfile.write(state)

    def _forward(self):
        if self.path.startswith('/__delay'):
            return self._control()
        user = self._jwt_username()
        with LOCK:
            wait = max([ms for prefix, ms in DELAYS.items() if self.path.startswith(prefix)], default=0)
            if user in USER_DELAYS and not self.path.startswith('/api/v1/auth/logout'):
                wait = max(wait, USER_DELAYS[user])
        if wait:
            time.sleep(wait / 1000)
        length = int(self.headers.get('Content-Length') or 0)
        body = self.rfile.read(length) if length else None
        headers = {k: v for k, v in self.headers.items() if k.lower() not in HOP and k.lower() != 'host'}
        upstream = http.client.HTTPConnection('127.0.0.1', BACKEND_PORT, timeout=60)
        try:
            upstream.request(self.command, self.path, body=body, headers=headers)
            reply = upstream.getresponse()
            data = reply.read()
        except Exception as error:  # the backend is down: say so, don't hang
            data = json.dumps({'error': 'ProxyUpstream', 'message': str(error)}).encode()
            self.send_response(502)
            self.send_header('Content-Type', 'application/json')
            self.send_header('Content-Length', str(len(data)))
            self.end_headers()
            self.wfile.write(data)
            return
        finally:
            upstream.close()
        self.send_response(reply.status)
        for key, value in reply.getheaders():
            if key.lower() not in HOP and key.lower() != 'content-length':
                self.send_header(key, value)
        self.send_header('Content-Length', str(len(data)))
        self.end_headers()
        if self.command != 'HEAD':
            self.wfile.write(data)

    def _jwt_username(self):
        auth = self.headers.get('Authorization') or ''
        parts = auth.replace('Bearer ', '').split('.')
        if len(parts) < 2:
            return None
        try:
            payload = parts[1] + '=' * (-len(parts[1]) % 4)
            return json.loads(base64.urlsafe_b64decode(payload)).get('username')
        except Exception:
            return None

    do_GET = do_POST = do_PUT = do_PATCH = do_DELETE = do_HEAD = do_OPTIONS = _forward


if __name__ == '__main__':
    LISTEN_PORT, BACKEND_PORT = int(sys.argv[1]), int(sys.argv[2])
    ThreadingHTTPServer(('127.0.0.1', LISTEN_PORT), Proxy).serve_forever()
