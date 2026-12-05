"""测试一律用模拟行情，不联网。必须在导入 app 之前设置。"""
import os

os.environ["DATA_SOURCE"] = "mock"
