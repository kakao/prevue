#!/usr/bin/env python3
import argparse
from concurrent.futures import ThreadPoolExecutor, as_completed
import json
import os
import shutil
import signal
import subprocess
import sys
import tempfile
import threading
import time
from typing import NamedTuple

SECONDS = 1900
SPARE_SECONDS = 180
PROMPT = ("Call the nap tool of the nap MCP server exactly once with seconds=%d. Do not retry. "
          "Then reply with one line: what the tool returned, or the exact error.")
NAP = {"name": "nap", "description": "Sleeps for the given seconds, then answers.", "annotations": {"readOnlyHint": True},
       "inputSchema": {"type": "object", "properties": {"seconds": {"type": "number"}}, "required": ["seconds"]}}
RAISED_LIMITS = ("MCP_TOOL_TIMEOUT", "CLAUDE_CODE_MCP_TOOL_IDLE_TIMEOUT", "CLAUDE_AUTO_BACKGROUND_TASKS")


class Unmeasured(Exception):
    pass


class Survived(NamedTuple):
    seconds: int


class Cut(NamedTuple):
    after: float
    cancelled: bool


class NapServer:
    def __init__(self, out, log):
        self.out, self.log, self.lock, self.naps = out, log, threading.Lock(), {}

    def write(self, stream, message):
        with self.lock:
            stream.write(json.dumps(message) + "\n")
            stream.flush()

    def note(self, event, **fields):
        self.write(self.log, dict(fields, event=event, at=time.time()))

    def reply(self, ident, result):
        self.write(self.out, {"jsonrpc": "2.0", "id": ident, "result": result})

    def nap(self, ident, seconds, cancelled):
        self.note("start", seconds=seconds)
        if not cancelled.wait(seconds):
            self.note("end")
            self.reply(ident, {"content": [{"type": "text", "text": "slept %s" % seconds}]})

    def handle(self, request):
        method, ident, params = request.get("method"), request.get("id"), request.get("params") or {}
        if method == "tools/call":
            self.naps[ident] = threading.Event()
            threading.Thread(target=self.nap, args=(ident, params["arguments"]["seconds"], self.naps[ident]), daemon=True).start()
        elif method == "notifications/cancelled":
            self.note("cancel")
            if params.get("requestId") in self.naps:
                self.naps[params["requestId"]].set()
        elif method == "initialize":
            self.reply(ident, {"protocolVersion": params["protocolVersion"], "capabilities": {"tools": {}},
                               "serverInfo": {"name": "nap", "version": "1"}})
        elif ident is not None:
            self.reply(ident, {"tools": [NAP]} if method == "tools/list" else {})


def serve(path):
    with open(path, "a", encoding="utf-8") as log:
        server = NapServer(sys.stdout, log)
        for line in sys.stdin:
            server.handle(json.loads(line))


def server_argv(log):
    return [sys.executable, os.path.abspath(__file__), "--serve", log]


def server_config(log):
    argv = server_argv(log)
    return json.dumps({"mcpServers": {"nap": {"command": argv[0], "args": argv[1:]}}})


def claude_argv(folder, log, prompt):
    return ["claude", "-p", prompt, "--output-format", "stream-json", "--verbose", "--strict-mcp-config", "--mcp-config", server_config(log),
            "--allowedTools", "mcp__nap__nap", "--setting-sources", "", "--no-session-persistence"]


def codex_argv(folder, log, prompt):
    argv = server_argv(log)
    return ["codex", "exec", "--json", "--ephemeral", "--ignore-user-config", "--disable", "hooks", "--approve-for-me", "-C", folder,
            "-c", 'projects.%s.trust_level="trusted"' % folder, "-c", "mcp_servers.nap.command=%s" % json.dumps(argv[0]),
            "-c", "mcp_servers.nap.args=%s" % json.dumps(argv[1:]), prompt]


def agy_argv(folder, log, prompt):
    plugin = os.path.join(folder, ".agents", "plugins", "nap")
    os.makedirs(os.path.join(plugin, ".antigravity-plugin"))
    with open(os.path.join(plugin, ".antigravity-plugin", "plugin.json"), "w", encoding="utf-8") as out:
        json.dump({"name": "nap", "version": "1.0.0", "description": "nap"}, out)
    with open(os.path.join(plugin, "mcp_config.json"), "w", encoding="utf-8") as out:
        out.write(server_config(log))
    return ["agy", "-p", prompt, "--output-format", "stream-json", "--settings", json.dumps({"permissions": {"allow": ["mcp(nap_nap/*)"]}})]


def claude_result(event):
    content = (event.get("message") or {}).get("content")
    return event.get("type") == "user" and isinstance(content, list) and any(part.get("type") == "tool_result" for part in content)


def codex_result(event):
    item = event.get("item") or {}
    return event.get("type") == "item.completed" and item.get("type") == "mcp_tool_call" and item.get("server") == "nap"


def agy_result(event):
    step = event.get("step_update") or {}
    return step.get("tool_name") in ("call_mcp_tool", "mcp_nap_nap_nap") and step.get("state") != "ACTIVE"


AGENTS = {"claude": (claude_argv, claude_result), "codex": (codex_argv, codex_result), "agy": (agy_argv, agy_result)}


def measure(events, results, seconds, code):
    start = next((event for event in events if event["event"] == "start"), None)
    if start is None:
        raise Unmeasured("도구 호출이 서버에 오지 않았다")
    if start["seconds"] != seconds:
        raise Unmeasured("에이전트가 %s초를 넘겼다(%d초여야 한다)" % (start["seconds"], seconds))
    if code != 0:
        raise Unmeasured("에이전트가 재는 도중 비정상으로 끝났다")
    result = next((at for at in results if at >= start["at"]), None)
    if result is None:
        raise Unmeasured("에이전트가 도구 결과를 내지 않고 끝났다")
    if any(event["event"] == "end" and event["at"] <= result for event in events):
        return Survived(seconds)
    return Cut(result - start["at"], any(event["event"] == "cancel" for event in events))


def row(name, version, measured):
    if isinstance(measured, Survived):
        cells = ("%d초 통과" % measured.seconds, "-")
    else:
        cells = ("%.1f초에 끊김" % measured.after, "받음" if measured.cancelled else "없음")
    return "| %s | %s | %s | %s |" % ((name, version) + cells)


def is_result(line, found):
    try:
        event = json.loads(line)
    except ValueError:
        return False
    return isinstance(event, dict) and found(event)


def read_events(path):
    if not os.path.isfile(path):
        return []
    with open(path, encoding="utf-8") as log:
        return [json.loads(line) for line in log]


def stop(child):
    try:
        os.killpg(child.pid, signal.SIGKILL)
    except OSError:
        pass


def version_of(name):
    done = subprocess.run([name, "--version"], stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, text=True)
    return next((word for word in done.stdout.split() if word[0].isdigit()), "?")


def result_times(child, found):
    times, last = [], ""
    for line in child.stdout:
        last = line.strip() or last
        if is_result(line, found):
            times.append(time.time())
    return times, last


def run(name, seconds, folder, children):
    if not shutil.which(name):
        raise Unmeasured("명령이 없다")
    build, found = AGENTS[name]
    workspace, log, errors = (os.path.join(folder, name + suffix) for suffix in ("", ".log", ".err"))
    os.makedirs(workspace)
    subprocess.run(["git", "init", "-q", workspace], check=True)
    env = {key: value for key, value in os.environ.items() if key not in RAISED_LIMITS}
    with open(errors, "w", encoding="utf-8") as err:
        child = subprocess.Popen(build(workspace, log, PROMPT % seconds), cwd=workspace, env=env, stdin=subprocess.DEVNULL,
                                 stdout=subprocess.PIPE, stderr=err, text=True, start_new_session=True)
    children[name] = child
    timer = threading.Timer(seconds + SPARE_SECONDS, stop, (child,))
    timer.start()
    try:
        times, last = result_times(child, found)
    finally:
        child.wait()
        timer.cancel()
        del children[name]
        stop(child)
    try:
        return row(name, version_of(name), measure(read_events(log), times, seconds, child.returncode))
    except Unmeasured as reason:
        with open(errors, encoding="utf-8") as err:
            raise Unmeasured("%s(종료 %d)\n%s\n%s" % (reason, child.returncode, last[-600:], err.read().strip()[-600:]))


def main():
    parser = argparse.ArgumentParser(description="에이전트가 MCP 도구 호출 하나를 몇 초까지 기다리는지 잰다. 에이전트마다 모델을 한 번 부른다")
    parser.add_argument("--seconds", type=int, default=SECONDS, help="도구가 답하기까지 자는 초(기본 %(default)s)")
    parser.add_argument("--agent", action="append", choices=list(AGENTS), help="잴 에이전트. 여러 번 줄 수 있고, 빼면 셋 다 잰다")
    parser.add_argument("--serve", help=argparse.SUPPRESS)
    args = parser.parse_args()
    if args.serve:
        return serve(args.serve)
    children, code = {}, 0
    print("| 에이전트 | 판 | 호출 하나 | 취소 알림 |\n|---|---|---|---|", flush=True)
    with tempfile.TemporaryDirectory(prefix="mcp-call-limit-") as folder, ThreadPoolExecutor(len(AGENTS)) as pool:
        runs = {pool.submit(run, name, args.seconds, os.path.realpath(folder), children): name for name in dict.fromkeys(args.agent or AGENTS)}
        try:
            for done in as_completed(runs):
                if done.exception():
                    code = 1
                    print("측정 실패 %s — %s" % (runs[done], done.exception()), file=sys.stderr, flush=True)
                else:
                    print(done.result(), flush=True)
        finally:
            for child in list(children.values()):
                stop(child)
    return code


if __name__ == "__main__":
    sys.exit(main())
