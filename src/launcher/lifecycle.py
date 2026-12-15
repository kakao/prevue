from contextlib import redirect_stdout
from io import StringIO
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

from launcher import prevue_background as bg, prevue_plan as plan, prevue_prepare as prep, toolchain_libs
from launcher.process import archive_log, cache_args, checksum, mtime
from launcher.runtime import ResultError, Runtime, UsageError, baked, blocked_at, err, fail, toolchain
from launcher.seats import absolute, key_of_status, object_of, read, repo_key, repo_root, request, target_of_args
from launcher.warmup import Warmup

WORKER = Path(__file__).with_name("worker.py")
FAILURE = re.compile(r"^\[prevue [0-9:]+\] (서버 실패|서버 시작·실행 실패|포트를 열지 못했다)")
JVM_NOISE = re.compile(r"^(Temporary AOTConfiguration|Launching child process|Picked up JAVA_TOOL_OPTIONS|"
                       r"Reading AOTConfiguration|AOTCache creation|Removed temporary AOT|\[[0-9.]*s\]\[[a-z]* *\] *\[(aot|cds))")


def post(port, path, data):
    return request(port, path, 120, json.dumps(data, ensure_ascii=False))


def wait_view(raw, viewer="", shown=None):
    data = object_of(raw)
    if not data:
        return raw, 0
    incomplete = data.get("complete") is False and not isinstance(data.get("cards"), list)
    return plan.agent_view(data, viewer, shown, os.environ.get("PREVUE_DETAIL") == "1"), int(incomplete)


def open_viewer(url, disabled=False):
    if disabled or os.environ.get("PREVUE_PREPARATION") or os.environ.get("CODEX_SANDBOX") == "seatbelt":
        return False
    opener = shutil.which("open") or shutil.which("xdg-open")
    if opener:
        try:
            subprocess.Popen([opener, url], stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        except OSError:
            pass
    return True


def pid_alive(pid):
    try:
        os.kill(pid, 0)
        return True
    except OSError:
        return False


def sandbox_response(command):
    if plan.agy_sandboxed(os.environ):
        return {"ok": False, "needsEscalation": True,
                "error": f"{command} doesn't run inside the agy sandbox — run the same command again outside the sandbox"}
    if command in {"setup", "warmup"} and os.environ.get("CODEX_SANDBOX") == "seatbelt":
        return {"ok": False, "needsEscalation": True,
                "error": f"{command} doesn't run inside the Codex sandbox — run the same command again outside the sandbox (escalated)"}
    return None


class Launcher(Runtime):
    def run(self, command, args, port, key=""):
        try:
            if command == "doctor":
                return self.doctor_command(args)
            if command == "setup":
                return self.setup(args)
            if command == "warmup":
                return self.warmup(args, port)
            if command == "start":
                return self.start(args, port, key)
            if command == "stop":
                return self.stop(args, port, key)
            if command == "paths":
                return self.paths(), 0
            if command == "log":
                return self.log(args, port)
            raise UsageError
        except ResultError as error:
            return error.response, error.code

    def doctor_command(self, args):
        file = ""
        for arg in args:
            if arg.startswith("-"):
                raise UsageError
            file = absolute(arg)
            if file is None:
                fail(f"No such file: {arg}")
        if not file:
            fail("A file is needed to decide the module — prevue doctor <file>")
        result, code = self.doctor(file)
        return plan.runnable(result), code

    def start_for(self, file, timeout, explicit_port=""):
        out, _ = self.doctor(file)
        root = repo_root(file)
        record = self.preparing(repo_key(root))
        missing = set(out.get("missing") or ())
        if "preparing" in missing and missing <= {"preparing", "server"}:
            bg.wait(timeout, [str(self.setup_record), str(record)])
            out, _ = self.doctor(file)
        args = plan.autostart(out, str(record.with_name("warmup-runs.jsonl")), file)
        if args:
            args += ["--show", file]
            key = repo_key(root)
            port = explicit_port or self.seats.choose(key, *target_of_args(args))
            if not port:
                return {"ok": False, "error": "No free seat — all ten seats are held by other repositories. Give one with --port"}, 3, None
            result, code = self.run("start", args, port, key)
            return result, code, port
        if out.get("missing") == ["server"]:
            out = {k: out[k] for k in ("ok", "missing", "next", "nextCall", "viewer") if k in out}
        if "preparing" in (out.get("missing") or []) and set(out["missing"]) <= {"preparing", "server"}:
            out["outcome"] = "Preparing"
        return plan.runnable(out), 3, None

    def background(self, command, record, log, runs, file, args, enabled):
        if os.environ.get("PREVUE_BACKGROUND_CHILD") == str(record):
            return None
        captured = StringIO()
        with redirect_stdout(captured):
            if enabled:
                code = bg.start(str(record), str(log), str(runs), command, str(self.root), file,
                                [sys.executable, str(WORKER), command, *args])
            else:
                code = bg.refuse(str(record), file)
        if captured.getvalue():
            return plan.runnable(object_of(captured.getvalue())), code
        return None

    def setup(self, args):
        rest = [arg for arg in args if arg not in ("--offline", "--background")]
        if rest:
            return plan.runnable({"ok": False, "error": "setup only downloads the toolchain — the dump is warmup",
                                  "nextCall": plan.warmup_call(rest)}), 2
        offline = "--offline" in args
        opts = ["--offline"] if offline else []
        had = baked(toolchain(self.dist))
        self.require_runtime(False)
        java, _ = self.jdk()
        env = dict(os.environ, JAVA_HOME=java)
        started = self.background("setup", self.setup_record, self.setup_record.with_name("setup-background.log"),
                                  self.setup_record.with_name("setup-runs.jsonl"), "", opts, "--background" in args)
        if started:
            return started
        if self.checkout:
            result = subprocess.run(["sh", str(self.checkout / "tools/bake-plugin.sh"), str(self.dist)],
                                    env=dict(env, GRADLE_FLAGS=" ".join(opts)), stdout=sys.stderr)
            if result.returncode:
                fail("Couldn't build this checkout's executable — the cause is in the output above", 1)
        command = ["./gradlew", "-q", "syncToolchain", *opts]
        try:
            result = subprocess.run(command, cwd=self.dist / "toolchain", env=env,
                                    stdout=subprocess.PIPE if offline else sys.stderr,
                                    stderr=subprocess.STDOUT if offline else None, text=True)
        except OSError as cause:
            err(str(cause))
            fail("The toolchain download failed — the cause is in the Gradle output above", 1)
        if offline:
            err(result.stdout.rstrip("\n"))
            if result.returncode and "available for offline mode" in result.stdout:
                return plan.runnable({"ok": False, "missing": ["toolchain"],
                                      "error": "Cannot build from the downloaded components — they need to be downloaded again",
                                      "nextCall": plan.call("setup", background=True)}), 1
        if result.returncode:
            fail("The toolchain download failed — the cause is in the Gradle output above", 1)
        if not baked(toolchain(self.dist)):
            fail(f"The build finished but {self.dist / 'server/prevue-env'} or the toolchain it points to is missing", 1)
        return {"ok": True, "toolchain": True, "alreadyHad": had}, 0

    def preparation(self, command, port, args):
        captured = StringIO()
        with redirect_stdout(captured):
            code = prep.run(command, port, args)
        return captured.getvalue().rstrip("\n"), code

    def warmup(self, args, port):
        background = "--background" in args
        if "--show" in args and not background and not os.environ.get("PREVUE_PREPARATION"):
            return self.preparation("warmup", port, args)
        warmup = Warmup(self, args)
        started = self.background("warmup", warmup.record, warmup.record.with_name("warmup-background.log"),
                                  warmup.runs, warmup.file, [a for a in args if a not in ("--show", "--background")], background)
        return started or warmup.run()

    def log_path(self, port):
        return self.seats.directory / f"server-{port}.log"

    def log(self, args, port):
        result = subprocess.run(["tail", "-n", (args or ["40"])[0], str(self.log_path(port))],
                                stdout=subprocess.PIPE, text=True)
        return result.stdout.rstrip("\n"), result.returncode

    def pid(self, port):
        raw = read(self.seats.directory / f"server-{port}.pid").strip()
        return int(raw) if raw.isdecimal() and int(raw) > 0 else None

    def await_exit(self, port):
        pid = self.pid(port)
        if pid is None or not self.seats.alive({port}):
            return True
        for _ in range(140):
            if not pid_alive(pid):
                return True
            time.sleep(0.25)
        return False

    def force_exit(self, port):
        pid = self.pid(port)
        if pid is None or not self.seats.alive({port}):
            return True
        for sig in (signal.SIGTERM, signal.SIGKILL):
            try:
                os.kill(pid, sig)
            except ProcessLookupError:
                return True
            except OSError:
                return False
            for _ in range(20):
                if not pid_alive(pid):
                    return True
                time.sleep(0.25)
        return False

    def drop_jars(self, port):
        if not self.seats.alive({port}):
            (self.seats.directory / f"server-{port}.jarkey").unlink(missing_ok=True)
            shutil.rmtree(self.seats.directory / f"server-{port}.jars", ignore_errors=True)

    def sweep_jars(self):
        used = {read(path).strip() for path in self.seats.directory.glob("server-*.jarkey")}
        for path in self.seats.directory.glob("jars-*"):
            if path.is_dir() and path.name[5:] not in used and time.time() - mtime(path) > 660:
                shutil.rmtree(path, ignore_errors=True)

    def restart(self, port):
        viewers = object_of(self.seats.status(port, 5)).get("viewers") or 0
        marker = self.seats.directory / f"reattach-{port}"
        marker.parent.mkdir(parents=True, exist_ok=True)
        if viewers > 0:
            marker.write_text(f"{int(time.time())}\n")
        else:
            marker.unlink(missing_ok=True)
        post(port, "/shutdown", {"restart": True})

    def stop(self, args, port, key):
        mode = args[0] if args else ""
        multi = mode in ("--all", "--mine")
        if multi:
            prep.stop_servers()
            records = [str(p) for p in self.projects.glob("*/preparing.json")]
            if mode == "--all":
                records.insert(0, str(self.setup_record))
            stopped = bg.stop(records, str(self.root) if mode == "--mine" else "")
            rows = self.seats.live()
            if mode == "--mine":
                lines = [f"{p}\t{self.seats.status(p)}" for p, _, _ in rows]
                mine = {line.split("\t", 1)[0] for line in plan.own(lines, str(self.root), True)}
                rows = [row for row in rows if row[0] in mine]
            targets = [(p, {"port": int(p), "repo": repo}) for p, _, repo in rows]
        else:
            stopped = bg.stop([str(self.preparing(key))]) if key else []
            ports = [line.split("\t", 1)[0] for line in self.seats.repo_servers(key, any_version=True)] if key else [port]
            if not ports and not stopped:
                ports = [port]
            targets = [(p, int(p)) for p in ports]
        sent = [(p, value, post(p, "/shutdown", {})[1:]) for p, value in targets]
        done, failed = [], []
        for p, value, (status, transport) in sent:
            force = not transport and status not in ("200",)
            if (not force and self.await_exit(p)) or self.force_exit(p):
                self.drop_jars(p)
                self.sweep_jars()
                done.append(value)
            else:
                failed.append(value)
        result = {"ok": not failed, "stopped": len(done), "servers": done} if multi else {"ok": not failed, "ports": done}
        if stopped:
            result["stoppedPreparing"] = stopped
        if failed:
            result.update(failed=failed, error="Couldn't stop the servers in failed — they're still running")
        return result, int(bool(failed))

    def copy_jars(self, settings, port):
        cp = settings["PREVUE_CP"]
        jar = Path(cp.split(":", 1)[0])
        bridge = Path(settings["PREVUE_BRIDGE"])
        checks = subprocess.run(["cksum", str(jar), str(bridge)], stdout=subprocess.PIPE, check=False).stdout
        stamps = f"{int(mtime(jar))}\n{int(mtime(bridge))}\n".encode()
        key = checksum(checks + stamps)
        directory = self.seats.directory
        (directory / f"server-{port}.jarkey").write_text(key + "\n")
        jars = directory / f"jars-{key}"
        if jars.is_dir():
            jars.touch()
        self.sweep_jars()
        if not jars.is_dir():
            try:
                with tempfile.TemporaryDirectory(prefix=f".jars-{key}.", dir=directory) as scratch:
                    for item in jar, bridge:
                        shutil.copy2(item, scratch)
                    try:
                        os.rename(scratch, jars)
                    except OSError:
                        if not jars.is_dir():
                            raise
            except OSError:
                fail(f"Couldn't copy {jar} and {bridge} to {jars} for the server to run from", 1)
        return str(jars / jar.name) + cp[len(str(jar)):], str(jars / bridge.name)

    def ready_view(self, port, opened):
        state = object_of(self.seats.status(port))
        board = state.get("board") if not state.get("interactive") else None
        if board:
            cards = board.get("cards") or []
            if not cards or any(c.get("stale") or not c.get("rendered") for c in cards):
                return None
            out = {"ok": all(c.get("ok") is True for c in cards), "file": board.get("file"),
                   "gen": board.get("gen"), "complete": True, "cards": cards}
        elif state.get("last"):
            out = dict(state["last"])
        else:
            return None
        out["viewer"] = plan.viewer_at(port)
        if not opened:
            out["opened"] = False
        return out

    def failures(self, port):
        return [line for line in read(self.log_path(port)).splitlines() if FAILURE.search(line)]

    def reason(self, port):
        lines = self.failures(port) or [line for line in read(self.log_path(port)).splitlines()
                                        if line.strip() and not JVM_NOISE.search(line) and not line.lstrip().startswith("at ")]
        return re.sub(r"[\x00-\x1f]", "", lines[-1].replace("\t", " ")) if lines else ""

    def still_booting(self, port):
        pid = self.pid(port)
        return pid is not None and not self.failures(port) and pid_alive(pid)

    def begin(self, args, settings, port, foreground):
        directory = self.seats.directory
        directory.mkdir(parents=True, exist_ok=True)
        self.seats.alive(clean=True)
        for path in [*directory.glob("server-*.jarkey"), *directory.glob("server-*.jars")]:
            self.drop_jars(path.stem[len("server-"):])
        cp, bridge = self.copy_jars(settings, port)
        java, _ = self.jdk()
        jvm = [f"-Xmx{os.environ.get('PREVUE_HEAP') or '2g'}", "-XX:+UseG1GC", "-XX:MinHeapFreeRatio=10",
               "-XX:MaxHeapFreeRatio=30", "-XX:G1PeriodicGCInterval=30000", "-Djava.awt.headless=true",
               *[f"--add-opens={pkg}=ALL-UNNAMED" for pkg in ("java.base/java.lang", "java.base/java.util",
                                                            "java.desktop/sun.awt.image", "java.base/java.nio")]]
        aot, cache, lock = cache_args(java, [*jvm, cp], self.home / "aot", foreground)
        run = [str(Path(java) / "bin/java"), *jvm, *aot, "-cp", cp, "prevue.server.MainKt",
               "--layoutlib", settings["PREVUE_LAYOUTLIB"], "--compiler", settings["PREVUE_COMPILER"],
               "--bridge", bridge, "--viewer", settings["PREVUE_VIEWER"], *args, "--port", port, "--root", str(self.root)]
        pid_file = directory / f"server-{port}.pid"
        env = dict(os.environ, PREVUE_PID_FILE=str(pid_file))
        if foreground:
            sys.stdout.flush()
            sys.stderr.flush()
            os.execve(run[0], run, env)
        log = self.log_path(port)
        archive_log(log)
        with log.open("w") as writer:
            try:
                process = subprocess.Popen(run, env=env, stdout=writer, stderr=subprocess.STDOUT,
                                           stdin=subprocess.DEVNULL, start_new_session=True)
            except OSError as cause:
                writer.write(str(cause) + "\n")
                fail(f"The server didn't start — {cause}", 3, log=str(log))
        pid_file.write_text(f"{process.pid}\n")
        if lock:
            (lock / "pid").write_text(f"{process.pid}\n")
        for _ in range(60):
            if self.seats.status(port, 1) or self.failures(port) or process.poll() is not None:
                break
            time.sleep(0.5)
        if cache and any(re.search(r"\[(error|warning) *\]\[(aot|cds)", line) and "Preload Warning" not in line
                         for line in read(log).splitlines()):
            cache.unlink(missing_ok=True)
        for _ in range(60):
            if process.poll() is not None or not self.still_booting(port) or self.seats.status(port, 1):
                break
            time.sleep(0.5)
        if not self.seats.status(port):
            if process.poll() is None and self.still_booting(port):
                fail("The server is still starting — check with prevue status", 3, log=str(log))
            why = self.reason(port)
            fail("The server didn't start" + (f" — {why}" if why else ""), 3, log=str(log))

    def start(self, args, port, key):
        foreground = "--fg" in args
        if not os.environ.get("PREVUE_PREPARATION") and not key_of_status(self.seats.status(port)):
            if not self.seats.unreachable({port}):
                self.require_runtime()
                if not foreground:
                    return self.preparation("start", port, args)
        settings = toolchain(self.dist)
        if not baked(settings):
            return plan.runnable({"ok": False, "missing": ["toolchain"], "error": "No toolchain — prevue setup",
                                  "nextCall": plan.call("setup", background=True)}), 3
        if self.checkout and read(self.root / "VERSION") != read(self.dist / "VERSION"):
            shutil.copyfile(self.root / "VERSION", self.dist / "VERSION")
        try:
            cp = args[args.index("--classpath") + 1] if "--classpath" in args else ""
            show = args[args.index("--show") + 1] if "--show" in args else ""
        except IndexError:
            raise UsageError from None
        value = object_of(read(Path(cp))) if cp else {}
        module, variant = value.get("project", ""), value.get("variant", "")
        state = self.seats.status(port)
        current, _, _ = plan.server_status(state)
        disabled = "--no-open" in args or os.environ.get("NO_OPEN") == "1"
        if key_of_status(state):
            if module and current and not plan.hosts(state, module, variant):
                fail(f"That seat ({port}) has another app's server drawing {current} — drop --port to start in a free seat", 3)
            self.seats.mark_recent(key, port)
            viewer = plan.viewer_at(port)
            if show:
                target, _, index = show.partition("#")
                if not target.startswith("/") and os.path.exists(target):
                    target = absolute(target)
                payload = '{"target":%s,"index":%s,"params":{},"by":%s}' % (
                    json.dumps(target), index or "null", json.dumps(os.environ.get("PREVUE_BY") or "cli"))
                raw, status, rc = request(port, "/show", 120, payload)
                if rc:
                    open_viewer(viewer, disabled)
                    return self.unreachable(port), 3
                code = int(status != "200")
                if object_of(raw).get("board"):
                    raw, status, rc = post(port, "/wait", {"files": [target], "timeoutMs": 30000})
                    if rc:
                        open_viewer(viewer, disabled)
                        return self.unreachable(port), 3
                    raw, rendered = wait_view(raw, viewer)
                    code = int(status != "200") or rendered
                open_viewer(viewer, disabled)
                return raw, code
            open_viewer(viewer, disabled)
            raw, _, _ = request(port, "/status", 2, fail=True)
            return raw, 0
        self.require_runtime()
        if module and key:
            overlay = '/overlay/' + module.lstrip(":").replace(":", "_") + '"'
            for record in self.seats.repo_servers(key):
                if overlay in record:
                    previous = record.split("\t", 1)[0]
                    err(f"prevue: stopping the server ({previous}) drawing another variant of {module} and starting {variant}")
                    post(previous, "/shutdown", {})
                    self.await_exit(previous)
        if self.seats.unreachable({port}):
            return blocked_at(port), 3
        if os.environ.get("PREVUE_PREPARATION"):
            try:
                prep.update_state(os.environ["PREVUE_PREPARATION"], phase="environment", server=f"http://127.0.0.1:{port}/")
            except OSError as error:
                err(str(error))
        self.begin([a for a in args if a not in ("--fg", "--no-open")], settings, port, foreground)
        self.seats.mark_recent(key, port)
        viewer = plan.viewer_at(port)
        opened = open_viewer(viewer, disabled)
        if show:
            for _ in range(120):
                ready = self.ready_view(port, opened)
                if ready:
                    code = int(not ready.get("ok"))
                    return plan.agent_view(ready, detail=os.environ.get("PREVUE_DETAIL") == "1"), code
                if not self.seats.status(port) and self.failures(port):
                    why = self.reason(port)
                    fail("The server stopped" + (f" — {why}" if why else ""), 3, log=str(self.log_path(port)))
                time.sleep(0.5)
            return {"ok": False, "failure": "TIMEOUT", "message": "The server started but the images weren't all ready within 60 seconds",
                    "viewer": viewer, "log": str(self.log_path(port))}, 1
        raw, _, rc = request(port, "/status", 2, fail=True)
        return raw, rc

    def paths(self):
        settings = toolchain(self.dist)
        lib = settings.get("PREVUE_LIB", "")
        home = self.projects.parent
        items = [
            ("plugin", str(self.root), "The plugin itself. Installed fresh for each version — so only our own files live here"),
            ("layoutlib", settings.get("PREVUE_LAYOUTLIB"), "Shared toolchain. Independent of the plugin version"),
            ("compiler", settings.get("PREVUE_COMPILER"), "Shared toolchain. Independent of the plugin version"),
            ("lib", lib, "Third-party jars the server reads. The name is a hash of the dependency set, so they're downloaded again only when it changes"),
            ("projects", str(self.projects), "Per-repository classpath dumps · overlays · PNGs"),
            ("aot", str(home / "aot"), "Ahead-of-time class cache that speeds up server start. One per JDK and Prevue build; set PREVUE_AOT=0 to turn it off"),
        ]
        cmdlines = toolchain_libs.running_cmdlines()
        installed = toolchain_libs.installed_libs(str(Path.home()), toolchain_libs.plugin_installs(str(Path.home())))
        root = str(home / "toolchain")
        return {"ok": True, "paths": [{"what": what, "path": path or None,
                                      "mb": toolchain_libs.size_mb(path) if path and os.path.exists(path) else None, "note": note}
                                     for what, path, note in items], "toolchainRoot": root,
                "libCopies": toolchain_libs.copies(root, lib, installed, cmdlines),
                "libCopiesNote": ("Each plugin update that changes dependencies leaves an older lib copy behind. Copies with deletable true are used by "
                                  "no installed plugin, this plugin or a running server, so they can be deleted"
                                  if cmdlines is not None else "Couldn't list running processes, so no copy is marked deletable — run prevue paths outside the sandbox"),
                "note": "toolchainRoot, projects and aot can be deleted — prevue setup downloads the toolchain again and doctor says what else to recreate"}
