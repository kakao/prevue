import json
import os
from pathlib import Path
import re
import subprocess
import sys

from launcher import jdk_find, jdk_rule, prevue_background as bg, prevue_plan as plan
from launcher.locations import CHECKOUT, DIST, ROOT
from launcher.seats import Seats, key_of_status, read, repo_key, repo_root

NO_GRADLEW = ("gradlew not found — Prevue reads Gradle builds only (it runs Gradle once to read the classpath). "
              "If this is a Gradle repository, pass its root as project")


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


def android_sdk():
    default = Path.home() / ("AppData/Local/Android/Sdk" if os.name == "nt" else "Library/Android/sdk")
    return Path(os.environ.get("ANDROID_HOME") or os.environ.get("ANDROID_SDK_ROOT") or default)


def android_env(**settings):
    env = dict(os.environ, **settings)
    if os.name == "nt" and android_sdk().is_dir():
        env.setdefault("ANDROID_HOME", str(android_sdk()))
    return env


def toolchain(dist):
    variables = {"DIST": str(dist), "HOME": str(Path.home())}
    settings = {}
    for line in read(dist / "server/prevue-env").splitlines():
        match = re.fullmatch(r'(PREVUE_[A-Z]+)="([^"]*)"', line)
        if match:
            name, value = match.groups()
            if name == "PREVUE_CP":
                value = value.replace(":", os.pathsep)
            settings[name] = re.sub(r"\$(DIST|HOME)(?![A-Za-z0-9_])", lambda token: variables[token[1]], value)
    return settings


def baked(settings):
    return all(os.path.isdir(settings.get(key, "")) for key in ("PREVUE_LAYOUTLIB", "PREVUE_COMPILER", "PREVUE_LIB"))


class Runtime:
    def __init__(self, call, run=subprocess.run):
        self.call = call
        self.root = ROOT
        self.dist = DIST
        self.checkout = CHECKOUT
        self.projects = Path.home() / ".prevue/projects"
        self.setup_record = self.projects.parent / "setup-preparing.json"
        self.home = Path(os.environ.get("PREVUE_HOME") or self.projects.parent)
        self.seats = Seats(self.root, self.home, call.port_base, run)
        self._jdk = tuple(call.jdk) or None

    def unreachable(self, port):
        if self.seats.alive({port}):
            return blocked_at(port)
        return {"ok": False, "error": f"No server (http://127.0.0.1:{port}) — call doctor with file set to the absolute preview file path",
                "server": False}

    def preparing(self, key):
        return self.projects / key / "preparing.json"

    def jdk(self):
        if self._jdk is None:
            if os.environ.get("PREVUE_JDK"):
                self._jdk = os.environ["PREVUE_JDK"], "PREVUE_JDK"
                return self._jdk
            preferred, found = jdk_find.search_places(os.environ)
            self._jdk = jdk_find.find(preferred, found)
            if not self._jdk[0]:
                self._jdk = (preferred[0] if preferred else str(Path.home()), "error")
        return self._jdk

    def runtime_missing(self, sdk_required=True):
        java, source = self.jdk()
        parsed = jdk_find.version(java)
        version = parsed[0] if parsed else None
        found = str(version or "") if jdk_find.has_java(java) else ""
        missing_jdk = "" if jdk_find.has_java(java) and (not version or version >= 21) else java
        sdk = android_sdk()
        missing_sdk = str(sdk) if sdk_required and not any(path.is_file() for path in sdk.glob("platforms/*/android.jar")) else ""
        return missing_jdk, found, missing_sdk, source

    def require_runtime(self, sdk_required=True):
        missing = self.runtime_missing(sdk_required)
        if missing[0] or missing[2]:
            raise ResultError(plan.runtime_missing(*missing), 3)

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
                if path and jdk_find.has_java(path):
                    source = ".idea/gradle.xml (#JAVA_HOME)" if match[1] == "#JAVA_HOME" else filename
                    return f"{path}\t{source}"
        if home and jdk_find.has_java(home):
            return f"{home}\tJAVA_HOME (guessed — no project record or build log)"
        try:
            probe = subprocess.run(["java", "-XshowSettings:properties", "-version"], capture_output=True, text=True)
            match = re.search(r"^\s*java\.home = (.*)$", probe.stderr, re.M)
            if match and jdk_find.has_java(match[1]):
                return f"{match[1]}\tjava on PATH (guessed — no project record or build log)"
        except OSError:
            pass
        java, _ = self.jdk()
        if jdk_find.has_java(java):
            return f"{java}\tthe server's JDK (guessed — no java in the shell)"
        return "\tnone"

    def plan(self, file, project="", module=""):
        repo = repo_root(project or file or self.call.cwd)
        if not repo:
            return {"ok": False, "error": NO_GRADLEW}, 2
        if not module:
            module, problem = plan.locate_module(repo, file)
            if problem:
                return problem, 2
        module = ":" + module.lstrip(":")
        return plan.plan(repo, module, file, baked(toolchain(self.dist)),
                         self.gradle_jdk(repo, plan.module_dir(repo, module)), str(self.projects))

    def doctor(self, file):
        out, rc = self.plan(file)
        root = repo_root(file)
        key = repo_key(root) if root else ""
        seat = self.seats.choose(key, out.get("module") or "") if key else None
        raw = self.seats.status(seat, selected=True) if seat else ""
        alive = bool(key_of_status(raw))
        blocked = bool(seat and not alive and self.seats.unreachable({seat}))
        viewer = plan.viewer_at(seat, self.call.lang) if alive or blocked else ""
        dmod, dmods, _ = plan.server_status(raw if alive else "")
        project = self.projects / key
        records = [str(self.setup_record)] + ([str(self.preparing(key))] if key else [])
        runs = [self.projects.parent / "setup-runs.jsonl"] + ([project / "warmup-runs.jsonl"] if key else [])
        last = [row for path in runs if (row := bg.last_run(str(path), file))]
        return plan.doctor(out, rc, alive, viewer, file, dmod, blocked, NETWORK_BLOCKED, os.environ, dmods,
                           plan.restart_stale(raw, file), *self.runtime_missing(), bg.preparing(records), last, self.call.mcp)


NETWORK_BLOCKED = ("The preview server is running but the MCP server cannot reach 127.0.0.1. "
                   "Report the local network restriction and stop. Do not restart the preview server.")
