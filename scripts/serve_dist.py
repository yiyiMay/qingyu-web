"""没有 Node.js 时的备用方案：用 Python 托管预构建的前端（frontend/dist），支持前端路由刷新。

用法：python scripts/serve_dist.py <dist 目录> [端口]
"""
import functools
import http.server
import os
import sys


class SPAHandler(http.server.SimpleHTTPRequestHandler):
    def send_head(self):
        path = self.translate_path(self.path.split("?", 1)[0])
        if not os.path.exists(path):  # /s/600519 等前端路由 → index.html
            self.path = "/index.html"
        return super().send_head()

    def log_message(self, fmt, *args):
        sys.stderr.write("[web] " + fmt % args + "\n")


def main():
    root = os.path.abspath(sys.argv[1] if len(sys.argv) > 1 else "frontend/dist")
    port = int(sys.argv[2]) if len(sys.argv) > 2 else 5173
    handler = functools.partial(SPAHandler, directory=root)
    with http.server.ThreadingHTTPServer(("localhost", port), handler) as srv:
        print(f"serving {root} on http://localhost:{port}")
        srv.serve_forever()


if __name__ == "__main__":
    main()
