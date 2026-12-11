"""MCP stdio server that offers each prevue CLI command as a tool and runs the CLI underneath."""
import base64
import json
import os
import re
import signal
import subprocess
import sys
import threading

from prevue_plan import argv as cli_argv, concise

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PREVUE = os.path.join(ROOT, "bin", "prevue")
HELP = os.path.join(ROOT, "cli", "help")
RUN_SECONDS = 120
START_SECONDS = 300
WAIT_SECONDS = 50
WAIT_MARGIN = 20
DRAIN_SECONDS = 5
GRACE_SECONDS = 3
STDERR_TAIL = 4000
OUTPUT_LIMIT = 60000
IMAGES = {"show": 2, "start": 2, "wait": 1}
LIVE = ("touch", "scroll", "type", "render", "focus")
FQN = re.compile(r"[A-Za-z_][A-Za-z0-9_]*(\.[A-Za-z_][A-Za-z0-9_]*)+(#[0-9]+)?")
LANG = re.compile(r"[A-Za-z]{2,8}(-[A-Za-z0-9]{1,8})*")
PARAM_KEY = re.compile(r"[A-Za-z_][A-Za-z0-9_]*")
TEXT_TAKEN = ("-h", "--help", "--port", "--lang")
AMOUNT = re.compile(r"-?((0|[1-9][0-9]*)(\.[0-9]*)?|\.[0-9]+)")

PATH = {"type": "string", "description": "Absolute path."}
PROJECT = {"type": "string", "description": "Absolute path of the repository folder. Needed when no other argument is a file."}
LANG_ARG = {"type": "string", "description": "Viewer language — the conversation's language (ko, en, …)."}
INDEX = {"type": "integer", "minimum": 0, "description": "Card index on the board."}
SWITCH = {"type": "boolean"}
AT = {"type": "string", "description": "<file>:<line>[#N] — the node that line drew."}
DETAIL = {"type": "boolean", "description": "Also each card's thumb and tree paths."}


def topics():
    return sorted(name[:-4] for name in os.listdir(HELP) if name.endswith(".txt"))


def tool(name, description, properties=None, required=(), read_only=False, open_world=False):
    schema = {"type": "object", "properties": dict(properties or {}, **({"lang": LANG_ARG} if name != "help" else {})),
              "additionalProperties": False}
    if required:
        schema["required"] = list(required)
    return {"name": name, "description": description, "inputSchema": schema,
            "annotations": {"readOnlyHint": read_only, "destructiveHint": False, "idempotentHint": read_only,
                            "openWorldHint": open_world}}


STOPPED = ("If the response has nextCall, call that tool with its arguments as is — unless it has choose: then ask the person "
           "(ask · options), set that argument to their pick, and call. If it also has thenCall, call that once nextCall is done. "
           "Pass ask and tell to the person in their language.")

TOOLS = [
    tool("show", "Open every @Preview of a Kotlin file (or one function by FQN) as a viewer tab and answer with the cards; the first "
         "two images come inline — see another with card. viewer is the address to give the person as a link. complete:false means some cards are still "
         "images from before the last save. exitCode 3 means it can't draw yet — read missing and ask. " + STOPPED,
         {"target": {"type": "string", "description": "Absolute path of the Kotlin file, or a preview function FQN."},
          "index": {"type": "integer", "minimum": 0, "description": "Which card of an FQN that makes several."},
          "params": {"type": "object", "additionalProperties": {"type": "string"}, "description": "Preview parameters as key/value."},
          "timeout": {"type": "integer", "minimum": 1, "maximum": 110, "description": "Seconds to wait for the board. Default 50."},
          "detail": DETAIL, "lang": LANG_ARG, "project": PROJECT}, ["target"]),
    tool("wait", "After saving, wait until the files compile and the board is redrawn, and answer with the cards — one "
         "redrawn card's image comes inline, see another with card. Judge the edit by this response; don't call show again or read status after a sleep. outcome "
         "CompileFailed: fix the code, the images are from before the save. TimedOut: read message. complete:false: a card is "
         "interactive and others are still old — call wait again a little later. stale on a card means it isn't the current code.",
         {"files": {"type": "array", "items": PATH, "description": "Absolute paths of the files that were saved."},
          "timeout": {"type": "integer", "minimum": 1, "maximum": 110, "description": "Seconds to wait. Default 50."},
          "detail": DETAIL, "project": PROJECT}, read_only=True),
    tool("close", "Close a viewer tab (for an FQN, its file's tab).",
         {"target": {"type": "string", "description": "Absolute path of the Kotlin file, or an FQN."}, "project": PROJECT}, ["target"]),
    tool("previews", "List a file's @Previews, or with of the @Preview functions that call a composable directly — show one of "
         "them by FQN without asking. When definitions has several entries, let the person choose.",
         {"file": PATH, "of": {"type": "string", "description": "Composable name."}, "project": PROJECT}, read_only=True),
    tool("board", "The board: each card's generation, success, staleness and PNG path.", {"project": PROJECT}, read_only=True),
    tool("card", "Draw one card of the board — also how to see a card show or wait left out; force redraws a card already drawn. "
         "Its image comes inline.",
         {"index": INDEX, "force": SWITCH, "project": PROJECT}, ["index"]),
    tool("reload", "Recompile and redraw when the watcher missed a save — only when wait's TIMEOUT says so.",
         {"files": {"type": "array", "items": PATH}, "project": PROJECT}),
    tool("render", "Redraw the interactive card (the one focus turned on); fresh uses a new task, at is the animation frame at that many ms. "
         "To redraw one card of the board, use card with force instead. Its image comes inline.",
         {"fresh": SWITCH, "at": {"type": "integer", "minimum": 0}, "project": PROJECT}),
    tool("selection", "Where the person last pointed in the viewer — file:line and ancestor chain. Read it when they say \"this\" or "
         "\"here\". exitCode 1 means nothing was pointed at: ask them to point, don't guess.",
         {"ref": SWITCH, "project": PROJECT}, read_only=True),
    tool("focus", "Turn a card interactive (on) or back to the board (off), or change its size · device · orientation · system UI. "
         "The person may be using it — think before turning it off. Its image comes inline.",
         {"index": INDEX, "on": SWITCH, "off": SWITCH, "size": {"type": "string"}, "device": {"type": "string"}, "folded": SWITCH,
          "orientation": {"type": "string", "enum": ["portrait", "landscape-left", "landscape-right"]},
          "systemUi": {"type": "string", "enum": ["annotated", "on", "off"]},
          "edgeToEdge": {"type": "string", "enum": ["auto", "on"]}, "project": PROJECT}, ["index"]),
    tool("touch", "Touch the interactive card — at presses the node of a line, or x · y in PNG pixels (with thumb, read from the inline "
         "image; point is the PNG pixel pressed). The settled image comes inline; settled:false means it didn't stop in 3 seconds. need:\"choose\" means that line has several nodes — call again "
         "with a matches entry's at. exitCode 1 with at means it isn't on screen: scroll first.",
         {"at": AT, "x": {"type": "number"}, "y": {"type": "number"}, "thumb": {"type": "boolean", "description": "x · y are read from the inline image."},
          "action": {"type": "string", "enum": ["tap", "press", "drag", "release", "long"]}, "noSettle": SWITCH, "project": PROJECT}),
    tool("scroll", "Scroll the interactive card by screens (default 1, negative is up · left). until stops when that target is fully "
         "visible. The settled image comes inline; settled:false means it didn't stop in 3 seconds.",
         {"amount": {"type": "number", "minimum": -10, "maximum": 10}, "horizontal": SWITCH, "at": AT,
          "until": {"type": "string", "description": "<file>:<line>[#N], or text to find."}, "project": PROJECT}),
    tool("type", "Type into the focused text field of the interactive card — touch the field first. The settled image comes inline.",
         {"text": {"type": "string"}, "project": PROJECT}, ["text"]),
    tool("open", "Open the viewer in the browser again. opened:false means give the viewer address to the person as a link.",
         {"lang": LANG_ARG, "project": PROJECT}),
    tool("doctor", "What is missing to draw this file (missing) and what to do next. " + STOPPED,
         {"file": PATH}, ["file"], read_only=True),
    tool("start", "Start the daemon. Don't assemble it — call it only from a nextCall.",
         {"classpath": PATH, "resourcesFrom": PATH, "show": {"type": "string"}, "noWatch": SWITCH,
          "idle": {"type": "string"}, "noOpen": SWITCH, "project": PROJECT}, ["classpath"]),
    tool("setup", "Download the toolchain (external network) in the background — answers Started right away. Needs the person's "
         "approval — ask with the ask of a doctor or show response first. Then call the thenCall of that response.",
         {"offline": SWITCH, "background": SWITCH, "project": PROJECT}, open_world=True),
    tool("warmup", "Run Gradle once in the target repository for a module's classpath dump, in the background — answers Started "
         "right away and show waits for it. Needs the person's approval — ask with the ask of a doctor or show response first. " + STOPPED,
         {"file": PATH, "variant": {"type": "string"}, "resourcesFrom": {"type": "string"}, "module": {"type": "string"},
          "project": PROJECT, "out": PATH, "show": SWITCH, "noOpen": SWITCH, "background": SWITCH}, open_world=True),
    tool("status", "The daemon's state — module, board, tabs, last render, stale (reason and remedy), viewer.",
         {"project": PROJECT}, ["project"], read_only=True),
    tool("log", "The end of the daemon log.", {"lines": {"type": "integer", "minimum": 1, "maximum": 2000}, "project": PROJECT},
         ["project"], read_only=True),
    tool("stop", "Stop daemons — of this repository, or mine (this install's) or all. Don't restart by hand unless stale's remedy says so.",
         {"mine": SWITCH, "all": SWITCH, "project": PROJECT}),
]
TOOLS.append(tool("help", "A command's arguments and response fields (prevue <topic> --help); failures explains failure values; "
                  "without topic, the command list and exit codes.",
                  {"topic": {"type": "string", "enum": topics()}}, read_only=True))
SPECS = {t["name"]: t["inputSchema"] for t in TOOLS}
PATH_ARGS = ("file", "target", "show", "files", "classpath")
NO_REPO = ("setup",)


class Refused(Exception):
    pass


def string(value, name):
    if not isinstance(value, str) or not value or value.startswith("-"):
        raise Refused(f"{name} must be a non-empty string that doesn't start with -")
    return value


def absolute(value, name):
    if not isinstance(value, str) or not os.path.isabs(value):
        raise Refused(f"{name} must be an absolute path")
    return value


def checked(key, value, spec):
    kind = spec.get("type")
    if kind == "boolean":
        if type(value) is not bool:
            raise Refused(f"{key} must be true or false")
        return value
    if kind in ("integer", "number"):
        if type(value) is bool or not isinstance(value, int if kind == "integer" else (int, float)):
            raise Refused(f"{key} must be a {kind}")
        if value < spec.get("minimum", value) or value > spec.get("maximum", value):
            raise Refused(f"{key} must be from {spec.get('minimum')} to {spec.get('maximum')}")
        if key == "amount" and not AMOUNT.fullmatch(repr(value)):
            raise Refused("amount must be a plain number")
        return value
    if kind == "array":
        if not isinstance(value, list):
            raise Refused(f"{key} must be a list")
        return [absolute(item, f"each of {key}") for item in value]
    if kind == "object":
        if not isinstance(value, dict) or not all(PARAM_KEY.fullmatch(k) and isinstance(v, str) for k, v in value.items()):
            raise Refused(f"{key} must map identifier keys to string values")
        return value
    if "enum" in spec and value not in spec["enum"]:
        raise Refused(f"{key} must be one of " + ", ".join(spec["enum"]))
    if spec is PATH or spec is PROJECT:
        return absolute(value, key)
    if key in ("target", "show"):
        if isinstance(value, str) and (os.path.isabs(value) or FQN.fullmatch(value)):
            return value
        raise Refused(f"{key} must be an absolute file path or a function FQN")
    if key == "lang" and not (isinstance(value, str) and LANG.fullmatch(value)):
        raise Refused("lang must be a language code")
    if key == "text":
        if not isinstance(value, str) or value in TEXT_TAKEN:
            raise Refused("text must be a string other than " + ", ".join(TEXT_TAKEN))
        return value
    return string(value, key)


def command(name, arguments):
    if name not in SPECS:
        raise Refused(f"unknown tool {name}")
    if not isinstance(arguments, dict):
        raise Refused("arguments must be an object")
    spec = SPECS[name]
    unknown = sorted(set(arguments) - set(spec["properties"]))
    if unknown:
        raise Refused("unknown argument: " + ", ".join(unknown))
    missing = [key for key in spec.get("required", ()) if key not in arguments]
    if missing:
        raise Refused(f"{name} needs " + ", ".join(missing))
    args = {key: checked(key, value, spec["properties"][key]) for key, value in arguments.items()}
    if name == "focus":
        if args.get("on") is False:
            args.pop("on")
            args["off"] = args.get("off", True)
        if args.get("off") is False:
            args.pop("off")
            args["on"] = True
        if args.get("on") and args.get("off"):
            raise Refused("on and off can't both be set")
    if name == "touch" and ("at" in args) == ("x" in args and "y" in args) or ("x" in args) != ("y" in args):
        raise Refused("touch takes at, or x and y")
    if name == "touch" and args.get("thumb") and "at" in args:
        raise Refused("thumb goes with x and y, not at")
    project = args.get("project")
    if project is not None and not os.path.isdir(project):
        raise Refused("project must be the absolute path of an existing directory")
    params = args.pop("params", {})
    args.pop("detail", None)
    if name in ("wait", "show") and "timeout" not in args:
        args["timeout"] = WAIT_SECONDS
    if name in ("setup", "warmup"):
        args["background"] = True
    words = cli_argv({"tool": name, "arguments": {k: v for k, v in args.items() if v is not False}})
    given = [word for key, value in params.items() for word in ("--param", f"{key}={value}")]
    return words[:2] + given + words[2:], where(name, args)


def where(name, args):
    if args.get("project"):
        return args["project"]
    for key in PATH_ARGS:
        value = args.get(key)
        value = value[0] if isinstance(value, list) and value else value
        if isinstance(value, str) and os.path.isabs(value):
            return os.path.dirname(value.split("#")[0])
    if name in NO_REPO or (name == "stop" and (args.get("mine") or args.get("all"))):
        return os.path.expanduser("~")
    raise Refused(f"{name} needs project — the absolute path of the repository folder")


def seconds(name, arguments):
    if name == "start":
        return START_SECONDS
    if name in ("wait", "show"):
        wait = arguments.get("timeout", WAIT_SECONDS) + WAIT_MARGIN
        return wait if name == "wait" else max(RUN_SECONDS, wait)
    return RUN_SECONDS


class Ran:
    def __init__(self, returncode, stdout, stderr):
        self.returncode, self.stdout, self.stderr = returncode, stdout, stderr


class Stopped(Exception):
    pass


def signal_group(child, number):
    if child.poll() is not None:
        return
    try:
        os.killpg(child.pid, number)
    except OSError:
        pass


def kill(child, grace=GRACE_SECONDS):
    signal_group(child, signal.SIGTERM)
    timer = threading.Timer(grace, signal_group, (child, signal.SIGKILL))
    timer.daemon = True
    timer.start()


def execute(argv, where, seconds=RUN_SECONDS, track=None, drain=DRAIN_SECONDS):
    child = subprocess.Popen(argv, cwd=where, env=dict(os.environ, PREVUE_MCP="1", PREVUE_DETAIL="1"), stdin=subprocess.DEVNULL, stdout=subprocess.PIPE, stderr=subprocess.PIPE,
                             universal_newlines=True, start_new_session=True)
    if track is not None and not track(child):
        kill(child)
    try:
        stdout, stderr = child.communicate(timeout=seconds)
    except subprocess.TimeoutExpired as expired:
        kill(child)
        try:
            child.communicate(timeout=drain)
        except subprocess.TimeoutExpired:
            child.stdout.close()
            child.stderr.close()
            child.wait()
        raise expired
    if track is not None and not track(None):
        raise Stopped()
    return Ran(child.returncode, stdout, stderr)


def text_result(text, failed=False):
    return {"content": [{"type": "text", "text": text}], "isError": failed}


def refusal(message):
    return text_result(json.dumps({"ok": False, "error": message}), True)


def parsed(output):
    try:
        value = json.loads(output.rpartition("\n")[2] or output)
    except ValueError:
        return None
    return value if isinstance(value, dict) else None


def board_pictures(name, response):
    if response is None or response.get("outcome") == "CompileFailed":
        return []
    if name not in IMAGES or not isinstance(response.get("cards"), list):
        return []
    cards = [(c.get("index", at), c) for at, c in enumerate(response["cards"])
             if isinstance(c, dict) and (name != "wait" or c.get("changed") is True)]
    return [(index, c.get("thumb") or c.get("image")) for index, c in cards if c.get("thumb") or c.get("image")]


def pictures(name, response):
    if name in IMAGES:
        return [path for _, path in board_pictures(name, response)[:IMAGES[name]]]
    if response is not None and response.get("outcome") != "CompileFailed" and name in ("touch", "scroll", "type", "render", "focus", "card"):
        picture = response.get("thumb") or response.get("image")
        return [picture] if isinstance(picture, str) else []
    return []


def left_out(name, response):
    found = board_pictures(name, response)
    if name not in IMAGES or len(found) <= IMAGES[name]:
        return None
    shown, rest = found[:IMAGES[name]], found[IMAGES[name]:]
    return "Inline image: card {}. Not inline: card {} — call card with that index to see one.".format(
        ", ".join(str(index) for index, _ in shown), ", ".join(str(index) for index, _ in rest))


def png_size(path):
    try:
        with open(path, "rb") as stream:
            head = stream.read(24)
    except (OSError, TypeError):
        return None
    if not head.startswith(b"\x89PNG") or len(head) < 24:
        return None
    return int.from_bytes(head[16:20], "big"), int.from_bytes(head[20:24], "big")


def scale_note(name, response, shown):
    if name not in LIVE or len(shown) != 1 or shown[0] == response.get("image"):
        return None
    small = png_size(shown[0])
    size = (response.get("width"), response.get("height"))
    big = size if all(isinstance(v, int) for v in size) else png_size(response.get("image"))
    if not small or not big or small[0] >= big[0]:
        return None
    return "Inline image: {}×{}, scaled from the {}×{} PNG. To touch a point read from it, pass its x · y with thumb.".format(*small, *big)


def image(path):
    try:
        with open(path, "rb") as stream:
            data = stream.read()
    except (OSError, TypeError):
        return None
    if not data.startswith(b"\x89PNG"):
        return None
    return {"type": "image", "data": base64.b64encode(data).decode("ascii"), "mimeType": "image/png"}


def help_text(arguments):
    topic = arguments.get("topic", "index")
    if topic not in topics():
        raise Refused("topic must be one of " + ", ".join(topics()))
    with open(os.path.join(HELP, topic + ".txt"), encoding="utf-8") as stream:
        return text_result(stream.read())


def call(name, arguments, run=execute, track=None):
    try:
        if name == "help":
            if not isinstance(arguments, dict) or set(arguments) - {"topic"}:
                raise Refused("help takes only topic")
            return help_text(arguments)
        argv, cwd = command(name, arguments)
    except Refused as refused:
        return refusal(str(refused))
    if not os.path.isdir(cwd):
        return refusal(f"{cwd} is not a directory")
    limit = seconds(name, arguments)
    try:
        done = run([PREVUE] + argv, cwd, limit, track)
    except subprocess.TimeoutExpired:
        return refusal(f"prevue {name} did not finish in {limit} seconds and was stopped")
    except OSError as error:
        return refusal(f"could not run prevue: {error}")
    output = done.stdout.strip() or done.stderr.strip()
    response = parsed(output)
    if name in IMAGES and isinstance((response or {}).get("cards"), list) and arguments.get("detail") is not True:
        lead = output.rpartition("\n")[0]
        output = (lead + "\n" if lead else "") + json.dumps(concise(response), ensure_ascii=False)
    cause = done.stderr.strip()[-STDERR_TAIL:] if done.returncode != 0 and done.stdout.strip() else ""
    if len(output) > OUTPUT_LIMIT:
        output = output[:OUTPUT_LIMIT] + f"\n[truncated: {len(output) - OUTPUT_LIMIT} more characters]"
    result = text_result(output)
    if response is None and done.returncode != 0:
        result["content"].append({"type": "text", "text": f"exit {done.returncode}"})
    if cause:
        result["content"].append({"type": "text", "text": "stderr (end):\n" + cause})
    note = left_out(name, response)
    if note:
        result["content"].append({"type": "text", "text": note})
    shown = pictures(name, response)
    scale = scale_note(name, response, shown)
    if scale:
        result["content"].append({"type": "text", "text": scale})
    for path in shown:
        result["content"].append(image(path) or {"type": "text", "text": f"image not readable: {path}"})
    return result


class InvalidParams(Exception):
    pass


def server_version():
    try:
        with open(os.path.join(ROOT, "VERSION"), encoding="utf-8") as stream:
            return stream.read().strip()
    except OSError:
        return "0"


CODEX_SKILL = os.path.join(ROOT, "skills", "codex", "prevue", "SKILL.md")


def codex_guide(client):
    if not isinstance(client, dict) or client.get("name") != "codex-mcp-client" or not os.path.isfile(CODEX_SKILL):
        return None
    return f"Prevue's skill is at {CODEX_SKILL}. Its tools are tools.mcp__prevue__<command>; call them directly."


def answer(method, params):
    if not isinstance(params, dict):
        raise InvalidParams("params must be an object")
    if method == "initialize":
        version = params.get("protocolVersion", "2024-11-05")
        result = {"protocolVersion": version, "capabilities": {"tools": {}}, "serverInfo": {"name": "prevue", "version": server_version()}}
        guide = codex_guide(params.get("clientInfo"))
        if guide:
            result["instructions"] = guide
        return result
    if method == "ping":
        return {}
    if method == "tools/list":
        return {"tools": TOOLS}
    return None


def plain_id(ident):
    return isinstance(ident, (str, int, float)) and not isinstance(ident, bool)


class Server:
    def __init__(self, out):
        self.out, self.lock, self.running, self.workers, self.closing = out, threading.Lock(), {}, [], False

    def send(self, reply):
        with self.lock:
            self.out.write(json.dumps(reply, ensure_ascii=False) + "\n")
            self.out.flush()

    def reply(self, ident, result=None, error=None):
        self.send({"jsonrpc": "2.0", "id": ident, **({"error": error} if error else {"result": result})})

    def tracker(self, ident):
        def track(child):
            with self.lock:
                entry = self.running.get(ident)
                if entry is None or entry["cancelled"] or self.closing:
                    return False
                if child is not None:
                    entry["child"] = child
                return True
        return track

    def cancel(self, ident, everything=False):
        with self.lock:
            entries = list(self.running.values()) if everything else [self.running.get(ident)]
            for entry in entries:
                if entry is None or (everything and entry["child"] is None):
                    continue
                entry["cancelled"] = True
                if entry["child"] is not None:
                    kill(entry["child"])

    def tool_call(self, ident, params):
        try:
            result = call(params.get("name"), params.get("arguments") or {}, track=self.tracker(ident))
        except Stopped:
            return
        except Exception as error:
            self.reply(ident, error={"code": -32603, "message": f"{type(error).__name__}: {error}"})
            return
        finally:
            with self.lock:
                entry = self.running.pop(ident, None)
        if entry is not None and entry["cancelled"]:
            return
        self.reply(ident, result)

    def handle(self, request):
        method, params = request.get("method"), request.get("params", {})
        if "id" not in request:
            if method == "notifications/cancelled" and isinstance(params, dict) and plain_id(params.get("requestId")):
                self.cancel(params.get("requestId"))
            return
        ident = request["id"]
        if not plain_id(ident):
            self.reply(None, error={"code": -32600, "message": "id must be a string or a number"})
            return
        if method == "tools/call" and isinstance(params, dict):
            with self.lock:
                self.running[ident] = {"child": None, "cancelled": False}
            worker = threading.Thread(target=self.tool_call, args=(ident, params), daemon=True)
            self.workers.append(worker)
            worker.start()
            return
        try:
            result = answer(method, params if method != "tools/call" else None)
        except InvalidParams as invalid:
            self.reply(ident, error={"code": -32602, "message": str(invalid)})
            return
        except Exception as error:
            self.reply(ident, error={"code": -32603, "message": f"{type(error).__name__}: {error}"})
            return
        if result is None:
            self.reply(ident, error={"code": -32601, "message": "Method not found"})
        else:
            self.reply(ident, result)

    def close(self):
        with self.lock:
            self.closing = True
        self.cancel(None, everything=True)
        for worker in self.workers:
            worker.join()


def serve(lines, out):
    server = Server(out)
    try:
        for line in lines:
            line = line.strip()
            if not line:
                continue
            try:
                request = json.loads(line)
            except ValueError:
                continue
            if isinstance(request, dict):
                server.handle(request)
    finally:
        server.close()


if __name__ == "__main__":
    serve(sys.stdin, sys.stdout)
