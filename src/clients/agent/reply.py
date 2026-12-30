import json
from typing import NamedTuple


class Reply(NamedTuple):
    text: str
    code: int = 0
    log: str = ""


def respond(data, code=0, log=""):
    return Reply(json.dumps(data, ensure_ascii=False) if isinstance(data, dict) else data, code, log)


def error(message, code=2, **fields):
    return respond(dict(ok=False, error=message, **fields), code)
