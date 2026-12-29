import json
import os
from pathlib import Path
import sys

from dev_client import checkout, emit


def warmup():
    gradle = Path(os.environ.get("GRADLE_USER_HOME") or Path.home() / ".gradle")
    if any(path.is_file() for path in (gradle / "init.d").glob("*")):
        sys.exit(f"{gradle}/init.d 에 init 스크립트가 있다")
    arguments = json.load(sys.stdin)
    return emit(checkout("warmup", dict(arguments, noOpen=True)))


if __name__ == "__main__":
    sys.exit(warmup())
