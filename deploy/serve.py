#!/usr/bin/env python3
"""线上运行入口：一个进程、一个端口，同时提供网页（deploy/web）和接口（/api/*）。

两种模式，接口契约完全相同：
- fastapi：服务器装得上 FastAPI 时使用，与本地开发是同一套后端代码，还带 /docs 接口文档
- stdlib ：服务器没有外网、或 Python 版本过旧时自动改用，只依赖 Python 标准库（3.6+）

用法：python3 deploy/serve.py --port 21753 [--host 0.0.0.0] [--mode auto|fastapi|stdlib]
"""
import argparse
import json
import mimetypes
import os
import sys
from pathlib import Path
from urllib.parse import parse_qs, unquote, urlparse

ROOT = Path(__file__).resolve().parent.parent
WEB = (ROOT / "deploy" / "web").resolve()
sys.path.insert(0, str(ROOT / "backend"))


def _web_file(path):
    """把 URL 路径映射到 deploy/web 下的文件；找不到时回到 index.html（前端路由）。"""
    rel = unquote(path).lstrip("/")
    f = (WEB / rel).resolve()
    if rel and f.is_file() and (WEB in f.parents):
        return f
    return WEB / "index.html"


# --------------------------------------------------------------------------- FastAPI 模式
def run_fastapi(host, port):
    import uvicorn
    from fastapi.responses import FileResponse

    from app.exceptions import ApiError
    from app.main import app

    @app.get("/{path:path}", include_in_schema=False)
    async def web(path: str):
        if path.startswith("api/") or path == "api":
            raise ApiError(404, "NOT_FOUND", "接口不存在")
        f = _web_file(path)
        cache = "public, max-age=31536000, immutable" if "/assets/" in str(f) else "no-cache"
        return FileResponse(str(f), headers={"Cache-Control": cache})

    print("[qingyu] mode=fastapi  http://%s:%d" % (host, port), flush=True)
    uvicorn.run(app, host=host, port=port, log_level="info")


# --------------------------------------------------------------------------- 标准库模式
def run_stdlib(host, port):
    from http.server import BaseHTTPRequestHandler, HTTPServer
    from socketserver import ThreadingMixIn

    from app.config import APP_VERSION
    from app.exceptions import ApiError
    from app.intel import api as intel_api
    from app.services.provider import get_provider
    from app.services.windows import window_stats
    from app.utils.symbols import classify, is_valid_code

    provider = get_provider()

    def check_code(code):
        if not is_valid_code(code):
            raise ApiError(400, "INVALID_SYMBOL", "股票代码应为 6 位数字")
        if classify(code) is None:
            raise ApiError(404, "SYMBOL_NOT_FOUND", "%s 不是本系统支持的 A 股股票代码" % code)

    def q_int(qs, name, default, lo, hi):
        raw = qs.get(name, [None])[0]
        if raw is None:
            return default
        try:
            v = int(raw)
        except ValueError:
            raise ApiError(422, "VALIDATION_ERROR", "参数 %s 不合法：应为整数" % name)
        if not lo <= v <= hi:
            raise ApiError(422, "VALIDATION_ERROR", "参数 %s 不合法：应在 %d–%d 之间" % (name, lo, hi))
        return v

    def q_enum(qs, name, default, choices):
        v = qs.get(name, [default])[0]
        if v not in choices:
            raise ApiError(422, "VALIDATION_ERROR", "参数 %s 不合法：应为 %s 之一" % (name, " / ".join(choices)))
        return v

    def api(path, qs):
        parts = [p for p in path.split("/") if p][1:]  # 去掉 "api"
        if parts == ["health"]:
            return {"status": "ok", "source": provider.name, "version": APP_VERSION}
        if parts == ["indices"]:
            return provider.indices()
        if parts == ["search"]:
            q = qs.get("q", [""])[0]
            if not 1 <= len(q) <= 20:
                raise ApiError(422, "VALIDATION_ERROR", "参数 q 不合法：长度应为 1–20")
            return provider.search(q, q_int(qs, "limit", 8, 1, 20))
        if len(parts) == 2 and parts[0] == "quote":
            check_code(parts[1])
            return provider.quote(parts[1])
        if len(parts) == 2 and parts[0] == "kline":
            check_code(parts[1])
            period = q_enum(qs, "period", "daily", ("daily", "weekly", "monthly"))
            adjust = q_enum(qs, "adjust", "qfq", ("qfq", "hfq", "none"))
            return provider.kline(parts[1], period, adjust, q_int(qs, "limit", 120, 30, 500))
        if len(parts) == 3 and parts[0] == "sector" and parts[2] == "windows":
            return window_stats(provider, parts[1])
        if len(parts) == 2 and parts[0] == "sector":
            return provider.sector(parts[1], qs.get("l2", [None])[0] or None)
        if parts == ["intel"]:
            g = lambda k, d: qs.get(k, [d])[0]  # noqa: E731
            return intel_api.query(g("query", ""), g("source", "all"), g("sort", "time"), g("view", "clean"))
        if len(parts) == 3 and parts[:2] == ["intel", "sector"]:
            return intel_api.sector(parts[2])
        raise ApiError(404, "NOT_FOUND", "接口不存在")

    def api_post(path, body):
        parts = [p for p in path.split("/") if p][1:]
        if parts == ["intel", "fetch"]:
            return intel_api.fetch(body)
        raise ApiError(404, "NOT_FOUND", "接口不存在")

    class Handler(BaseHTTPRequestHandler):
        server_version = "qingyu"

        def _send(self, status, body, ctype, cache="no-cache"):
            self.send_response(status)
            self.send_header("Content-Type", ctype)
            self.send_header("Content-Length", str(len(body)))
            self.send_header("Cache-Control", cache)
            self.end_headers()
            if self.command != "HEAD":
                self.wfile.write(body)

        def _json(self, status, payload):
            body = json.dumps(payload, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
            self._send(status, body, "application/json; charset=utf-8")

        def do_GET(self):
            u = urlparse(self.path)
            path = unquote(u.path)
            if path == "/api" or path.startswith("/api/"):
                try:
                    self._json(200, api(path, parse_qs(u.query)))
                except ApiError as e:
                    self._json(e.status, {"error": {"code": e.code, "message": e.message}})
                except Exception as e:  # noqa: BLE001
                    sys.stderr.write("[qingyu] error: %r\n" % e)
                    self._json(500, {"error": {"code": "INTERNAL_ERROR", "message": "服务器内部错误"}})
                return
            f = _web_file(u.path)
            ctype = mimetypes.guess_type(str(f))[0] or "application/octet-stream"
            if ctype.startswith("text/") or ctype in ("application/javascript", "image/svg+xml"):
                ctype += "; charset=utf-8"
            cache = "public, max-age=31536000, immutable" if "/assets/" in str(f) else "no-cache"
            self._send(200, f.read_bytes(), ctype, cache)

        do_HEAD = do_GET

        def do_POST(self):
            path = unquote(urlparse(self.path).path)
            try:
                n = int(self.headers.get("Content-Length") or 0)
                body = json.loads(self.rfile.read(n).decode("utf-8") or "{}") if n else {}
                self._json(200, api_post(path, body))
            except ApiError as e:
                self._json(e.status, {"error": {"code": e.code, "message": e.message}})
            except ValueError:
                self._json(422, {"error": {"code": "VALIDATION_ERROR", "message": "请求体不是合法的 JSON"}})
            except Exception as e:  # noqa: BLE001
                sys.stderr.write("[qingyu] error: %r\n" % e)
                self._json(500, {"error": {"code": "INTERNAL_ERROR", "message": "服务器内部错误"}})

        def log_message(self, fmt, *args):
            sys.stderr.write("[qingyu] %s - %s\n" % (self.address_string(), fmt % args))

    class Server(ThreadingMixIn, HTTPServer):
        daemon_threads = True
        allow_reuse_address = True

    mimetypes.add_type("application/javascript", ".js")
    mimetypes.add_type("text/css", ".css")
    mimetypes.add_type("image/svg+xml", ".svg")
    srv = Server((host, port), Handler)
    print("[qingyu] mode=stdlib  http://%s:%d" % (host, port), flush=True)
    try:
        srv.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        srv.server_close()


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--host", default="0.0.0.0")
    ap.add_argument("--port", type=int, default=int(os.getenv("PORT", "21753")))
    ap.add_argument("--mode", choices=("auto", "fastapi", "stdlib"), default="auto")
    a = ap.parse_args()
    if not (WEB / "index.html").is_file():
        sys.exit("[qingyu] 找不到网页文件：%s" % WEB)
    mode = a.mode
    if mode == "auto":
        try:
            import fastapi  # noqa: F401
            import uvicorn  # noqa: F401
            mode = "fastapi"
        except Exception:
            mode = "stdlib"
    (run_fastapi if mode == "fastapi" else run_stdlib)(a.host, a.port)


if __name__ == "__main__":
    main()
