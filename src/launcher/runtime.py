import json
import os
from pathlib import Path
import re
import subprocess
import sys

from launcher import jdk_find, jdk_rule, prevue_background as bg, prevue_plan as plan
from launcher.locations import CHECKOUT, DIST, ROOT
from launcher.seats import Seats, key_of_status, read, repo_key, repo_root, working_directory

NO_GRADLEW = ("gradlew not found — Prevue reads Gradle builds only (it runs Gradle once to read the classpath). "
              "If this is a Gradle repository, give its root with --project")


class UsageError(Exception):
    pass


class ResultError(Exception):
    def __init__(self, response, code):
        self.response = response
        self.code = code


def fail(message, code=2, **fields):
    raise ResultError(dict(ok=False, error=message, **fields), code)


def err(message):
    print(message, file=sys.stderr, flush=True)


def blocked_at(port):
    response = {"ok": False, "error": NETWORK_BLOCKED, "port": int(port), "networkBlocked": True}
    if port.startswith("0") and len(port) > 1:
        return json.dumps(response, ensure_ascii=False, separators=(",", ":")).replace(
            f'"port":{int(port)},', f'"port":{port},')
    return response


def binary(path):
    return os.access(path, os.X_OK)


def arguments(args, valued, flags):
    args = iter(args)
    for value in args:
        if value in valued:
            try:
                yield value, next(args)
            except StopIteration:
                raise UsageError from None
        elif value in flags:
            yield value, True
        else:
            yield None, value


def toolchain(dist):
    variables = {"DIST": str(dist), "HOME": str(Path.home())}
    settings = {}
    for line in read(dist / "server/prevue-env").splitlines():
        match = re.fullmatch(r'(PREVUE_[A-Z]+)="([^"]*)"', line)
        if match:
            name, value = match.groups()
            settings[name] = re.sub(r"\$(DIST|HOME)(?![A-Za-z0-9_])", lambda token: variables[token[1]], value)
    return settings


def baked(settings):
    return all(os.path.isdir(settings.get(key, "")) for key in ("PREVUE_LAYOUTLIB", "PREVUE_COMPILER", "PREVUE_LIB"))


class Runtime:
    def __init__(self, port_base):
        self.root = ROOT
        self.dist = DIST
        self.checkout = CHECKOUT
        self.projects = Path.home() / ".prevue/projects"
        self.setup_record = self.projects.parent / "setup-preparing.json"
        self.home = Path(os.environ.get("PREVUE_HOME") or self.projects.parent)
        self.seats = Seats(self.root, self.home, port_base)
        self._jdk = None

    def unreachable(self, port):
        if self.seats.alive({port}):
            return blocked_at(port)
        return {"ok": False, "error": f"No server (http://127.0.0.1:{port}) — see what is missing with prevue doctor <file>",
                "server": False}

    def preparing(self, key):
        return self.projects / key / "preparing.json"

    def jdk(self):
        if self._jdk is None:
            if os.environ.get("PREVUE_JDK"):
                self._jdk = os.environ["PREVUE_JDK"], "PREVUE_JDK"
                return self._jdk
            supplied = os.environ.get("PREVUE_JDK_RESOLVED", "")
            if supplied:
                path, _, source = supplied.partition("\t")
                self._jdk = (path, source) if path and source else ("/Applications/Android Studio.app/Contents/jbr/Contents/Home", "error")
            else:
                self._jdk = jdk_find.find(*jdk_find.search_places(os.environ))
                if not self._jdk[0]:
                    self._jdk = ("/Applications/Android Studio.app/Contents/jbr/Contents/Home", "error")
            os.environ["PREVUE_JDK_RESOLVED"] = "\t".join(self._jdk)
        return self._jdk

    def runtime_missing(self, sdk_required=True):
        java, source = self.jdk()
        parsed = jdk_find.version(java)
        version = parsed[0] if parsed else None
        found = str(version or "") if binary(Path(java) / "bin/java") else ""
        missing_jdk = "" if binary(Path(java) / "bin/java") and (not version or version >= 21) else java
        sdk = Path(os.environ.get("ANDROID_HOME") or os.environ.get("ANDROID_SDK_ROOT") or Path.home() / "Library/Android/sdk")
        missing_sdk = str(sdk) if sdk_required and not any(path.is_file() for path in sdk.glob("platforms/*/android.jar")) else ""
        return missing_jdk, found, missing_sdk, source

    def require_runtime(self, sdk_required=True):
        missing = self.runtime_missing(sdk_required)
        if missing[0] or missing[2]:
            raise ResultError(plan.runnable(plan.runtime_missing(*missing)), 3)

    def gradle_jdk(self, repo, module_dir):
        project = self.projects / repo_key(repo)
        wrapper = read(Path(repo) / "gradle/wrapper/gradle-wrapper.properties")
        version = re.search(r"gradle-([0-9][0-9.]*)-(?:bin|all)", wrapper)
        try:
            processes = subprocess.run(["ps", "-axo", "pid=,lstart=,command="], capture_output=True, text=True,
                                       env=dict(os.environ, LC_ALL="C")).stdout
        except OSError:
            processes = ""
        value, code = jdk_rule.main([version[1] if version else "", str(project / "gradle-jdk"), repo,
                                     os.environ.get("GRADLE_USER_HOME") or str(Path.home() / ".gradle"), module_dir],
                                    processes, os.environ)
        if value:
            return value
        guessed = self.gradle_jdk_guess(repo)
        if code == 2:
            return jdk_rule.main(["fallback", repo, str(project / "warmup-runs.jsonl"), guessed], "", os.environ)[0]
        return guessed

    def gradle_jdk_guess(self, repo):
        root = Path(repo)
        home = os.environ.get("JAVA_HOME", "")
        matches = [
            (r"^java\.home=(.*)$", ".gradle/config.properties"),
            (r'<option name="gradleJvm" value="([^"]*)"', ".idea/gradle.xml"),
            (r"^org\.gradle\.java\.home=(.*)$", "gradle.properties"),
        ]
        for pattern, filename in matches:
            match = re.search(pattern, read(root / filename), re.M)
            if match:
                path = home if filename == ".idea/gradle.xml" and match[1] == "#JAVA_HOME" else match[1]
                if filename == ".gradle/config.properties":
                    path = path.replace("\\:", ":").replace("\\=", "=")
                if path and binary(Path(path) / "bin/java"):
                    source = ".idea/gradle.xml (#JAVA_HOME)" if match[1] == "#JAVA_HOME" else filename
                    return f"{path}\t{source}"
        if home and binary(Path(home) / "bin/java"):
            return f"{home}\tJAVA_HOME (guessed — no project record or build log)"
        try:
            probe = subprocess.run(["java", "-XshowSettings:properties", "-version"], capture_output=True, text=True)
            match = re.search(r"^\s*java\.home = (.*)$", probe.stderr, re.M)
            if match and binary(Path(match[1]) / "bin/java"):
                return f"{match[1]}\tjava on PATH (guessed — no project record or build log)"
        except OSError:
            pass
        java, _ = self.jdk()
        if binary(Path(java) / "bin/java"):
            return f"{java}\tthe server's JDK (guessed — no java in the shell)"
        return "\tnone"

    def plan(self, file, project="", module=""):
        repo = repo_root(project or file or working_directory())
        if not repo:
            return {"ok": False, "error": NO_GRADLEW}, 2
        if not module:
            module, problem = plan.locate_module(repo, file)
            if problem:
                return plan.runnable(problem), 2
        module = ":" + module.lstrip(":")
        return plan.plan(repo, module, file, baked(toolchain(self.dist)),
                         self.gradle_jdk(repo, plan.module_dir(repo, module)), str(self.projects))

    def doctor(self, file):
        out, rc = self.plan(file)
        root = repo_root(file)
        key = repo_key(root) if root else ""
        seat = self.seats.choose(key, out.get("module") or "") if key else None
        raw = self.seats.status(seat) if seat else ""
        alive = bool(key_of_status(raw))
        blocked = bool(seat and not alive and self.seats.unreachable({seat}))
        viewer = plan.viewer_at(seat) if alive or blocked else ""
        dmod, dmods, _ = plan.server_status(raw if alive else "")
        project = self.projects / key
        records = [str(self.setup_record)] + ([str(self.preparing(key))] if key else [])
        runs = [self.projects.parent / "setup-runs.jsonl"] + ([project / "warmup-runs.jsonl"] if key else [])
        last = [row for path in runs if (row := bg.last_run(str(path), file))]
        return plan.doctor(out, rc, alive, viewer, file, dmod, blocked, NETWORK_BLOCKED, os.environ, dmods,
                           plan.restart_stale(raw), *self.runtime_missing(), bg.preparing(records), last)


NETWORK_BLOCKED = ("The server is alive but this shell can't reach 127.0.0.1 — the sandbox is blocking the network. "
                   "Don't restart the server; run this command again in a shell with network access "
                   "(Codex: sandbox_workspace_write.network_access=true or escalated)")
