import base64
import json
import os
from pathlib import Path
import sys
import threading

sys.path.insert(0, str(Path(os.path.abspath(__file__)).parents[2]))

from clients.mcp.job import Job, Stopped, TimedOut
from clients.sdk import commands
from clients.sdk.contract import COMMANDS, LOCATORS, Refusal, all_args, validate
from launcher.locations import DIST, HELP, ROOT

WAIT_MARGIN = 20
STDERR_TAIL = 4000
OUTPUT_LIMIT = 60000
INLINE = {"board": 2, "changed": 1}
SINGLE = ("single", "live")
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
    return spec["takesProject"] and not any(arg["kind"] in LOCATORS or arg.get("everyRepository") for arg in spec["args"])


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
TOOLS.append(tool("help", "Tool arguments and response fields. Use topic failures for recovery advice. "
                  "Omit topic for the tool list and result codes.",
                  {"topic": {"type": "string", "enum": topics()}}, read_only=True))


def command(name, arguments):
    if name not in COMMANDS:
        raise Refusal(f"unknown tool {name}")
    if not isinstance(arguments, dict):
        raise Refusal("arguments must be an object")
    spec = COMMANDS[name]
    args = validate(name, arguments)
    if any(arg["name"] == "background" for arg in spec["args"]):
        args["background"] = True
    return args, where(spec, args)


def where(spec, args):
    if args.get("project"):
        return args["project"]
    for arg in spec["args"]:
        value = args.get(arg["name"])
        value = value[0] if isinstance(value, list) and value else value
        if arg["kind"] in LOCATORS and isinstance(value, str) and os.path.isabs(value):
            return os.path.dirname(value.split("#")[0])
    if not spec["takesProject"] or any(arg.get("everyRepository") and args.get(arg["name"]) for arg in spec["args"]):
        return os.path.expanduser("~")
    raise Refusal(f"{spec['name']} needs project — the absolute path of the repository folder")


def seconds(name, arguments):
    spec = COMMANDS[name]
    default = next((arg["default"] for arg in spec["args"] if arg["name"] == "timeout"), None)
    return spec["limitSeconds"] if default is None else max(spec["limitSeconds"], arguments.get("timeout", default) + WAIT_MARGIN)


def text_result(text, failed=False):
    return {"content": [{"type": "text", "text": text}], "isError": failed}


def refusal(message):
    return text_result(json.dumps({"ok": False, "error": message}), True)


def pictures_of(name):
    return COMMANDS[name]["pictures"]


def board_pictures(name, response):
    if response is None or response.get("outcome") == "CompileFailed":
        return []
    if pictures_of(name) not in INLINE:
        return []
    if not isinstance(response.get("cards"), list):
        alone = isinstance(response.get("preview"), dict) and pictures_of(name) != "changed"
        return [(None, picture) for picture in one_picture(response)] if alone else []
    cards = [(c.get("index", at), c) for at, c in enumerate(response["cards"])
             if isinstance(c, dict) and (pictures_of(name) != "changed" or c.get("changed") is True)]
    return [(index, c.get("thumb") or c.get("image")) for index, c in cards if c.get("thumb") or c.get("image")]


def pictures(name, response):
    if pictures_of(name) in INLINE:
        return [path for _, path in board_pictures(name, response)[:INLINE[pictures_of(name)]]]
    if response is not None and response.get("outcome") != "CompileFailed" and pictures_of(name) in SINGLE:
        return one_picture(response)
    return []


def one_picture(response):
    picture = response.get("thumb") or response.get("image")
    return [picture] if isinstance(picture, str) else []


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
    alone = response is not None and isinstance(response.get("preview"), dict) and not isinstance(response.get("cards"), list)
    if not (pictures_of(name) == "live" or alone) or len(shown) != 1 or shown[0] == response.get("image"):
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
        body = stream.read()
    if topic in COMMANDS:
        schema = command_tool(COMMANDS[topic])["inputSchema"]
        body = f"{topic} inputSchema: {json.dumps(schema, ensure_ascii=False)}\n\n{body}"
    return text_result(body)


def call(name, arguments, job=None):
    try:
        if name == "help":
            if not isinstance(arguments, dict) or set(arguments) - {"topic"}:
                raise Refusal("help takes only topic")
            return help_text(arguments)
        given, cwd = command(name, arguments)
    except Refusal as refused:
        return refusal(str(refused))
    if not os.path.isdir(cwd):
        return refusal(f"{cwd} is not a directory")
    job, limit = job or Job(), seconds(name, arguments)
    job.limit(limit)
    try:
        answer = commands.run(name, given, commands.call_of(cwd, os.environ, detail=True, mcp=True), spawn=job.run)
    except TimedOut:
        return refusal(f"The {name} tool did not finish in {limit} seconds and was stopped")
    except OSError as error:
        return refusal(f"could not run prevue: {error}")
    return result_of(name, answer, arguments.get("detail") is True)


def concise(response):
    if not isinstance(response.get("cards"), list):
        return response
    return dict(response, cards=[{k: v for k, v in card.items() if k not in ("thumb", "tree")} if isinstance(card, dict) else card
                                 for card in response["cards"]])


def result_of(name, answer, detail):
    response = answer.data
    if response is None:
        output = answer.text.strip() or answer.log.strip()
    else:
        brief = pictures_of(name) in INLINE and not detail
        output = (answer.text + "\n" if answer.text else "") + json.dumps(concise(response) if brief else response, ensure_ascii=False)
    cause = answer.log.strip()[-STDERR_TAIL:] if answer.code != 0 and (response is not None or answer.text.strip()) else ""
    if len(output) > OUTPUT_LIMIT:
        output = output[:OUTPUT_LIMIT] + f"\n[truncated: {len(output) - OUTPUT_LIMIT} more characters]"
    result = text_result(output)
    if response is None and answer.code != 0:
        result["content"].append({"type": "text", "text": f"exit {answer.code}"})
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
        self.out, self.lock, self.running, self.workers = out, threading.Lock(), {}, []

    def send(self, reply):
        with self.lock:
            self.out.write(json.dumps(reply, ensure_ascii=False) + "\n")
            self.out.flush()

    def reply(self, ident, result=None, error=None):
        self.send({"jsonrpc": "2.0", "id": ident, **({"error": error} if error else {"result": result})})

    def cancel(self, ident):
        with self.lock:
            job = self.running.get(ident)
        if job:
            job.cancelled = True
            job.stop()

    def tool_call(self, ident, params, job):
        try:
            result = call(params.get("name"), params.get("arguments") or {}, job)
        except Stopped:
            return
        except Exception as error:
            if not job.cancelled:
                self.reply(ident, error={"code": -32603, "message": f"{type(error).__name__}: {error}"})
            return
        finally:
            with self.lock:
                self.running.pop(ident, None)
        if not job.cancelled:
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
            job = Job()
            with self.lock:
                self.running[ident] = job
            worker = threading.Thread(target=self.tool_call, args=(ident, params, job), daemon=True)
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
            jobs = list(self.running.values())
        for job in jobs:
            job.stop()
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
