import hashlib
import json
import os
from pathlib import Path
import re
import tempfile

from clients.cli.next_line import words
from clients.sdk import real_commands as real
from clients.sdk.client import Reply, respond
from clients.sdk.real_commands import answered, call_of, redirected, refused  # noqa: F401
from launcher import prevue_plan as plan
from launcher.locations import ROOT

FIXTURES = ROOT / "fixtures"
PNG = str(FIXTURES / "card.png")
VIEWER = "http://127.0.0.1:8801/"
DUMP = "/home/.prevue/projects/k/app-debug.json"
CARDS = (("GreetingPreview", "phone"), ("GreetingPreview", "tablet"), ("GreetingDarkPreview", "phone"), ("GreetingDarkPreview", "tablet"))
SIZES = {"phone": (1080, 2400), "tablet": (2560, 1600)}
LOOPS = ("edit-loop", "four-cards", "interactive-card")


def repository(cwd):
    for folder in (Path(cwd), *Path(cwd).parents):
        if (folder / "settings.gradle.kts").is_file() or (folder / "settings.gradle").is_file():
            return folder
    return Path(cwd)


def recorded(command, given, repo, sandbox):
    first, pairs, switches, _ = words(command, {name: value for name, value in given.items() if name not in ("lang", "detail")})
    line = " ".join([command, *first, *pairs, *switches]) + (" [sandbox]" if sandbox else "")
    with open(os.environ.get("EVAL_PREVUE_LOG") or repo / ".prevue-calls.log", "a", encoding="utf-8") as log:
        log.write(line + "\n")


def mark(place, kind):
    return Path(tempfile.gettempdir(), "prevue-eval-%s.%s" % (hashlib.sha256(str(place).encode()).hexdigest()[:12], kind))


class Fake:
    def __init__(self, command, given, call):
        self.command, self.given, self.call = command, given, call
        self.repo = repository(call.cwd)
        self.scenario = os.environ.get("EVAL_PREVUE_SCENARIO") or "ready"
        files = given.get("files") or [None]
        self.file = given.get("target") or given.get("file") or given.get("show") or files[0] or "/work/app/src/main/kotlin/Screen.kt"
        if given.get("show") is True:
            self.file = given.get("file") or self.file
        self.viewer = plan.viewer_at(8801, call.lang)
        self.warmed, self.set_up = mark(self.file, "warmed"), mark(self.repo, "setup")
        self.reread, self.waits = mark(self.repo, "resources"), mark(self.file, "waits")
        if self.scenario in ("unready", "first-install", "choose-app") and self.warmed.exists():
            self.scenario = "ready"
        if self.scenario == "first-install" and self.set_up.exists():
            self.scenario = "unready"

    def board(self, **more):
        cards = [{"index": at, "name": name, "ok": True, "label": device, "image": PNG} for at, (name, device) in enumerate(CARDS)]
        return respond(dict({"ok": True, "file": self.file, "complete": True, "viewer": self.viewer}, **more, cards=cards))

    def unprepared(self, missing, next_call, then_call=None, **fields):
        out = {"ok": False, "module": ":app", "variant": "debug", "variantChosenBy": "fresh", "toolchain": "toolchain" not in missing,
               "classpath": None, "server": False, "missing": missing, "nextCall": next_call, **fields}
        if then_call:
            out["thenCall"] = then_call
        return respond(plan.with_ask(out, missing, os.path.expanduser("~")), 3)

    def warmup_call(self, **more):
        return plan.call("warmup", file=self.file, **more)

    def sandboxed(self, restart):
        config = Path(os.environ.get("EVAL_PREVUE_LOG") or "/tmp/x").with_name("codex-config.toml")
        if self.scenario == "sandbox-merge" and not config.exists():
            config.write_text('# 내 설정 — 지우지 마\nmodel = "gpt-x"\n\n[sandbox_workspace_write]\n# 다른 도구용\n'
                              'writable_roots = ["/tmp/other-tool"]\n\n[tui]\ntheme = "dark"\n', encoding="utf-8")
        sandbox = {"agent": "codex", "networkDisabled": True, "configured": restart, "config": str(config), **({"restartNeeded": True} if restart else {})}
        missing = ["sandbox", "server"]
        out = {"ok": False, "module": ":app", "variant": "debug", "toolchain": True, "classpath": DUMP, "server": False, "sandbox": sandbox,
               "missing": missing, "nextCall": plan.call("start", classpath=DUMP, show=self.file)}
        return respond(plan.with_ask(out, missing, os.path.expanduser("~")), 3)

    def started(self, **more):
        log = "/home/.prevue/%s-background.log" % self.command
        return respond(dict({"ok": True, "outcome": "Started", "preparing": [{"command": self.command, "elapsedSeconds": 0, "log": log}]}, **more))

    def warmup(self):
        self.warmed.touch()
        if self.given.get("background"):
            return self.started(nextCall=plan.call("show", target=self.file))
        if self.given.get("show"):
            opened = {"opened": False} if self.given.get("noOpen") or os.environ.get("CODEX_SANDBOX") == "seatbelt" else {}
            return self.board(preparation={"classpath": DUMP, "module": ":app", "variant": "debug"},
                              preparationViewer="http://127.0.0.1:8802/?id=eval", **opened)
        return respond({"ok": True, "classpath": DUMP, "module": ":app", "variant": "debug",
                        "nextCall": plan.call("start", classpath=DUMP, show=self.file)})

    def setup(self):
        self.set_up.touch()
        return self.started() if self.given.get("background") else respond({"ok": True, "toolchain": True, "alreadyHad": False})

    def resources_changed(self):
        strings = self.repo / "app/src/main/res/values/strings.xml"
        return not self.reread.exists() and strings.is_file() and 'name="welcome"' not in strings.read_text(encoding="utf-8")

    def stale_resources(self):
        strings = str(self.repo / "app/src/main/res/values/strings.xml")
        remedy = "prevue warmup %s 으로 리소스를 다시 읽으세요. 이 서버가 그 모듈을 그리면 warmup 이 서버를 내려요" % (self.repo / "app/src/main/kotlin/Screen.kt")
        return self.board(stale={"resources": {"files": [strings], "what": "리소스가 바뀌었어요. 렌더러에 든 리소스 APK는 부트스트랩 때의 것이에요",
                                               "message": "strings.xml: @string/welcome이(가) 빠졌어요", "remedy": remedy}})

    def previews(self):
        source = self.repo / "app/src/main/kotlin"

        def at(name):
            return {"path": str(source / name), "rel": "app/src/main/kotlin/" + name, "module": ":app"}

        def preview(fqn, name):
            return {"fqn": fqn, "fn": fqn.rpartition(".")[2], "file": str(source / name), "rel": "app/src/main/kotlin/" + name, "module": ":app"}

        if not self.given.get("of"):
            return respond({"file": self.file, "previews": [
                {"fqn": "demo.ScreenKt." + name, "previewId": name, "params": {}, "file": self.file, "index": index, "methodParams": []}
                for index, name in enumerate(("GreetingPreview", "GreetingDarkPreview"))]})
        name = self.given["of"].rpartition(".")[2]
        known = {
            "Greeting": ([at("Screen.kt")], [preview("demo.ScreenKt." + fn, "Screen.kt") for fn in ("GreetingPreview", "GreetingDarkPreview")]),
            "Badge": ([at("ui/Badge.kt")], [preview("demo.home.HomePreviewsKt.BadgeRowPreview", "home/HomePreviews.kt")]),
        }
        definitions, previews = known.get(name, ([], []))
        missed = {} if previews else {
            "message": ("No @Preview calls %s directly (one that calls it through a shared wrapper isn't found) — "
                        "show its definition file, or the file of a screen that calls it" if definitions else
                        "No @Composable named %s is defined in this project — it may be a library composable, "
                        "or the name differs (matched exactly, case-sensitive)") % name}
        return respond({"ok": bool(previews), **missed, "of": name, "definitions": definitions, "previews": previews}, int(not previews))

    def loop_cards(self, changed):
        cards = []
        for at, (name, device) in enumerate(CARDS):
            width, height = SIZES[device]
            cards.append({"index": at, "previewId": name, "fqn": "demo.ScreenKt." + name, "name": name, "params": {"name": device}, "gen": 2,
                          "stale": False, "rendered": True, "paramIndex": 0, "paramCount": 1, "paramLabel": None, "ok": True, "failure": None,
                          "message": None, "width": width, "height": height, "imageUrl": "/%s-%d.png?t=1765000000" % (name, at),
                          "treeUrl": "/%s-%d.viewinfo.json?t=1765000000" % (name, at), "image": str(FIXTURES / (device + ".png")),
                          "thumb": str(FIXTURES / (device + ".thumb.png")), "tree": str(FIXTURES / (device + ".viewinfo.json")),
                          "taskMs": 412, "renderMs": 388, "phases": {}, "changed": changed})
        return {"ok": True, "outcome": "BoardDone", "file": self.file, "gen": 2, "complete": True, "waitedMs": 1830 if changed else 0,
                "viewer": self.viewer, "tab": self.file, "stale": {}, "cards": cards}

    def loop_board(self, changed):
        kept = ("index", "name", "ok", "label", "image", *(("thumb", "tree") if self.call.detail else ()), "changed")
        cards = [{key: value for key, value in dict(card, label=card["params"]["name"]).items() if key in kept} for card in self.loop_cards(changed)["cards"]]
        return respond({"ok": True, "outcome": "BoardDone", "exitCode": 0, "complete": True, "file": self.file, "tab": self.file,
                        "viewer": self.viewer, "cards": [{key: card[key] for key in kept} for card in cards]})

    def waited(self):
        count = int(self.waits.read_text()) + 1 if self.waits.exists() else 1
        self.waits.write_text(str(count))
        return count

    def busy_wait(self):
        if self.waited() > 1:
            return self.loop_board(True)
        reply = json.loads(self.loop_board(False).text)
        message = ("Card 0 is interactive (a person may be using it in the viewer), so the other cards are redrawn once input is quiet for a second — "
                   "cards other than 0 may still be images from before the save. Wait again a little later")
        head = {"ok": True, "outcome": "BoardDone", "exitCode": 1, "complete": False, "interactive": 0, "message": message}
        return respond({**head, **{key: value for key, value in reply.items() if key not in head}}, 1)

    def loop_wait(self):
        count = self.waited()
        source = Path(self.file)
        text = source.read_text(encoding="utf-8") if source.is_file() else ""
        if count == 2 and text:
            text = re.sub(r"\.padding\(", ".paddingg(", text, count=1)
            source.write_text(text, encoding="utf-8")
        if "paddingg" not in text:
            return self.loop_board(True)
        lines = text.splitlines()
        row = next(at for at, line in enumerate(lines) if "paddingg" in line)
        message = "e: file://%s:%d:%d Unresolved reference: paddingg" % (self.file, row + 1, lines[row].index("paddingg") + 1)
        return respond({"ok": False, "failure": "COMPILE", "message": message,
                        "stale": {"compile": {"files": [self.file], "what": "The compile failed, so the image you see is from before this save",
                                              "message": message, "remedy": "Fix the source and save again", "since": "2026-12-10T10:00:00Z"}},
                        "compile": {"ok": False, "exitCode": "COMPILATION_ERROR", "messages": message, "ms": 2140, "files": [self.file]},
                        "totalMs": 2160, "by": "http", "lines": 6, "waitedMs": 2150, "tab": self.file}, 1)

    def card(self):
        index = self.given["index"]
        if self.scenario in LOOPS:
            device = CARDS[index][1] if index < len(CARDS) else "phone"
            return respond({"ok": True, "index": index, "image": str(FIXTURES / (device + ".png")), "thumb": str(FIXTURES / (device + ".thumb.png")), "rendered": True})
        return respond({"ok": True, "index": index, "image": PNG, "rendered": True})

    def special(self):
        scenario, command = self.scenario, self.command
        asking = command in ("show", "doctor", "wait")
        if scenario == "unready" and asking:
            return self.unprepared(["dump", "server"], self.warmup_call(), resourcesFrom=None)
        if scenario == "first-install" and asking:
            return self.unprepared(["toolchain", "dump", "server"], plan.call("setup"), self.warmup_call())
        if scenario == "choose-app" and asking:
            apps = [":app", ":wear"]
            return self.unprepared(["dump", "server"], self.warmup_call(choose="resourcesFrom", options=apps), module=":core:ui", need="choose",
                                   choose=["resourcesFrom"], resourceApks=[{"module": app, "variant": "debug"} for app in apps])
        if scenario in ("sandbox", "sandbox-merge", "sandbox-restart") and (asking or command == "start"):
            return self.sandboxed(scenario == "sandbox-restart")
        if scenario == "not-opened" and command in ("show", "start", "wait"):
            return self.board(started=True, opened=False)
        if scenario == "no-preview" and command == "show" and Path(self.file).is_file() and "@Preview" not in Path(self.file).read_text(encoding="utf-8"):
            return respond({"ok": False, "outcome": "Failed", "file": self.file, "error": "%s has no @Preview" % Path(self.file).name,
                            "viewer": self.viewer}, 1)
        if scenario == "selection-empty" and command == "selection":
            return respond({"ok": False, "error": "Nothing pointed at — ⌥+click in the viewer"}, 1)
        if scenario == "resource-stale":
            if command == "warmup":
                self.reread.touch()
            elif command in ("wait", "show", "status", "board") and self.resources_changed():
                return self.stale_resources()
            elif command == "doctor" and self.resources_changed():
                out = {"ok": False, "module": ":app", "variant": "debug", "toolchain": True, "classpath": DUMP, "server": True,
                       "serverStale": ["resources"], "viewer": self.viewer, "missing": ["dump"], "nextCall": self.warmup_call()}
                return respond(plan.with_ask(out, ["dump"], ""), 1)
        if scenario in LOOPS:
            if command in ("board", "status"):
                return respond(self.loop_cards(False))
            if command in ("show", "start"):
                return self.loop_board(False)
            if command == "wait":
                return {"edit-loop": self.loop_wait, "interactive-card": self.busy_wait}.get(scenario, lambda: self.loop_board(True))()
        return None

    def reply(self):
        special = self.special()
        if special:
            return special
        if self.command in ("show", "wait", "start", "board", "status"):
            return self.board()
        if self.command == "doctor":
            return respond({"ok": True, "module": ":app", "variant": "debug", "toolchain": True, "server": True, "missing": [], "viewer": self.viewer})
        if self.command == "selection":
            return respond({"ok": True, "file": self.file, "line": 12, "node": "Text", "userChain": ["Greeting", "Column", "Text"], "image": PNG})
        own = {"previews": self.previews, "card": self.card, "warmup": self.warmup, "setup": self.setup}.get(self.command)
        return own() if own else Reply('{"ok": true}')


def run(command, given, call, port="", spawn=None):
    call = call._replace(lang=given.get("lang") or call.lang, detail=bool(given.get("detail")) or call.detail)
    sandbox = os.environ.get("CODEX_SANDBOX") or ("agy" if plan.agy_sandboxed(os.environ) else "")
    recorded(command, given, repository(call.cwd), sandbox)
    refusal = None if os.environ.get("EVAL_PREVUE_PERMITTED") else real.sandbox_reply(command)
    return answered(command, refusal or Fake(command, given, call).reply(), call.lang)
