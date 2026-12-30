import functools
import hmac
import io
import secrets
import threading
import json
import os
from pathlib import Path
import re
import shutil
import signal
import subprocess
import sys
import tempfile
import time
import uuid
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import urlencode, urlsplit


if not __package__:
    sys.path.insert(0, str(Path(os.path.abspath(__file__)).parents[1]))

from launcher import auth
from launcher.call import worker_argv
from launcher.locations import DIST, ROOT


def viewer_dir():
    return DIST / "viewer"

SERVER_WAIT = float(os.environ.get("PREVUE_PREPARATION_WAIT") or 10)


@functools.cache
def dictionary():
    try:
        return json.loads((viewer_dir() / "strings/en.json").read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return {}


def say(key, **slots):
    text = dictionary().get(key, key)
    for name, value in slots.items():
        text = text.replace("{" + name + "}", value)
    return text


def failure(directory, error):
    key = next((k for k in ("prep.stopped", "prep.render.cannot", "prep.result.unreadable") if say(k) == error), None)
    return update_state(directory, phase="failure", error=error, errorKey=key, finished=time.time())


def language(lang):
    return {"lang": lang} if lang else {}


def read_state(directory):
    return json.loads((Path(directory) / "state.json").read_text(encoding="utf-8"))


def update_state(directory, **changes):
    directory = Path(directory)
    state = dict(read_state(directory), **changes)
    temporary = directory / (uuid.uuid4().hex + ".tmp")
    temporary.write_text(json.dumps(state, ensure_ascii=False), encoding="utf-8")
    temporary.replace(directory / "state.json")
    return state


def read_server(url, timeout):
    parsed = urlsplit(url)
    raw, _, rc = auth.request(auth.servers(), parsed.port, parsed.path, timeout, fail=True)
    if rc:
        raise OSError("Server not authenticated")
    return io.StringIO(raw)


def handoff(state):
    base = state.get("server", "")
    if not re.fullmatch(r"http://127\.0\.0\.1:\d+/", base):
        return None
    try:
        with read_server(base + "identity", timeout=.2) as response:
            status = json.load(response)
        if status.get("root") != str(ROOT):
            return None
    except (OSError, ValueError):
        return None
    query = {key: state[key] for key in ("file", "started", "id")}
    if state.get("status"):
        query["preparationStatus"] = state["status"]
    if state.get("phase") and state["phase"] != "failure":
        query["phase"] = state["phase"]
    return base + "?" + urlencode(dict(query, prepare="1", **language(state.get("lang"))))


def checked(directory):
    auth.trusted(directory.parent)
    return auth.private(directory)


def serve(directory):
    directory = checked(Path(directory))
    state = read_state(directory)
    deadline = time.monotonic() + 1800
    acknowledged = None

    key = secrets.token_hex(32)
    auth.write(directory / "viewer", key)
    challenges = {}
    lock = threading.Lock()

    class Handler(BaseHTTPRequestHandler):
        def log_message(self, *_):
            pass

        def end_headers(self):
            self.send_header("Cache-Control", "no-store")
            super().end_headers()

        def accepts(self):
            if (self.path != "/viewer/request" or self.headers.get_all("Host") != [f"127.0.0.1:{server.server_port}"]
                    or self.headers.get_all("Origin") != ["null"]):
                self.send_error(403)
                return False
            return True

        def do_OPTIONS(self):
            if not self.accepts():
                return
            self.send_response(204)
            self.send_header("Access-Control-Allow-Origin", "null")
            self.send_header("Access-Control-Allow-Methods", "POST")
            self.send_header("Access-Control-Allow-Headers", "Content-Type, X-Prevue-Challenge, X-Prevue-Proof")
            self.end_headers()

        def do_GET(self):
            if urlsplit(self.path).path == "/":
                self.reply("이 탭은 인증되지 않았어요. 에이전트에게 Prevue 뷰어를 다시 열어 달라고 요청하세요. This tab is not authenticated. Ask your agent to reopen the Prevue viewer.".encode(), status=401)
            else:
                self.send_error(404)

        def reply(self, data, challenge=None, status=200):
            self.send_response(status)
            self.send_header("Content-Type", "application/json" if challenge else "text/plain; charset=utf-8")
            self.send_header("Content-Length", str(len(data)))
            if status == 200:
                self.send_header("Access-Control-Allow-Origin", "null")
                self.send_header("Access-Control-Expose-Headers", "X-Prevue-Reply")
            if challenge:
                self.send_header("X-Prevue-Reply", auth.sign(key, f"response\n{challenge}\n200\n", data))
            self.end_headers()
            self.wfile.write(data)

        def do_POST(self):
            nonlocal acknowledged
            if not self.accepts():
                return
            port = server.server_port
            if self.headers.get_content_type() != "application/json":
                self.send_error(415)
                return
            nonce = self.headers.get("X-Prevue-Challenge", "")
            if re.fullmatch("[a-f0-9]{64}", nonce):
                challenge = secrets.token_hex(32)
                with lock:
                    if len(challenges) >= 256:
                        del challenges[next(iter(challenges))]
                    challenges[challenge] = time.monotonic()
                proof = auth.sign(key, f"hello\n{port}\n{nonce}\n{challenge}")
                self.reply((challenge + ":" + proof).encode())
                return
            challenge, _, proof = self.headers.get("X-Prevue-Proof", "").partition(":")
            with lock:
                started = challenges.pop(challenge, None)
            if started is None or time.monotonic() - started > 10 or self.headers.get("Content-Length") != "2":
                self.send_error(401)
                return
            body = self.rfile.read(2)
            expected = auth.sign(key, f"request\n{port}\n{challenge}\nPOST\n/viewer/request\n", body)
            if body != b"{}" or not hmac.compare_digest(expected.encode(), proof.encode()):
                self.send_error(401)
                return
            current = read_state(directory)
            if not current.get("finished") and not process_alive(current["owner"]):
                current = failure(directory, say("prep.stopped"))
            current["status"] = f"http://127.0.0.1:{port}/preparation/{state['id']}"
            destination = handoff(current)
            if destination:
                try:
                    current["viewer"] = auth.viewer_file(destination, dict(port=port, secret=key, id=state["id"]))
                    acknowledged = time.monotonic()
                except auth.AuthenticationFailed as error:
                    current = update_state(directory, phase="failure", error=error.response()["error"], server="", finished=time.time())
                except (OSError, ValueError):
                    pass
            self.reply(json.dumps(current, ensure_ascii=False).encode(), challenge)

    server = ThreadingHTTPServer(("127.0.0.1", 0), Handler)
    server.timeout = .5
    server.daemon_threads = True
    auth.write(directory / "server.json", json.dumps({"port": server.server_port, "pid": os.getpid()}))
    try:
        while time.monotonic() < deadline:
            server.handle_request()
            current = read_state(directory)
            if current.get("finished") and acknowledged is not None and time.monotonic() - acknowledged > 10:
                break
            if current.get("finished") and time.time() - current["finished"] > 600:
                break
    finally:
        server.server_close()
        shutil.rmtree(directory)


def process_alive(pid):
    try:
        os.kill(pid, 0)
        return True
    except ProcessLookupError:
        return False


def target_file(mode, given):
    file = given.get("file") or (given.get("show", "").split("#")[0] if mode == "start" else "")
    return str(Path(file).resolve()) if file and (mode == "warmup" or Path(file).exists()) else file


def open_browser(url, disabled, directory=None):
    if disabled or os.environ.get("CODEX_SANDBOX") == "seatbelt":
        return False
    command = shutil.which("open") or shutil.which("xdg-open")
    if not command:
        return False
    try:
        if directory:
            checked(directory)
            parsed = urlsplit(url)
            config = dict(port=parsed.port, secret=auth.secret(directory / "viewer"))
            url = auth.local_page(directory, "prepare", config, parsed.query)
        else:
            url = auth.viewer_file(url)
        return subprocess.run([command, url], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL).returncode == 0
    except (OSError, ValueError):
        return False


def result_of(output):
    for line in reversed(output.splitlines()):
        try:
            value = json.loads(line)
            if isinstance(value, dict):
                return value
        except ValueError:
            pass
    return {"ok": False, "error": say("prep.result.unreadable")}


def stop_servers():
    home = Path(os.environ.get("PREVUE_HOME", str(Path.home() / ".prevue")))
    for directory in (home / "preparations").glob("request-*"):
        try:
            if read_state(directory).get("root") != str(ROOT):
                continue
            info = json.loads((directory / "server.json").read_text())
            process = subprocess.run(["ps", "-p", str(info["pid"]), "-o", "args="], capture_output=True, text=True).stdout
            if str(Path(__file__).resolve()) not in process or " serve " not in process or str(directory) not in process:
                continue
            os.kill(info["pid"], signal.SIGTERM)
            shutil.rmtree(directory)
        except (OSError, ValueError):
            pass


def reattaching(mode, port):
    marker = Path(os.environ.get("PREVUE_HOME", str(Path.home() / ".prevue"))) / "servers" / ("reattach-" + port)
    if mode == "start":
        try:
            fresh = time.time() - float(marker.read_text().strip()) < 120
        except (OSError, ValueError):
            return False
        marker.unlink(missing_ok=True)
        return fresh
    try:
        with read_server("http://127.0.0.1:%s/status" % port, timeout=2) as response:
            return (json.load(response).get("viewers") or 0) > 0
    except (OSError, ValueError):
        return False


def reattached(viewer, wait=8):
    viewer = (viewer or "").split("?")[0]
    if not viewer or not re.fullmatch(r"http://127\.0\.0\.1:\d+/", viewer):
        return False
    deadline = time.monotonic() + wait
    while time.monotonic() < deadline:
        try:
            with read_server(viewer + "status", timeout=2) as response:
                if (json.load(response).get("viewers") or 0) > 0:
                    return True
        except (OSError, ValueError):
            pass
        time.sleep(.25)
    return False


def start_arguments(result, file):
    return {"classpath": result["classpath"], "resourcesFrom": result.get("resourcesClasspath"), "show": file, "noOpen": True}


def run(mode, port, given, call):
    home = Path(os.environ.get("PREVUE_HOME", str(Path.home() / ".prevue")))
    parent = auth.trusted(home / "preparations")
    directory = Path(tempfile.mkdtemp(prefix="request-", dir=parent))
    file = target_file(mode, given)
    state = {"id": uuid.uuid4().hex, "started": round(time.time() * 1000), "file": file,
             "phase": "project" if mode == "warmup" else "environment", "owner": os.getpid(), "root": str(ROOT), "lang": call.lang}
    (directory / "state.json").write_text(json.dumps(state, ensure_ascii=False), encoding="utf-8")
    log = home / "servers" / ("preparation-server-%s.log" % port)
    auth.trusted(log.parent)
    with log.open("w") as server_log:
        server = subprocess.Popen([sys.executable, __file__, "serve", str(directory)], start_new_session=True,
                                  stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL, stderr=server_log)
    child = None
    opened = False
    url = ""
    interrupted = False
    server_failed = False

    def stop(signum, _):
        nonlocal interrupted
        interrupted = True
        if child and child.poll() is None:
            os.killpg(child.pid, signal.SIGTERM)

    previous_term = signal.signal(signal.SIGTERM, stop)
    previous_int = signal.signal(signal.SIGINT, stop)
    try:
        deadline = time.monotonic() + SERVER_WAIT
        while not (directory / "server.json").exists():
            if interrupted:
                raise InterruptedError(say("prep.stopped"))
            if server.poll() is not None:
                server_failed = True
                raise RuntimeError("Couldn't start the preparation screen server.")
            if time.monotonic() > deadline:
                server_failed = True
                server.kill()
                server.wait()
                raise RuntimeError("The preparation screen server didn't respond within %g seconds. Ask your agent to show the preview again." % SERVER_WAIT)
            time.sleep(.02)
        info = json.loads((directory / "server.json").read_text())
        url = "http://127.0.0.1:%d/?%s" % (info["port"], urlencode(dict(id=state["id"], **language(call.lang))))
        no_open = bool(given.get("noOpen")) or os.environ.get("NO_OPEN") == "1"
        reattach = reattaching(mode, port)
        opened = reattach or open_browser(url, no_open, directory)
        print("prevue: " + ("the open viewer reattaches to the new server" if reattach else "preparation screen " + url), file=sys.stderr, flush=True)
        inner = call._replace(preparation=str(directory))

        def invoke(command, arguments, seat=""):
            nonlocal child
            if interrupted:
                raise InterruptedError(say("prep.stopped"))
            child = subprocess.Popen(worker_argv(inner, command, arguments, seat), stdout=subprocess.PIPE,
                                     text=True, start_new_session=True)
            output, _ = child.communicate()
            if interrupted:
                raise InterruptedError(say("prep.stopped"))
            return result_of(output), child.returncode

        arguments = {name: value for name, value in given.items() if name not in ("show", "noOpen")} if mode == "warmup" else given
        result, code = invoke(mode, arguments, port if mode == "start" else "")
        if mode == "warmup" and code == 0 and result.get("ok"):
            update_state(directory, phase="environment")
            warmup = result
            result, code = invoke("start", start_arguments(warmup, file))
            reattaching("start", port)
            for key in ("outcome", "exitCode"):
                result.pop(key, None)
            if result.get("ok") is True or result.get("rendered") is True:
                result["outcome"] = "Done"
            result["preparation"] = {key: warmup[key] for key in ("classpath", "module", "variant", "gradle") if key in warmup}
        code = code or (1 if result.get("ok") is False else 0)
        undrawn = code != 0 and result.get("rendered") is not True
        if reattach and (undrawn or not reattached(result.get("viewer"))):
            reattach = False
            opened = open_browser(url, no_open, directory) if undrawn or not result.get("viewer") else open_browser(result["viewer"], no_open)
        if undrawn:
            failure(directory, result.get("error") or result.get("message") or say("prep.render.cannot"))
        else:
            update_state(directory, finished=time.time())
        if not opened:
            result["opened"] = False
        elif result.get("opened") is False:
            result.pop("opened")
        if reattach:
            result["reattached"] = True
        else:
            result["preparationViewer"] = url
        return result, code
    except auth.AuthenticationFailed as error:
        result = error.response()
        failure(directory, result["error"])
        return result, 3
    except (OSError, RuntimeError, ValueError) as error:
        failure(directory, str(error))
        if server.poll() is not None:
            shutil.rmtree(directory, ignore_errors=True)
        failed = dict({"ok": False, "error": str(error), "viewer": url, "opened": opened}, **({"log": str(log)} if server_failed else {}))
        return failed, 130 if interrupted else 1
    finally:
        signal.signal(signal.SIGTERM, previous_term)
        signal.signal(signal.SIGINT, previous_int)


if __name__ == "__main__":
    serve(sys.argv[2])
