"""极简 TTL 内存缓存（单进程足够；多实例部署时换成 Redis）。"""
import time
from typing import Any, Callable, Dict, Tuple


class TTLCache:
    def __init__(self):
        self._d: Dict[str, Tuple[float, Any]] = {}

    def get_or_set(self, key: str, ttl: float, fn: Callable[[], Any]) -> Any:
        hit = self._d.get(key)
        now = time.time()
        if hit and hit[0] > now:
            return hit[1]
        val = fn()
        self._d[key] = (now + ttl, val)
        return val
