import hashlib
import hmac
from http.client import HTTPConnection, HTTPException
import json
import os
from pathlib import Path
import re
import secrets
import shutil
import socket
import stat
import sys
import tempfile
import time
from urllib.parse import urlsplit

if not __package__:
    sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from launcher.locations import DIST
from launcher.server_records import signal0

if os.name == "nt":
    from launcher import windows_permissions


class AuthenticationFailed(Exception):
    def response(self):
        return {"ok": False, "authenticationFailed": True, "outcome": "Blocked",
                "error": "Cannot authenticate the local preview server. Check the Prevue installation and version. Do not restart the server."}


def servers():
    return Path(os.environ.get("PREVUE_HOME") or Path.home() / ".prevue") / "servers"


def private(folder, *, create=True):
    if create:
        if os.name == "nt":
            windows_permissions.make_private_directory(folder)
        else:
            folder.mkdir(mode=0o700, parents=True, exist_ok=True)
    info = folder.lstat()
    if not stat.S_ISDIR(info.st_mode):
        raise PermissionError("Prevue authentication directory must be private")
    if os.name == "nt":
        windows_permissions.check(folder, private=True)
    elif info.st_uid != os.getuid() or info.st_mode & 0o077:
        raise PermissionError("Prevue authentication directory must be private")
    return folder


def write(path, text):
    if os.name == "nt":
        temporary = path.with_name(".write-" + secrets.token_hex(16))
        output = windows_permissions.open_private_file(temporary)
    else:
        output = tempfile.NamedTemporaryFile(mode="w", encoding="utf-8", dir=path.parent, delete=False)
        temporary = Path(output.name)
    try:
        with output:
            output.write(text)
        if os.name == "nt":
            windows_permissions.replace_file(temporary, path)
        else:
            os.replace(temporary, path)
    finally:
        temporary.unlink(missing_ok=True)


def trusted(directory):
    for parent in (directory.parent, directory):
        if os.name == "nt":
            windows_permissions.make_private_tree(parent)
        else:
            parent.mkdir(mode=0o700, parents=True, exist_ok=True)
        info = parent.lstat()
        if not stat.S_ISDIR(info.st_mode):
            raise PermissionError("Unsafe Prevue server directory")
        if os.name == "nt":
            windows_permissions.check(parent, private=False)
        elif info.st_uid != os.getuid() or info.st_mode & 0o022:
            raise PermissionError("Unsafe Prevue server directory")
    return directory


def auth_root(directory):
    return private(trusted(directory) / "auth")


def private_file(path):
    info = path.lstat()
    if not stat.S_ISREG(info.st_mode):
        raise PermissionError("Unsafe Prevue authentication file")
    if os.name == "nt":
        windows_permissions.check(path, private=True)
    elif info.st_uid != os.getuid() or stat.S_IMODE(info.st_mode) != 0o600:
        raise PermissionError("Unsafe Prevue authentication file")


def read_shared_text(path):
    if os.name == "nt":
        with windows_permissions.open_shared_file(path) as stream:
            return stream.read()
    return path.read_text(encoding="utf-8")


def read_private_file(path):
    private_file(path)
    return read_shared_text(path)


def secret(path):
    key = read_private_file(path)
    if not re.fullmatch("[a-f0-9]{64}", key):
        raise ValueError("Invalid Prevue credential")
    return key


def current(directory, port):
    root = auth_root(directory)
    name = read_private_file(root / str(int(port))).strip()
    if not re.fullmatch(str(int(port)) + "-[a-f0-9]{32}", name):
        raise ValueError("Invalid Prevue session")
    folder = root / name
    return private(folder, create=False)


def selected(directory, port):
    try:
        return current(directory, port)
    except (OSError, ValueError):
        return None


def cancel_restarts(directory, port=None, checkout=None, project=None):
    root = auth_root(directory)
    for folder in root.glob("*-*"):
        if not re.fullmatch("[0-9]+-[a-f0-9]{32}", folder.name) or folder.is_symlink():
            continue
        if port and folder.name.split("-")[0] != str(int(port)):
            continue
        try:
            if not (folder / "restart").exists():
                continue
            target = json.loads((folder / "target").read_text())
            if checkout and target[0] != checkout:
                continue
            if project and target[-1] != project:
                continue
            (folder / "restart").unlink()
            shutil.rmtree(folder, ignore_errors=True)
        except (OSError, ValueError, IndexError, TypeError):
            continue


def session(directory, port, target):
    root = auth_root(directory)
    for old in root.glob("*-*"):
        if not re.fullmatch("[0-9]+-[a-f0-9]{32}", old.name) or old.is_symlink():
            continue
        try:
            owner = int((old / "owner").read_text())
            if signal0(owner) == "esrch" and not pending(old) and not pending(old, "respawn"):
                shutil.rmtree(old, ignore_errors=True)
        except (OSError, ValueError):
            pass
    try:
        folder = current(directory, port)
        if pending(folder) and (folder / "target").read_text() == target:
            (folder / "restart").unlink()
            write(folder / "owner", str(os.getpid()))
            return folder
    except (OSError, ValueError):
        pass
    folder = private(root / f"{int(port)}-{secrets.token_hex(16)}")
    write(folder / "owner", str(os.getpid()))
    write(folder / "target", target)
    for name in ("cli", "viewer"):
        write(folder / name, secrets.token_hex(32))
    return folder


def pending(folder, marker="restart"):
    try:
        return 0 <= time.time() - (folder / marker).stat().st_mtime < 120
    except OSError:
        return False


def sign(secret, prefix, data=b""):
    return hmac.new(bytes.fromhex(secret), prefix.encode() + data, hashlib.sha256).hexdigest()


def read_parts(answer, key, challenge, consume):
    sequence = 0
    while True:
        size = answer.read(4)
        if not size:
            return
        length = int.from_bytes(size, "big")
        if len(size) != 4 or length > 64 * 1024 * 1024:
            raise ValueError("Invalid frame length")
        proof = answer.read(64)
        body = answer.read(length)
        expected = sign(key, f"chunk\n{challenge}\n{sequence}\n", body)
        if len(body) != length or not hmac.compare_digest(proof, expected.encode()):
            raise ValueError("Unauthenticated frame")
        if consume(body) is False:
            return
        sequence += 1


def unused_windows_port(port):
    if os.name != "nt":
        return False
    try:
        with socket.socket() as candidate:
            candidate.setsockopt(socket.SOL_SOCKET, socket.SO_EXCLUSIVEADDRUSE, 1)
            candidate.bind(("127.0.0.1", port))
        return True
    except OSError:
        return False


def request(directory, port, path, timeout, body=None, fail=False, consume=None):
    port = int(port)
    rejected = "", "401", 22
    try:
        folder = current(directory, port)
        key = secret(folder / "cli")
    except (OSError, ValueError):
        if unused_windows_port(port):
            return "", "000", 7
        try:
            with socket.create_connection(("127.0.0.1", port), timeout):
                return rejected
        except ConnectionRefusedError:
            return "", "000", 7
        except OSError:
            return "", "000", 28
    connection = HTTPConnection("127.0.0.1", port, timeout=timeout)
    try:
        nonce = secrets.token_hex(32)
        connection.request("GET", "/server", headers={"X-Prevue-Challenge": nonce})
        hello = connection.getresponse()
        challenge, _, proof = hello.read(130).decode("ascii").partition(":")
        if hello.will_close or hello.status != 200 or not re.fullmatch("[a-f0-9]{64}", challenge) or not hmac.compare_digest(
                proof, sign(key, f"hello\n{port}\n{nonce}\n{challenge}")):
            return rejected
        connection.auto_open = False
        method = "POST" if body is not None else "GET"
        data = (body or "").encode()
        signed = sign(key, f"request\n{port}\n{challenge}\n{method}\n{path}\n", data)
        headers = {"X-Prevue-Proof": challenge + ":" + signed, "Content-Type": "application/json"}
        connection.request(method, path, body=data, headers=headers)
        answer = connection.getresponse()
        stream = consume is not None and answer.status == 200
        raw = b"" if stream else answer.read()
        expected = sign(key, f"response\n{challenge}\n{answer.status}\n", raw)
        if not hmac.compare_digest(expected, answer.getheader("X-Prevue-Reply", "")):
            return rejected
        if stream:
            read_parts(answer, key, challenge, consume)
        if fail and answer.status >= 400:
            return "", str(answer.status), 22
        return raw.decode("utf-8", "replace"), str(answer.status), 0
    except ConnectionRefusedError:
        return "", "000", 7
    except socket.timeout:
        return "", "000", 7 if unused_windows_port(port) else 28
    except PermissionError:
        return "", "000", 28
    except (OSError, HTTPException, ValueError, TypeError):
        return rejected
    finally:
        connection.close()


def viewer_file(url, prep=None):
    parsed = urlsplit(url)
    if not re.fullmatch(r"127\.0\.0\.1:[0-9]+", parsed.netloc) or parsed.scheme != "http" or parsed.path != "/":
        raise ValueError("Invalid viewer location")
    port = parsed.port
    try:
        folder = current(servers(), port)
        _, status, rc = request(servers(), port, "/server", 2)
        if status == "401" or folder != current(servers(), port):
            raise AuthenticationFailed()
        config = dict(port=port, secret=secret(folder / "viewer"), prep=prep)
    except (OSError, ValueError) as error:
        raise AuthenticationFailed() from error
    if rc:
        raise ValueError("Viewer unavailable")
    return local_page(folder, "viewer", config, parsed.query)


def local_page(folder, kind, config, query):
    name = kind + ("-" + hashlib.sha256(query.encode()).hexdigest()[:16] if query else "")
    page = folder / (name + ".html")
    if page.is_file() and kind == "viewer" and config.get("prep"):
        return page.resolve().as_uri()
    source = (DIST / "viewer" / ("local-" + kind + ".html")).read_text(encoding="utf-8")
    config["query"] = query
    write(page, source.replace("__PREVUE_ACCESS__", json.dumps(config).replace("<", "\\u003c")))
    return page.resolve().as_uri()


if __name__ == "__main__":
    folder, port, route, seconds, payload, fail = json.loads(sys.argv[1])
    raw, status, code = request(Path(folder), port, route, seconds, payload, fail)
    sys.stdout.write(raw + "\n" + status)
    sys.exit(code)
