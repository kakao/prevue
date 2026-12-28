import json
from pathlib import Path
import sys

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "src"))
from launcher import auth


def request(port, path, body=None, timeout=10, home=None):
    payload = json.dumps(body) if body is not None else None
    directory = home / "servers" if home else auth.servers()
    text, status, code = auth.request(directory, port, path, timeout, payload)
    if code:
        raise OSError(f"Prevue {path} on {port} failed ({status})")
    return json.loads(text)


def stream(port, path, consume):
    _, status, code = auth.request(auth.servers(), port, path, 30, consume=consume)
    if code or status != "200":
        raise OSError(f"Prevue stream on {port} failed ({status})")


if __name__ == "__main__":
    stream(sys.argv[1], sys.argv[2], sys.stdout.buffer.write)
