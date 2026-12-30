import json
from pathlib import Path
import sys
from typing import NamedTuple

WORKER = Path(__file__).with_name("worker.py")
AGENT = "agent"


class Call(NamedTuple):
    cwd: str
    lang: str = ""
    detail: bool = False
    mcp: bool = False
    by: str = AGENT
    port_base: int = 8791
    preparation: str = ""
    background: str = ""
    jdk: tuple = ()


def worker_argv(call, command, arguments, port="", key=""):
    return [sys.executable, str(WORKER), json.dumps({"command": command, "arguments": arguments, "port": port, "key": key,
                                                     "call": call._asdict()}, ensure_ascii=False)]
