"""A 股代码校验与交易所 / 板块识别。

规则（与 PRD 接口契约一致）：
- 600/601/603/605 → 沪市主板 ±10%；688/689 → 科创板 ±20%
- 000/001/002/003 → 深市主板 ±10%；300/301 → 创业板 ±20%
- 4、8、920 开头 → 北交所 ±30%
B 股、基金等本期不支持。
"""
import re
from typing import NamedTuple, Optional

_CODE_RE = re.compile(r"^\d{6}$")


class Market(NamedTuple):
    exchange: str  # SH | SZ | BJ
    board: str  # 主板 | 科创板 | 创业板 | 北交所
    limit_pct: int


def is_valid_code(code: str) -> bool:
    return bool(_CODE_RE.match(code or ""))


def classify(code: str) -> Optional[Market]:
    """返回交易所、板块与涨跌幅限制；不属于 A 股股票时返回 None。"""
    if not is_valid_code(code):
        return None
    p3 = code[:3]
    if p3 in ("600", "601", "603", "605"):
        return Market("SH", "主板", 10)
    if p3 in ("688", "689"):
        return Market("SH", "科创板", 20)
    if p3 in ("000", "001", "002", "003"):
        return Market("SZ", "主板", 10)
    if p3 in ("300", "301"):
        return Market("SZ", "创业板", 20)
    if code.startswith("920") or code[0] in ("4", "8"):
        return Market("BJ", "北交所", 30)
    return None
