from collections import deque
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

from launcher import auth, jdk_find, prevue_background as bg, prevue_plan as plan, prevue_prepare as prep, toolchain_libs
from launcher.call import worker_argv
from launcher.locations import gradle_command
from launcher.owned_process import service_options
from launcher.prevue_result import exit_code, placed
from launcher.process import archive_log, cache_args, checksum, mtime
from launcher.runtime import ResultError, Runtime, android_env, baked, blocked_at, err, fail, toolchain
from launcher.seats import absolute, key_of, key_of_status, object_of, read, repo_key, repo_root, start_paths, target_of
from launcher.server_records import read_pid_file, record_identity, signal0
from launcher.warmup import Warmup

NO_FREE_SEAT = "No free seat — all ten seats are held by other repositories. Ask the person to close unused preview servers."
REQUEST_LIMIT = 120
FAILURE = re.compile(r"^\[prevue [0-9:]+\] (서버 실패|서버 시작·실행 실패|포트를 열지 못했다)")
JVM_NOISE = re.compile(r"^(Temporary AOTConfiguration|Launching child process|Picked up JAVA_TOOL_OPTIONS|"
                       r"Reading AOTConfiguration|AOTCache creation|Removed temporary AOT|\[[0-9.]*s\]\[[a-z]* *\] *\[(aot|cds))")


SERVER_FLAGS = (("classpath", "--classpath"), ("resourcesFrom", "--resources-from"), ("show", "--show"), ("watch", "--watch"),
                ("noWatch", "--no-watch"), ("idle", "--idle"))


def server_flags(given):
    flags = []
    for name, flag in SERVER_FLAGS:
        value = given.get(name)
        if value is True:
            flags.append(flag)
        elif value:
            flags += [word for item in (value if isinstance(value, list) else [value]) for word in (flag, item)]
    return flags


def open_viewer(url, disabled=False):
    return prep.open_browser(url, disabled)


def pid_alive(pid):
    return signal0(pid) != "esrch"


def sandbox_response(command):
    if plan.agy_sandboxed(os.environ):
        return {"ok": False, "needsEscalation": True,
                "error": f"{command} doesn't run inside the agy sandbox — report the restriction and stop"}
    if command in {"setup", "warmup"} and os.environ.get("CODEX_SANDBOX") == "seatbelt":
        return {"ok": False, "needsEscalation": True,
                "error": f"{command} doesn't run inside the Codex sandbox — report the restriction and stop"}
    return None


class Launcher(Runtime):
    def run(self, command, given, port, key=""):
        commands = {"doctor": self.doctor_command, "setup": self.setup, "paths": self.paths,
                    "warmup": lambda given: self.warmup(given, port), "log": lambda given: self.log(given, port),
                    "start": lambda given: self.start(given, port, key), "stop": lambda given: self.stop(given, port, key)}
        try:
            return commands[command](given)
        except ResultError as error:
            return error.response, error.code

    def post(self, port, path, data):
        return self.seats.request(port, path, 120, json.dumps(data, ensure_ascii=False))

    def viewer(self, port):
        return plan.viewer_at(port, self.call.lang)

    def open_viewer(self, url, disabled):
        return open_viewer(url, disabled or bool(self.call.preparation))

    def doctor_command(self, given):
        file = absolute(given["file"])
        if file is None:
            fail(f"No such file: {given['file']}")
        return self.doctor(file)

    def start_for(self, file, timeout, explicit_port=""):
        out, _ = self.doctor(file)
        root = repo_root(file)
        record = self.preparing(repo_key(root))
        missing = set(out.get("missing") or ())
        if "preparing" in missing and missing <= {"preparing", "server"}:
            bg.wait(timeout, [str(self.setup_record), str(record)])
            out, _ = self.doctor(file)
        arguments = plan.autostart(out, str(record.with_name("warmup-runs.jsonl")), file)
        if arguments:
            arguments = dict(arguments, show=file, timeout=timeout)
            key = repo_key(root)
            port = explicit_port or self.seats.choose(key, *target_of(start_paths(arguments)))
            if not port:
                return {"ok": False, "error": NO_FREE_SEAT}, 3, None
            result, code = self.run("start", arguments, port, key)
            return result, code, port
        if out.get("missing") == ["server"]:
            out = {k: out[k] for k in ("ok", "missing", "nextCall", "viewer") if k in out}
        if "preparing" in (out.get("missing") or []) and set(out["missing"]) <= {"preparing", "server"}:
            out["outcome"] = "Preparing"
        return out, 3, None

    def background(self, command, record, log, runs, file, given, enabled):
        if self.call.background == str(record):
            return None
        if not enabled:
            return bg.refuse(str(record), file)
        child = self.call._replace(background=str(record), jdk=self.jdk())
        return bg.start(str(record), str(log), str(runs), command, str(self.root), file, worker_argv(child, command, given),
                        os.path.realpath(self.home))

    def setup(self, given):
        offline = bool(given.get("offline"))
        opts = ["--offline"] if offline else []
        had = baked(toolchain(self.dist))
        self.require_runtime(False)
        java, _ = self.jdk()
        env = dict(os.environ, JAVA_HOME=java)
        if os.name == "nt":
            env["HOME"] = str(Path.home())
        started = self.background("setup", self.setup_record, self.setup_record.with_name("setup-background.log"),
                                  self.setup_record.with_name("setup-runs.jsonl"), "", {"offline": offline}, given.get("background"))
        if started:
            return started
        if self.checkout:
            result = subprocess.run(["sh", str(self.checkout / "tools/bake-plugin.sh"), str(self.dist)],
                                    env=dict(env, GRADLE_FLAGS=" ".join(opts)), stdout=sys.stderr)
            if result.returncode:
                fail("Couldn't build this checkout's executable — the cause is in the output above", 1)
        command = [gradle_command(self.dist / "toolchain"), "-q", "syncToolchain", *opts]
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
                return {"ok": False, "missing": ["toolchain"],
                        "error": "Cannot build from the downloaded components — they need to be downloaded again",
                        "nextCall": plan.call("setup")}, 1
        if result.returncode:
            fail("The toolchain download failed — the cause is in the Gradle output above", 1)
        if not baked(toolchain(self.dist)):
            fail(f"The build finished but {self.dist / 'server/prevue-env'} or the toolchain it points to is missing", 1)
        return {"ok": True, "toolchain": True, "alreadyHad": had}, 0

    def preparation(self, command, port, given):
        return prep.run(command, port, given, self.call._replace(jdk=self._jdk or ()))

    def warmup(self, given, port):
        background = given.get("background")
        if given.get("show") and not background and not self.call.preparation:
            return self.preparation("warmup", port, given)
        warmup = Warmup(self, given)
        started = self.background("warmup", warmup.record, warmup.record.with_name("warmup-background.log"), warmup.runs, warmup.file,
                                  {name: value for name, value in given.items() if name not in ("show", "background")}, background)
        return started or warmup.run()

    def log_path(self, port):
        return self.seats.directory / f"server-{port}.log"

    def log(self, given, port):
        count = int(given.get("lines", 40))
        if os.name != "nt":
            result = subprocess.run(["tail", "-n", str(count), str(self.log_path(port))],
                                    stdout=subprocess.PIPE, text=True)
            return result.stdout.rstrip("\n"), result.returncode
        try:
            with self.log_path(port).open(encoding="utf-8", errors="replace") as lines:
                return "".join(deque(lines, maxlen=count)).rstrip("\n") if count else "", 0
        except (OSError, ValueError):
            return "", 1

    def pid(self, port):
        try:
            return record_identity(read_pid_file(self.seats.directory / f"server-{port}.pid"))[0]
        except OSError:
            return None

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
        if os.name == "nt":
            return False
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
        self.post(port, "/shutdown", {"restart": True})

    def stop(self, given, port, key):
        mine = bool(given.get("mine"))
        multi = mine or bool(given.get("all"))
        if multi:
            prep.stop_servers()
            records = [str(p) for p in self.projects.glob("*/preparing.json")]
            if not mine:
                records.insert(0, str(self.setup_record))
            stopped, unconfirmed = (bg.stop(records, root=str(self.root)) if mine
                                    else bg.stop(records, home=str(self.home), shared=str(self.projects.parent)))
            rows = self.seats.live()
            if mine:
                lines = [f"{p}\t{self.seats.status(p)}" for p, _, _ in rows]
                own = {line.split("\t", 1)[0] for line in plan.own(lines, str(self.root), True)}
                rows = [row for row in rows if row[0] in own]
            targets = [(p, {"port": int(p), "repo": repo}) for p, _, repo in rows]
        else:
            stopped, unconfirmed = bg.stop([str(self.preparing(key))]) if key else ([], [])
            ports = [line.split("\t", 1)[0] for line in self.seats.repo_servers(key, any_version=True)] if key else [port]
            if not ports and not stopped and not unconfirmed:
                ports = [port]
            targets = [(p, int(p)) for p in ports]
        directory = self.seats.directory
        auth.cancel_restarts(directory, port=None if multi or key else port,
                             checkout=str(self.root) if mine else None, project=key if not multi else None)
        sessions = {p: auth.selected(directory, p) for p, _ in targets}
        sent = [(p, value, self.post(p, "/shutdown", {})[1:]) for p, value in targets]
        done, failed = [], []
        for p, value, (status, transport) in sent:
            if status == "401":
                failed.append(value)
                continue
            force = not transport and status not in ("200",)
            if (not force and self.await_exit(p)) or self.force_exit(p):
                if sessions[p]:
                    shutil.rmtree(sessions[p], ignore_errors=True)
                self.drop_jars(p)
                self.sweep_jars()
                done.append(value)
            else:
                failed.append(value)
        ok = not (failed or unconfirmed)
        result = {"ok": ok, "stopped": len(done), "servers": done} if multi else {"ok": ok, "ports": done}
        if stopped:
            result["stoppedPreparing"] = stopped
        if unconfirmed:
            result.update(failedPreparing=unconfirmed, error="Couldn't confirm that the background preparation stopped")
        if failed:
            result.update(failed=failed, error="Couldn't stop the servers in failed — they're still running")
        return result, int(not ok)

    def copy_jars(self, settings, port):
        cp = settings["PREVUE_CP"]
        jar_path, separator, rest = cp.partition(os.pathsep)
        jar = Path(jar_path)
        bridge = Path(settings["PREVUE_BRIDGE"])
        if os.name == "nt":
            checks = "".join(checksum(item.read_bytes()) for item in (jar, bridge)).encode()
        else:
            checks = subprocess.run(["cksum", str(jar), str(bridge)], stdout=subprocess.PIPE, check=False).stdout
        stamps = f"{int(mtime(jar))}\n{int(mtime(bridge))}\n".encode()
        key = checksum(checks + stamps)
        directory = self.seats.directory
        (directory / f"server-{port}.jarkey").write_text(key + "\n")
        jars = directory / f"jars-{key}"
        if jars.is_dir():
            os.utime(jars, None)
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
        return str(jars / jar.name) + separator + rest, str(jars / bridge.name)

    def drawn(self, port, given, timeout, log="", **more):
        target, _, index = given["show"].partition("#")
        body = {"target": target, "timeout": timeout, "detail": self.call.detail, "by": self.call.by}
        if index:
            body["index"] = int(index)
        raw, status, rc = self.seats.checked_request(port, "/show", timeout + REQUEST_LIMIT, json.dumps(body, ensure_ascii=False))
        if rc:
            return None
        data = object_of(raw)
        if not data:
            return raw, 1
        if log or data.get("tab"):
            more = {"viewer": self.viewer(port), **({"closedTab": data["closedTab"]} if "closedTab" in data else {}), **more}
        if log and data.get("outcome") == "TimedOut":
            more["log"] = log
        return placed(data, **more), exit_code(data, status)

    def failures(self, port):
        return [line for line in read(self.log_path(port)).splitlines() if FAILURE.search(line)]

    def reason(self, port):
        lines = self.failures(port) or [line for line in read(self.log_path(port)).splitlines()
                                        if line.strip() and not JVM_NOISE.search(line) and not line.lstrip().startswith("at ")]
        return re.sub(r"[\x00-\x1f]", "", lines[-1].replace("\t", " ")) if lines else ""

    def still_booting(self, port):
        pid = self.pid(port)
        return pid is not None and not self.failures(port) and pid_alive(pid)

    def begin(self, given, settings, port):
        directory = self.seats.directory
        auth.trusted(directory)
        self.seats.alive(clean=True)
        for path in [*directory.glob("server-*.jarkey"), *directory.glob("server-*.jars")]:
            self.drop_jars(path.stem[len("server-"):])
        cp, bridge = self.copy_jars(settings, port)
        java, _ = self.jdk()
        jvm = [f"-Xmx{os.environ.get('PREVUE_HEAP') or '2g'}", "-XX:+UseG1GC", "-XX:MinHeapFreeRatio=10",
               "-XX:MaxHeapFreeRatio=30", "-XX:G1PeriodicGCInterval=30000", "-Djava.awt.headless=true",
               *[f"--add-opens={pkg}=ALL-UNNAMED" for pkg in ("java.base/java.lang", "java.base/java.util",
                                                            "java.desktop/sun.awt.image", "java.base/java.nio")]]
        if os.name == "nt":
            jvm += ["-Dstdout.encoding=UTF-8", "-Dstderr.encoding=UTF-8"]
        aot, cache, lock = cache_args(java, [*jvm, cp], self.home / "aot")
        run = [jdk_find.java_path(java), *jvm, *aot, "-cp", cp, "prevue.server.MainKt",
               "--layoutlib", settings["PREVUE_LAYOUTLIB"], "--compiler", settings["PREVUE_COMPILER"],
               "--bridge", bridge, "--viewer", settings["PREVUE_VIEWER"], *server_flags(given), "--port", port, "--root", str(self.root)]
        pid_file = directory / f"server-{port}.pid"
        target = json.dumps([str(self.root), str(Path(given["classpath"]).resolve()), given.get("resourcesFrom"), key_of([given["classpath"]])])
        folder = auth.session(directory, port, target)
        env = android_env(PREVUE_PID_FILE=str(pid_file), PREVUE_SESSION=str(folder.resolve()))
        log = self.log_path(port)
        archive_log(log)
        with log.open("w") as writer:
            try:
                process = subprocess.Popen(run, stdout=writer, stderr=subprocess.STDOUT, stdin=subprocess.DEVNULL,
                                           **service_options(env))
            except OSError as cause:
                writer.write(str(cause) + "\n")
                fail(f"The server didn't start — {cause}", 3, log=str(log))
        if os.name == "nt":
            from launcher.windows_process import start_time

            started = start_time(process.pid)
            try:
                auth.write(pid_file, f"{process.pid} {started}\n" if started is not None else f"{process.pid}\n")
            except OSError as cause:
                process.terminate()
                process.wait(timeout=5)
                fail(f"Couldn't publish the preview server's PID: {cause}", 3, log=str(log))
        else:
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
                fail("The server is still starting — call status with project set to the repository folder", 3, log=str(log))
            why = self.reason(port)
            fail("The server didn't start" + (f" — {why}" if why else ""), 3, log=str(log))

    def start(self, given, port, key):
        if not self.call.preparation and not key_of_status(self.seats.status(port, selected=True)):
            if not self.seats.unreachable({port}):
                self.require_runtime()
                return self.preparation("start", port, given)
        settings = toolchain(self.dist)
        if not baked(settings):
            return {"ok": False, "missing": ["toolchain"], "error": "No toolchain. Ask for approval before setup.", "nextCall": plan.call("setup")}, 3
        if self.checkout and read(self.root / "VERSION") != read(self.dist / "VERSION"):
            shutil.copyfile(self.root / "VERSION", self.dist / "VERSION")
        show = given.get("show", "")
        value = object_of(read(Path(given["classpath"])))
        module, variant = value.get("project", ""), value.get("variant", "")
        state = self.seats.status(port, selected=True)
        current, _, _ = plan.server_status(state)
        disabled = bool(given.get("noOpen")) or os.environ.get("NO_OPEN") == "1"
        if key_of_status(state):
            if module and current and not plan.hosts(state, module, variant):
                fail(f"That seat ({port}) has another app's server drawing {current} — call show with the absolute file path as target", 3)
            self.seats.mark_recent(key, port)
            viewer = self.viewer(port)
            if show:
                answer = self.drawn(port, given, given.get("timeout") or 30)
                self.open_viewer(viewer, disabled)
                return answer or (self.unreachable(port), 3)
            self.open_viewer(viewer, disabled)
            raw, _, _ = self.seats.checked_request(port, "/status", 2, fail=True)
            return raw, 0
        self.require_runtime()
        if module and key:
            overlay = "/overlay/" + module.lstrip(":").replace(":", "_")
            for record in self.seats.repo_servers(key):
                previous, _, value = record.partition("\t")
                current_overlay = object_of(value).get("overlay") or ""
                if current_overlay.replace(os.sep, "/").endswith(overlay):
                    err(f"prevue: stopping the server ({previous}) drawing another variant of {module} and starting {variant}")
                    self.post(previous, "/shutdown", {})
                    self.await_exit(previous)
        if self.seats.unreachable({port}):
            return blocked_at(port), 3
        if self.seats.checked_request(port, "/server", 2)[2] != 7:
            fail("Port is occupied or cannot be authenticated. Check the Prevue installation and version.", 3)
        if self.call.preparation:
            try:
                prep.update_state(self.call.preparation, phase="environment", server=f"http://127.0.0.1:{port}/")
            except OSError as error:
                err(str(error))
        self.begin(given, settings, port)
        self.seats.mark_recent(key, port)
        viewer = self.viewer(port)
        opened = self.open_viewer(viewer, disabled)
        if show:
            answer = self.drawn(port, given, given.get("timeout") or 60, str(self.log_path(port)), **({} if opened else {"opened": False}))
            if answer:
                return answer
            if self.failures(port):
                why = self.reason(port)
                fail("The server stopped" + (f" — {why}" if why else ""), 3, log=str(self.log_path(port)))
            return self.unreachable(port), 3
        raw, _, rc = self.seats.checked_request(port, "/status", 2, fail=True)
        return raw, rc

    def paths(self, _given):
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
                                  if cmdlines is not None else "Couldn't list running processes, so no copy is marked deletable — report the restriction and stop"),
                "note": "toolchainRoot, projects and aot can be deleted — setup downloads the toolchain again and doctor says what else to recreate"}, 0
