"""MCP stdio server that offers each prevue CLI command as a tool and runs the CLI underneath."""
import base64
import json
import os
from pathlib import Path
import signal
import subprocess
import sys
import threading

sys.path.insert(0, str(Path(os.path.abspath(__file__)).parents[2]))

from launcher.locations import CLI, DIST, HELP, ROOT
from launcher.prevue_plan import argv as cli_argv, concise
from clients.sdk.contract import COMMANDS, Refusal, all_args, validate

PREVUE = str(CLI)
WAIT_MARGIN = 20
DRAIN_SECONDS = 5
GRACE_SECONDS = 3
STDERR_TAIL = 4000
OUTPUT_LIMIT = 60000
INLINE = {"board": 2, "changed": 1}
SINGLE = ("single", "live")
LOCATORS = ("path", "target", "files")
SCHEMA_TYPES = {"count": "integer", "number": "number", "switch": "boolean", "files": "array", "pairs": "object"}


def topics():
    return sorted(name[:-4] for name in os.listdir(HELP) if name.endswith(".txt"))


def property_schema(arg):
    schema = {"type": SCHEMA_TYPES.get(arg["kind"], "string")}
    if arg["kind"] == "files":
        schema["items"] = {"type": "string", "description": "Absolute path."}
    if arg["kind"] == "pairs":
        schema["additionalProperties"] = {"type": "string"}
    for key, field in (("min", "minimum"), ("max", "maximum"), ("choices", "enum"), ("note", "description")):
        if key in arg:
            schema[field] = arg[key]
    return schema


def needs_project(spec):
    return (spec["inRepository"] and not any(arg["kind"] in LOCATORS or arg.get("everyRepository") for arg in spec["args"]))


def tool(name, description, properties, required=(), read_only=False, open_world=False):
    schema = {"type": "object", "properties": properties, "additionalProperties": False}
    if required:
        schema["required"] = list(required)
    return {"name": name, "description": description, "inputSchema": schema,
            "annotations": {"readOnlyHint": read_only, "destructiveHint": False, "idempotentHint": read_only,
                            "openWorldHint": open_world}}


def command_tool(spec):
    required = [arg["name"] for arg in spec["args"] if arg["required"]] + (["project"] if needs_project(spec) else [])
    return tool(spec["name"], spec["description"], {arg["name"]: property_schema(arg) for arg in all_args(spec)}, required,
                spec["readOnly"], spec["openWorld"])


TOOLS = [command_tool(spec) for spec in COMMANDS.values()]
TOOLS.append(tool("help", "A command's arguments and response fields (prevue <topic> --help); failures explains failure values; "
                  "without topic, the command list and exit codes.",
                  {"topic": {"type": "string", "enum": topics()}}, read_only=True))


def command(name, arguments):
    if name not in COMMANDS:
        raise Refusal(f"unknown tool {name}")
    if not isinstance(arguments, dict):
        raise Refusal("arguments must be an object")
    spec = COMMANDS[name]
    args = validate(name, arguments)
    project = args.get("project")
    if project is not None and not os.path.isdir(project):
        raise Refusal("project must be the absolute path of an existing directory")
    params = args.pop("params", {})
    args.pop("detail", None)
    if any(arg["name"] == "background" for arg in spec["args"]):
        args["background"] = True
    words = cli_argv({"tool": name, "arguments": args})
    given = [word for key, value in params.items() for word in ("--param", f"{key}={value}")]
    return words[:2] + given + words[2:], where(spec, args)


def where(spec, args):
    if args.get("project"):
        return args["project"]
    for arg in spec["args"]:
        value = args.get(arg["name"])
        value = value[0] if isinstance(value, list) and value else value
        if arg["kind"] in LOCATORS and isinstance(value, str) and os.path.isabs(value):
            return os.path.dirname(value.split("#")[0])
    if not spec["inRepository"] or any(arg.get("everyRepository") and args.get(arg["name"]) for arg in spec["args"]):
        return os.path.expanduser("~")
    raise Refusal(f"{spec['name']} needs project — the absolute path of the repository folder")


def seconds(name, arguments):
    spec = COMMANDS[name]
    default = next((arg["default"] for arg in spec["args"] if arg["name"] == "timeout"), None)
    return spec["limitSeconds"] if default is None else max(spec["limitSeconds"], arguments.get("timeout", default) + WAIT_MARGIN)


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


def execute(argv, where, seconds=None, track=None, drain=DRAIN_SECONDS):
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


def pictures_of(name):
    return COMMANDS[name]["pictures"]


def board_pictures(name, response):
    if response is None or response.get("outcome") == "CompileFailed":
        return []
    if pictures_of(name) not in INLINE or not isinstance(response.get("cards"), list):
        return []
    cards = [(c.get("index", at), c) for at, c in enumerate(response["cards"])
             if isinstance(c, dict) and (pictures_of(name) != "changed" or c.get("changed") is True)]
    return [(index, c.get("thumb") or c.get("image")) for index, c in cards if c.get("thumb") or c.get("image")]


def pictures(name, response):
    if pictures_of(name) in INLINE:
        return [path for _, path in board_pictures(name, response)[:INLINE[pictures_of(name)]]]
    if response is not None and response.get("outcome") != "CompileFailed" and pictures_of(name) in SINGLE:
        picture = response.get("thumb") or response.get("image")
        return [picture] if isinstance(picture, str) else []
    return []


def left_out(name, response):
    found, limit = board_pictures(name, response), INLINE.get(pictures_of(name), 0)
    if len(found) <= limit:
        return None
    return "Inline image: card {}. Not inline: card {} — call card with that index to see one.".format(
        ", ".join(str(index) for index, _ in found[:limit]), ", ".join(str(index) for index, _ in found[limit:]))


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
    if pictures_of(name) != "live" or len(shown) != 1 or shown[0] == response.get("image"):
        return None
    small = png_size(shown[0])
    big = (response.get("width"), response.get("height"))
    if not small or not all(isinstance(v, int) for v in big) or small[0] >= big[0]:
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
        raise Refusal("topic must be one of " + ", ".join(topics()))
    with open(os.path.join(HELP, topic + ".txt"), encoding="utf-8") as stream:
        return text_result(stream.read())


def call(name, arguments, run=execute, track=None):
    try:
        if name == "help":
            if not isinstance(arguments, dict) or set(arguments) - {"topic"}:
                raise Refusal("help takes only topic")
            return help_text(arguments)
        argv, cwd = command(name, arguments)
    except Refusal as refused:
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
    if pictures_of(name) in INLINE and isinstance((response or {}).get("cards"), list) and arguments.get("detail") is not True:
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


CODEX_SKILL = os.path.join(DIST, "skills", "codex", "prevue", "SKILL.md")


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
