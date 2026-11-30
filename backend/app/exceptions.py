"""业务异常（不依赖 FastAPI，部署时的标准库服务器也能复用）。"""


class ApiError(Exception):
    def __init__(self, status: int, code: str, message: str):
        super().__init__(message)
        self.status, self.code, self.message = status, code, message


class UpstreamError(ApiError):
    def __init__(self, message: str = "上游数据源无响应"):
        super().__init__(502, "UPSTREAM_ERROR", message)
