"""MCP stdio server that runs prevue show, wait and status for agents whose shell sandbox cannot reach the preview server."""
import json
import os
import re
import signal
import subprocess
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PREVUE = os.path.join(ROOT, "bin", "prevue")
RUN_SECONDS = 120
DRAIN_SECONDS = 5
OUTPUT_LIMIT = 60000
FQN = re.compile(r"[A-Za-z_][A-Za-z0-9_]*(\.[A-Za-z_][A-Za-z0-9_]*)+")
LANG = re.compile(r"[A-Za-z]{2,3}(-[A-Za-z0-9]{2,8})*")
PARAM_KEY = re.compile(r"[A-Za-z_][A-Za-z0-9_]*")

PROJECT = {"type": "string", "description": "Absolute path of the project directory the agent is working in."}
TOOLS = [
    {
        "name": "show",
        "description": "Open every @Preview of a Kotlin file (or one function by FQN) in the viewer and return the rendered cards. "
                       "Same response as `prevue show`; see `prevue show --help` for the fields.",
        "inputSchema": {
            "type": "object",
            "properties": {
                "target": {"type": "string", "description": "Absolute path of the Kotlin file, or a preview function FQN."},
                "project": PROJECT,
                "index": {"type": "integer", "minimum": 0, "description": "Which card of an FQN that makes several."},
                "params": {"type": "object", "additionalProperties": {"type": "string"}, "description": "Preview parameters as key/value."},
                "lang": {"type": "string", "description": "Viewer language code, such as ko or en."},
            },
            "required": ["target"],
            "additionalProperties": False,
        },
    },
    {
        "name": "wait",
        "description": "Wait until the saved files are compiled and every card is a new image, then return the cards. "
                       "Same response as `prevue wait`; see `prevue wait --help` for the fields.",
        "inputSchema": {
            "type": "object",
            "properties": {
                "files": {"type": "array", "items": {"type": "string"}, "description": "Absolute paths of the files that were saved."},
                "project": PROJECT,
                "timeout": {"type": "integer", "minimum": 1, "maximum": 110, "description": "Seconds to wait. Default 30."},
            },
            "additionalProperties": False,
        },
    },
    {
        "name": "status",
        "description": "Return the preview server's state for a project. Same response as `prevue status`.",
        "inputSchema": {
            "type": "object",
            "properties": {"project": PROJECT},
            "required": ["project"],
            "additionalProperties": False,
        },
    },
]
SCHEMAS = {tool["name"]: tool["inputSchema"] for tool in TOOLS}


class Refused(Exception):
    pass


def directory(arguments):
    project = arguments.get("project")
    if project is None:
        return None
    if not isinstance(project, str) or not os.path.isabs(project) or not os.path.isdir(project):
        raise Refused("project must be the absolute path of an existing directory")
    return project


def source_file(value, name):
    if not isinstance(value, str) or not os.path.isabs(value):
        raise Refused(f"{name} must be an absolute file path")
    return value


def command(name, arguments):
    if name not in SCHEMAS:
        raise Refused(f"unknown tool {name}; run other prevue commands in the shell")
    if not isinstance(arguments, dict):
        raise Refused("arguments must be an object")
    unknown = sorted(set(arguments) - set(SCHEMAS[name]["properties"]))
    if unknown:
        raise Refused("unknown argument: " + ", ".join(unknown))
    project = directory(arguments)
    if name == "status":
        if project is None:
            raise Refused("status needs project")
        return ["status"], project
    if name == "wait":
        files = arguments.get("files", [])
        if not isinstance(files, list):
            raise Refused("files must be a list")
        files = [source_file(item, "each of files") for item in files]
        if not files and project is None:
            raise Refused("wait needs files or project")
        argv = ["wait"] + files
        timeout = arguments.get("timeout")
        if timeout is not None:
            if type(timeout) is not int or not 1 <= timeout <= 110:
                raise Refused("timeout must be an integer from 1 to 110")
            argv += ["--timeout", str(timeout)]
        return argv, project or os.path.dirname(files[0])
    target = arguments.get("target")
    if isinstance(target, str) and os.path.isabs(target):
        where = project or os.path.dirname(target)
    elif isinstance(target, str) and FQN.fullmatch(target):
        if project is None:
            raise Refused("show needs project when target is an FQN")
        where = project
    else:
        raise Refused("target must be an absolute file path or a function FQN")
    argv = ["show", target]
    index = arguments.get("index")
    if index is not None:
        if type(index) is not int or index < 0:
            raise Refused("index must be a non-negative integer")
        argv += ["--index", str(index)]
    params = arguments.get("params", {})
    if not isinstance(params, dict):
        raise Refused("params must be an object")
    for key, value in params.items():
        if not PARAM_KEY.fullmatch(key) or not isinstance(value, str):
            raise Refused("params must map identifier keys to string values")
        argv += ["--param", f"{key}={value}"]
    lang = arguments.get("lang")
    if lang is not None:
        if not isinstance(lang, str) or not LANG.fullmatch(lang):
            raise Refused("lang must be a language code")
        argv += ["--lang", lang]
    return argv, where


def text_result(text, failed):
    return {"content": [{"type": "text", "text": text}], "isError": failed}


class Ran:
    def __init__(self, returncode, stdout, stderr):
        self.returncode, self.stdout, self.stderr = returncode, stdout, stderr


def execute(argv, where, seconds=RUN_SECONDS, drain=DRAIN_SECONDS):
    child = subprocess.Popen(argv, cwd=where, stdin=subprocess.DEVNULL, stdout=subprocess.PIPE, stderr=subprocess.PIPE,
                             universal_newlines=True, start_new_session=True)
    try:
        stdout, stderr = child.communicate(timeout=seconds)
    except subprocess.TimeoutExpired as expired:
        try:
            os.killpg(child.pid, signal.SIGKILL)
        except OSError:
            child.kill()
        try:
            child.communicate(timeout=drain)
        except subprocess.TimeoutExpired:
            child.stdout.close()
            child.stderr.close()
            child.wait()
        raise expired
    return Ran(child.returncode, stdout, stderr)


def call(name, arguments, run=execute):
    try:
        argv, where = command(name, arguments)
    except Refused as refusal:
        return text_result(json.dumps({"ok": False, "error": str(refusal)}), True)
    if not os.path.isdir(where):
        return text_result(json.dumps({"ok": False, "error": f"{where} is not a directory"}), True)
    try:
        done = run([PREVUE] + argv, where)
    except subprocess.TimeoutExpired:
        advice = "Run `prevue start` in the shell outside the sandbox, then call this tool again." if argv[0] == "show" \
            else "Check `prevue status`, then call this tool again."
        return text_result(json.dumps({"ok": False, "error": f"prevue {argv[0]} did not finish in {RUN_SECONDS} seconds and was stopped. {advice}"}), True)
    except OSError as error:
        return text_result(json.dumps({"ok": False, "error": f"could not run prevue: {error}"}), True)
    output = done.stdout.strip() or done.stderr.strip()
    if len(output) > OUTPUT_LIMIT:
        output = output[:OUTPUT_LIMIT] + f"\n[truncated: {len(output) - OUTPUT_LIMIT} more characters; run prevue {argv[0]} in the shell for the rest]"
    result = text_result(output, done.returncode != 0)
    if done.returncode != 0:
        result["content"].append({"type": "text", "text": f"exit {done.returncode}"})
    return result


class InvalidParams(Exception):
    pass


def answer(request):
    method = request.get("method")
    params = request.get("params", {})
    if not isinstance(params, dict):
        raise InvalidParams("params must be an object")
    if method == "initialize":
        version = params.get("protocolVersion", "2024-11-05")
        return {"protocolVersion": version, "capabilities": {"tools": {}}, "serverInfo": {"name": "prevue", "version": server_version()}}
    if method == "ping":
        return {}
    if method == "tools/list":
        return {"tools": TOOLS}
    if method == "tools/call":
        return call(params.get("name"), params.get("arguments") or {})
    return None


def server_version():
    try:
        with open(os.path.join(ROOT, "VERSION"), encoding="utf-8") as stream:
            return stream.read().strip()
    except OSError:
        return "0"


def serve(lines, out):
    for line in lines:
        line = line.strip()
        if not line:
            continue
        try:
            request = json.loads(line)
        except ValueError:
            continue
        if not isinstance(request, dict) or "id" not in request:
            continue
        try:
            result = answer(request)
        except InvalidParams as invalid:
            reply = {"jsonrpc": "2.0", "id": request["id"], "error": {"code": -32602, "message": str(invalid)}}
        except Exception as error:
            reply = {"jsonrpc": "2.0", "id": request["id"], "error": {"code": -32603, "message": f"{type(error).__name__}: {error}"}}
        else:
            if result is None:
                reply = {"jsonrpc": "2.0", "id": request["id"], "error": {"code": -32601, "message": "Method not found"}}
            else:
                reply = {"jsonrpc": "2.0", "id": request["id"], "result": result}
        out.write(json.dumps(reply, ensure_ascii=False) + "\n")
        out.flush()


if __name__ == "__main__":
    serve(sys.stdin, sys.stdout)
