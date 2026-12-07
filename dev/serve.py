"""Local dev server that disables browser caching, so edits to CSS/JS always show on refresh.

Run from the project root: python3 dev/serve.py [port]   (default 8000), or: npm run serve
"""
import http.server
import sys


class Server(http.server.ThreadingHTTPServer):
    # The default backlog is 5, so a browser opening a burst of connections (or parallel test workers) gets
    # intermittent "connection reset" errors on css/js/images. A larger queue makes local testing reliable.
    request_queue_size = 128


class NoCacheHandler(http.server.SimpleHTTPRequestHandler):
    def end_headers(self):
        self.send_header('Cache-Control', 'no-store, must-revalidate')
        self.send_header('Expires', '0')
        super().end_headers()


if __name__ == '__main__':
    port = int(sys.argv[1]) if len(sys.argv) > 1 else 8000
    print(f'Serving http://localhost:{port} (no-cache)')
    Server(('', port), NoCacheHandler).serve_forever()
