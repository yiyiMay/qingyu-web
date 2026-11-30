"""统一错误体：{"error": {"code": "...", "message": "..."}}"""
from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from starlette.exceptions import HTTPException as StarletteHTTPException


from .exceptions import ApiError, UpstreamError  # noqa: F401  （向后兼容的导出）


def _body(code: str, message: str) -> dict:
    return {"error": {"code": code, "message": message}}


def install(app: FastAPI) -> None:
    @app.exception_handler(ApiError)
    async def _api(_: Request, e: ApiError):
        return JSONResponse(status_code=e.status, content=_body(e.code, e.message))

    @app.exception_handler(RequestValidationError)
    async def _validation(_: Request, e: RequestValidationError):
        first = e.errors()[0] if e.errors() else {}
        where = ".".join(str(x) for x in first.get("loc", []) if x not in ("query", "path"))
        msg = f"参数 {where} 不合法：{first.get('msg', '')}".strip()
        return JSONResponse(status_code=422, content=_body("VALIDATION_ERROR", msg))

    @app.exception_handler(StarletteHTTPException)
    async def _http(_: Request, e: StarletteHTTPException):
        code = "NOT_FOUND" if e.status_code == 404 else "HTTP_ERROR"
        return JSONResponse(status_code=e.status_code, content=_body(code, str(e.detail)))

    @app.exception_handler(Exception)
    async def _unknown(_: Request, e: Exception):
        return JSONResponse(status_code=500, content=_body("INTERNAL_ERROR", "服务器内部错误"))
