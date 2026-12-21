#!/usr/bin/env python3
"""프리뷰를 만들고 이어서 고칠 때 요청 · 저장에서 화면 표시까지의 시간을 잰다(수동 계측).

  python3 tools/edit_latency.py prepare              # Pearl 복사본 · 이 체크아웃으로 구운 플러그인 · 빌드 설정(3회 재기)
  python3 tools/edit_latency.py script [--runs 30]   # 저장 → 표시. 모델을 부르지 않는다
  python3 tools/edit_latency.py script --only body  # 본문을 바꿔 재컴파일
  python3 tools/edit_latency.py agent [--rounds 10]  # 실제 Claude 에이전트. 모델 비용이 든다
  python3 tools/edit_latency.py build [--rounds 3] [--progressive | --observer]   # Pearl 에 새 화면 · 개선 · 한 줄 수정을 한 번씩 맡겨 중간 화면까지 잰다. 모델 비용이 든다
  python3 tools/edit_latency.py report <기록.jsonl>…
  python3 tools/edit_latency.py build-report <기록.jsonl>… [--labels 라벨.json]

먼저 src/clients/cli/bin/prevue setup --offline 으로 build/plugin 을 굽는다. 측정 자리는 ~/.cache/prevue-edit-latency 다 —
저장소 밖이라 에이전트가 이 저장소의 지침을 읽지 않는다. 서버는 그 자리의 홈과 따로 둔 포트에서 돌아 다른 작업의 서버와
섞이지 않는다. 시각은 모두 epoch ms 다.
표시는 headless Chrome 이 새 그림을 처음 그린 프레임이고, 그 그림의 바이트가 정착한 보드의 그림과 같을 때만 센다.
"""

import argparse
import base64
import hashlib
import json
import os
import re
import shutil
import signal
import statistics
import subprocess
import sys
import threading
import time
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
WORK = Path(os.environ.get("EDIT_LATENCY_HOME") or Path.home() / ".cache/prevue-edit-latency")
REPO = WORK / "pearl"
PLUGIN = WORK / "plugin"
RUNS = WORK / "runs"
PREPARED = WORK / "prepared.json"
PREVUE_HOME = WORK / "home"
PORT_BASE = 18791
PROJECTS = Path.home() / ".prevue/projects"
MODULE = REPO / "feature/pearl/src/main"
KOTLIN = MODULE / "kotlin/com/example/pearl/feature/pearl"
SCREEN = KOTLIN / "DrinkDetailScreen.kt"
TABS = KOTLIN / "TabScreens.kt"
STRINGS = MODULE / "res/values/strings.xml"
REMOVED = {
    "PearlPreviews.kt": ["DrinkDetailPreview", "DrinkDetailThemesPreview"],
    "showcase/ComponentPreviews.kt": ["DetailScreenPreview"],
    "showcase/ShowcasePreviews.kt": ["SipPreview", "DevicesPreview"],
}
OPENED_FQN = "com.example.pearl.feature.pearl.TabScreensKt.OrdersScreenPreview"
IMPORTS = ("import androidx.compose.ui.tooling.preview.Preview", "import com.example.pearl.core.designsystem.PearlTheme",
           "import com.example.pearl.core.model.menu")
PREVIEW = """
@Preview(showBackground = true, widthDp = 360, heightDp = 780)
@Composable
fun DrinkDetailScreenPreview() = PearlTheme { DrinkDetailScreen(menu.first { it.id == 1 }) }
"""
PADDING = "padding(start = 24.dp, end = 24.dp, top = %d.dp, bottom = 96.dp)"
SURFACE = ".clip(RoundedCornerShape(topStart = 32.dp, topEnd = 32.dp))\n                        .background(PearlColors.sheet)"
BROKEN = SURFACE.replace("PearlColors.sheet", "PearlColors.sheett")
SIZE = '<string name="pearl_size">%s</string>'
PROMPTS = {
    "create": f"{SCREEN} 에 음료 상세 화면의 프리뷰를 만들어 보여 줘.",
    "text": "이 화면의 'Size' 제목을 'Cup size' 로 바꾸고 확인해 줘.",
    "padding": "컵 아래 흰 패널 안쪽의 위 여백을 24dp 에서 40dp 로 늘리고 확인해 줘.",
    "open": f"{REPO} 의 OrdersScreenPreview 프리뷰를 열어 보여 줘.",
    "recover": f"{SCREEN} 를 저장했는데 프리뷰가 안 바뀌어. 컴파일 오류를 고치고 다시 확인해 줘.",
}
EDITS = ("text", "padding", "recover", "body")
OPENERS = ("create", "open", "recover")
MCP = "mcp__plugin_prevue_prevue__"
STAGES = ("request", "firstTool", "save", "built", "rendered", "shown", "agentImage")
QUESTION = re.compile(r"[?？]\s*$", re.M)
RELOAD = re.compile(r"reload \[.*?\]: ok=true detect=(\d+)ms wait=(\d+)ms compile=(\d+|null)ms .*saveToScreen=(\d+)ms")

_http = urllib.request.build_opener(urllib.request.ProxyHandler({}))


def now_ms():
    return time.time() * 1000


def digest(path):
    try:
        return hashlib.sha256(Path(path).read_bytes()).hexdigest()
    except (OSError, TypeError):
        return None


def p90(values):
    ordered = sorted(values)
    return ordered[max(0, -(-len(ordered) * 9 // 10) - 1)]


def without_previews(text, names):
    for name in names:
        text, count = re.subn(r"(?:^@.*\n)+fun %s\(\) = .*\n" % name, "", text, flags=re.M)
        if count != 1:
            raise ValueError(f"{name} 을 하나만 찾아야 한다: {count}")
    return text


def replaced(text, old, new):
    if text.count(old) != 1:
        raise ValueError(f"한 번만 있어야 한다: {old!r} ({text.count(old)})")
    return text.replace(old, new)


def with_preview(text, top=24, broken=False):
    anchor = "import androidx.compose.ui.unit.dp\n"
    text = replaced(text, anchor, anchor + "\n".join(IMPORTS) + "\n")
    text = replaced(text, PADDING % 24, PADDING % top)
    if broken:
        text = replaced(text, SURFACE, BROKEN)
    return text + PREVIEW


def body_edit(screen, top):
    source = with_preview(screen, top)
    return replaced(source, PADDING % top, (PADDING % top).replace("40.dp", "(24 + 16).dp"))


def shown_at(shown, shas, card, since):
    return next((event["at"] for event in sorted(shown, key=lambda e: e["at"])
                 if event["at"] >= since and (event["url"] == card["url"] or shas.get(event["url"]) == card["sha"])), None)


def measured(turn):
    """한 요청의 원기록을 일곱 시각과 판정으로 줄인다."""
    start, saves = turn["request"], turn["saves"]
    save = max((s["at"] for s in saves), default=None)
    since = save or start
    cards = [c for c in turn["cards"] if c.get("ok") and c.get("sha")]
    shown = [shown_at(turn["shown"], turn["shas"], c, since) for c in cards]
    displayed = max(shown) if shown and all(shown) else None
    built = rendered = None
    path = None
    for line in turn["log"]:
        hit = RELOAD.search(line["text"])
        if hit and save and line["at"] >= save:
            detect, wait, compiled, total = (0 if v == "null" else int(v) for v in hit.groups())
            built, rendered = save + detect + wait + compiled, save + total
            path = line["text"].rsplit(" ", 1)[-1] if line["text"].endswith((" literals", " resources")) else "compile"
        elif line["text"].startswith("show ") and ": ok=true" in line["text"]:
            rendered, path = line["at"], "start"
            took = re.search(r"render=(\d+)ms", line["text"])
            built = line["at"] - int(took.group(1)) if took else None
    calls = turn.get("calls", [])
    prevue = [c for c in calls if c["name"].startswith(MCP)]
    images = [c for c in calls if c.get("imageShas") and c["done"] >= since]
    failed = [c for c in calls if c.get("failed")]
    retries = sum(1 for a, b in zip(calls, calls[1:]) if a.get("failed") and a["name"] == b["name"])
    fresh = {value for c in cards for value in (c["sha"], c.get("thumbSha")) if value}
    seen = next((c["done"] for c in images if fresh & set(c["imageShas"])), None)
    kind = turn.get("kind", "").replace("-first", "")
    loaded = next((i for i, c in enumerate(calls) if c["name"] == "Skill" or c["name"].startswith(MCP)), len(calls))
    asked = any(c["name"] == "AskUserQuestion" for c in calls) or bool(QUESTION.search(turn.get("answer") or ""))
    early = [c for c in prevue if c["name"] == MCP + "show" and c.get("failed") and (save is None or c["at"] < min(s["at"] for s in saves))]
    problems = []
    if not cards or len(cards) != len(turn["cards"]):
        problems.append("렌더 실패")
    if displayed is None:
        problems.append("표시 안 됨")
    if kind in EDITS and save is None:
        problems.append("저장 없음")
    if kind in EDITS and turn.get("before") and turn["before"] == [c["sha"] for c in turn["cards"]]:
        problems.append("그림이 안 바뀜")
    if turn.get("error"):
        problems.append(turn["error"])
    at = dict(request=start, firstTool=calls[0]["at"] if calls else None, save=save, built=built, rendered=rendered,
              shown=displayed, agentImage=seen)
    memory = turn.get("memory") or {}
    return {"at": at, "path": path, "problems": problems, "rssMb": memory.get("rssMb"), "heapMb": memory.get("heapUsedMb"), "agentStale": bool(images) and seen is None, "calls": len(calls), "prevueCalls": len(prevue),
            "failedCalls": len(failed), "retries": retries, "saves": len(saves),
            "asked": asked, "preSkill": loaded if kind in OPENERS else 0, "showBeforePreview": len(early) if kind == "create" else 0,
            "missedImage": kind in EDITS and save is not None and seen is None,
            "requestToShown": displayed and displayed - start, "saveToShown": displayed and save and displayed - save,
            "requestToImage": seen and seen - start,
            "requestToDone": turn["finished"] - start if turn.get("finished") else None}


def sources():
    found = []
    for top, folders, files in os.walk(REPO):
        folders[:] = [f for f in folders if f != "build" and not f.startswith(".")]
        found += [Path(top, f) for f in files if not f.startswith(".")]
    return found


class Watch:
    """브라우저 표시, 파일 저장, 서버 로그를 한 시계로 모은다."""

    def __init__(self, keep=None, record=None):
        self.shown, self.shas, self.saves, self.log, self.pixels = [], {}, [], [], {}
        self.keep = keep
        self.opened = WORK / "opened.txt"
        self.opened.write_text("")
        self.shim = WORK / "bin"
        self.shim.mkdir(exist_ok=True)
        (self.shim / "open").write_text(f'#!/bin/sh\nprintf "%s\\n" "$1" >> "{self.opened}"\n')
        (self.shim / "open").chmod(0o755)
        self.port = expected_port()
        self.logfile, self.offset, self.read_opened = None, 0, 0
        self.tail()
        self.log.clear()
        extra = [*(["--keep", str(keep / "images")] if keep else []), *(["--record", str(record)] if record else [])]
        self.chrome = subprocess.Popen(["node", str(ROOT / "tools/edit-latency-watch.mjs"), *extra], stdin=subprocess.PIPE,
                                       stdout=subprocess.PIPE, text=True)
        if json.loads(self.chrome.stdout.readline() or "{}").get("type") != "ready":
            raise SystemExit("Chrome 을 띄우지 못했다")
        self.alive = True
        self.mtimes = {p: p.stat().st_mtime_ns for p in sources()}
        self.scanned = time.time()
        for loop in (self.read_chrome, self.poll):
            threading.Thread(target=loop, daemon=True).start()

    def read_chrome(self):
        for line in self.chrome.stdout:
            event = json.loads(line)
            if event["type"] == "shown":
                self.shown.append(event)
            elif event["type"] == "loaded":
                self.shas[event["url"]] = event["sha"]
            elif event["type"] == "pixels":
                self.pixels[event["url"]] = event["hash"]
            elif event["type"] == "unread":
                print("  그림 바이트를 못 읽었다:", event, file=sys.stderr)

    def go(self, url):
        self.chrome.stdin.write(json.dumps({"open": url}) + "\n")
        self.chrome.stdin.flush()

    def poll(self):
        while self.alive:
            if time.time() - self.scanned > 0.2:
                for path in sources():
                    self.mtimes.setdefault(path, 0)
                self.scanned = time.time()
            for path in list(self.mtimes):
                try:
                    stamp = path.stat().st_mtime_ns
                except OSError:
                    continue
                if stamp != self.mtimes[path]:
                    self.mtimes[path] = stamp
                    self.saves.append({"file": path.name, "path": str(path), "at": stamp / 1e6, **self.kept(path)})
            text = self.opened.read_text()
            if len(text) > self.read_opened and text.endswith("\n"):
                url = text[self.read_opened:].split()[-1]
                self.read_opened = len(text)
                self.go(url)
            self.tail()
            time.sleep(0.005)

    def kept(self, path):
        if not self.keep:
            return {}
        try:
            data = path.read_bytes()
        except OSError:
            return {}
        sha = hashlib.sha256(data).hexdigest()
        folder = self.keep / "sources"
        folder.mkdir(parents=True, exist_ok=True)
        (folder / sha).write_bytes(data)
        return {"sha": sha}

    def tail(self):
        path = PREVUE_HOME / f"servers/server-{self.port}.log"
        try:
            found = path.stat()
            if found.st_ino != self.logfile:
                self.logfile, self.offset = found.st_ino, 0
            if found.st_size == self.offset:
                return
            with open(path, "rb") as stream:
                stream.seek(self.offset)
                data = stream.read()
        except OSError:
            return
        whole = data.rfind(b"\n") + 1
        self.offset += whole
        at = now_ms()
        for line in data[:whole].decode("utf-8", "replace").splitlines():
            text = re.sub(r"^\[prevue[^\]]*\] ", "", line)
            if text.startswith(("reload ", "show ", "밖의 변화")):
                self.log.append({"at": at, "text": text})

    def since(self, start):
        shown = [e for e in self.shown if e["at"] >= start]
        found = {"shown": shown, "saves": [s for s in self.saves if s["at"] >= start],
                 "log": [e for e in self.log if e["at"] >= start], "shas": {e["url"]: self.shas.get(e["url"]) for e in shown}}
        if self.keep:
            found["pixels"] = {e["url"]: self.pixels.get(e["url"]) for e in shown}
        return found

    def close(self):
        self.alive = False
        self.chrome.stdin.close()
        self.chrome.wait(10)


def child_env(watch=None):
    env = {k: v for k, v in os.environ.items() if not k.startswith("CLAUDE") and not k.startswith("PREVUE_")}
    env.update(ENABLE_CLAUDEAI_MCP_SERVERS="false", CLAUDE_CODE_DISABLE_AUTO_MEMORY="1", PREVUE_HOME=str(PREVUE_HOME), PREVUE_PORT_BASE=str(PORT_BASE))
    if watch:
        env["PATH"] = f"{watch.shim}:{env['PATH']}"
    return env


def prevue(*args, watch=None, check=True):
    done = subprocess.run([str(PLUGIN / "bin/prevue"), *map(str, args)], cwd=REPO, env=child_env(watch), capture_output=True, text=True)
    try:
        answer = json.loads(done.stdout.strip().rpartition("\n")[2])
    except ValueError:
        answer = {}
    if check and done.returncode:
        raise SystemExit(f"prevue {' '.join(map(str, args))} ({done.returncode}): {done.stdout[-800:]} {done.stderr[-400:]}")
    return answer


def get(port, path):
    with _http.open(f"http://127.0.0.1:{port}{path}", timeout=5) as response:
        return json.loads(response.read())


def settled(watch, want=None, timeout=30):
    """보드가 지금 저장까지 다 그려질 때까지 기다려 카드의 그림 해시를 돌려준다."""
    end = time.time() + timeout
    quiet, last, cards = 0, None, []
    board = {}
    while time.time() < end:
        try:
            board = get(watch.port, "/board")
        except (OSError, ValueError, TypeError):
            board = {}
        cards = board.get("cards") or []
        state = [(c.get("imageUrl"), c.get("ok"), c.get("stale"), c.get("rendered")) for c in cards]
        done = cards and all(c.get("rendered") and not c.get("stale") for c in cards)
        if done and (want is None or os.path.realpath(board["file"]) == os.path.realpath(want)):
            quiet = quiet + 1 if state == last else 0
            if quiet >= 5:
                break
        else:
            quiet = 0
        last = state
        time.sleep(0.05)
    cards = [c for c in cards if board.get("focus") in (None, c.get("index"))]
    return [{"index": c.get("index"), "url": c.get("imageUrl"), "previewId": c.get("previewId"), "ok": c.get("ok"), "failure": c.get("failure"),
             "width": c.get("width"), "height": c.get("height"), "sha": digest(c.get("image")), "thumbSha": digest(c.get("thumb")),
             "image": c.get("image")}
            for c in (cards if quiet >= 5 else [])]


def memory(watch):
    try:
        return get(watch.port, "/status").get("memory")
    except (OSError, ValueError, AttributeError):
        return None


def until_shown(watch, cards, since, timeout=10):
    end = time.time() + timeout
    while time.time() < end:
        if cards and all(shown_at(watch.shown, watch.shas, c, since) for c in cards if c["sha"]):
            return
        time.sleep(0.02)


def key():
    return str(REPO).replace("/", "_").lstrip("_")


def expected_port():
    return PORT_BASE + int(hashlib.sha256(os.fsencode(key())).hexdigest()[:8], 16) % 100


def stop(watch):
    prevue("stop", "--project", REPO, check=False)
    shutil.rmtree(PROJECTS / key() / "server", ignore_errors=True)
    watch.go("about:blank")
    time.sleep(0.5)


def in_copy(*args):
    return subprocess.run(["git", *args], cwd=REPO, capture_output=True, text=True, check=True).stdout


def prepared():
    if not PREPARED.is_file():
        raise SystemExit("측정 자리가 없다 — prepare 를 먼저 돌린다")
    return json.loads(PREPARED.read_text())


def pristine():
    origin = prepared()["copy"]
    in_copy("update-ref", "HEAD", origin)
    in_copy("restore", "--source", origin, "--staged", "--worktree", ".")
    for name in in_copy("ls-files", "--others", "--exclude-standard", "-z").split("\0"):
        if name:
            (REPO / name).unlink()


def base(path):
    return in_copy("show", f"{prepared()['copy']}:{path.relative_to(REPO)}")


def shas(cards):
    return [c["sha"] for c in cards]


def broken_save(watch, text):
    save(SCREEN, text)
    failed = prevue("wait", SCREEN, watch=watch, check=False)
    if failed.get("outcome") != "CompileFailed":
        raise SystemExit(f"오류 저장이 실패로 끝나지 않았다: {failed}")


def product():
    git = lambda *a: subprocess.run(["git", *a], cwd=ROOT, capture_output=True, text=True).stdout.strip()
    develop = git("merge-base", "origin/develop", "HEAD")
    versions = dict(re.findall(r'^([\w-]+) = "([^"]+)"', (ROOT / "src/server/gradle/libs.versions.toml").read_text(), re.M))
    same = subprocess.run(["git", "diff", "--quiet", develop, "--", "src", "plugin", "skills-src", "fixtures"], cwd=ROOT).returncode == 0
    return {"commit": git("rev-parse", "HEAD"), "product": develop, "productSame": same, "renderer": versions.get("renderer"),
            "layoutlib": versions.get("layoutlib"), "serverJar": digest(PLUGIN / "server/prevue.jar")}


def meta(args):
    return {"type": "meta", **prepared(), "args": vars(args), "at": now_ms(), "load": os.getloadavg(),
            "machine": subprocess.run(["sysctl", "-n", "machdep.cpu.brand_string"], capture_output=True, text=True).stdout.strip(),
            "aot": sorted(p.name for p in (PREVUE_HOME / "aot").glob("*.aot"))}


def asleep(wall, awake):
    """벽시계와, 잠든 동안 멈추는 시계의 차이(ms)."""
    return max(0, (time.time() - wall) - (time.monotonic() - awake)) * 1000


class Record:
    def __init__(self, args):
        self.clock = time.time(), time.monotonic()
        name = args.command
        RUNS.mkdir(parents=True, exist_ok=True)
        self.path = RUNS / f"{time.strftime('%Y%m%d-%H%M%S')}-{name}.jsonl"
        if shutil.which("caffeinate"):
            subprocess.Popen(["caffeinate", "-dimsu", "-w", str(os.getpid())])
        self.write(meta(args))
        print("기록", self.path, file=sys.stderr)

    def write(self, row):
        with open(self.path, "a", encoding="utf-8") as stream:
            stream.write(json.dumps(row, ensure_ascii=False) + "\n")

    def slept(self):
        began, self.clock = self.clock, (time.time(), time.monotonic())
        return asleep(*began)

    def turn(self, layer, kind, number, turn):
        turn["kind"] = kind
        row = dict(type="turn", layer=layer, kind=kind, n=number, load=os.getloadavg()[0], sleptMs=self.slept(), raw=turn, **measured(turn))
        self.write(row)
        fmt = lambda v: "-" if v is None else f"{v / 1000:.2f}s"
        print(f"  {layer} {kind} {number}: 요청→표시 {fmt(row['requestToShown'])} · 저장→표시 {fmt(row['saveToShown'])} · "
              f"{row['path']} · 호출 {row['calls']} {' / '.join(row['problems'])}{' 에이전트가 새 그림을 못 봄' if row['agentStale'] else ''}", file=sys.stderr)
        return row


def prepare(args):
    if not (ROOT / "build/plugin/server/prevue-env").is_file():
        raise SystemExit("build/plugin 이 없다 — src/clients/cli/bin/prevue setup --offline 을 먼저 돌린다")
    WORK.mkdir(parents=True, exist_ok=True)
    for old in (REPO, PLUGIN):
        if old.exists():
            if old == REPO and PLUGIN.exists():
                prevue("stop", "--project", REPO, check=False)
            shutil.rmtree(old)
    shutil.copytree(ROOT / "build/plugin", PLUGIN, symlinks=True)
    shutil.copytree(ROOT / "plugin/.claude-plugin", PLUGIN / ".claude-plugin")
    shutil.copytree(ROOT / "plugin/devices", PLUGIN / "devices", dirs_exist_ok=True)
    shutil.copy2(ROOT / "plugin/VERSION", PLUGIN / "VERSION")
    REPO.mkdir()
    archive = subprocess.Popen(["git", "archive", "HEAD:fixtures/pearl"], cwd=ROOT, stdout=subprocess.PIPE)
    subprocess.run(["tar", "-x", "-C", str(REPO)], stdin=archive.stdout, check=True)
    for name, previews in REMOVED.items():
        path = KOTLIN / name
        path.write_text(without_previews(path.read_text(), previews))
    (REPO / ".gitignore").write_text(".gradle/\nbuild/\n.kotlin/\n")
    git = ["git", "-c", "user.name=prevue", "-c", "user.email=prevue@localhost", "-c", "core.hooksPath=/dev/null"]
    for command in (["init", "-q"], ["add", "-A"], ["commit", "-qm", "Pearl"]):
        subprocess.run(git + command, cwd=REPO, check=True)
    PREPARED.write_text(json.dumps(dict(product(), copy=in_copy("rev-parse", "HEAD").strip())))
    record = Record(args)
    for number in range(1, args.runs + 1):
        shutil.rmtree(PROJECTS / key(), ignore_errors=True)
        started = now_ms()
        prevue("warmup", SCREEN, "--resources-from", ":app")
        record.write({"type": "warmup", "n": number, "ms": now_ms() - started, "load": os.getloadavg()[0]})
        print(f"  빌드 설정 읽기 {number}: {(now_ms() - started) / 1000:.1f}s", file=sys.stderr)


def script_turn(watch, start, want, answer, before=None):
    if answer.get("exitCode", 1):
        saved = sorted({s["path"] for s in watch.since(start)["saves"]})
        time.sleep(1)
        prevue("wait", *(saved or [want]), watch=watch, check=False)
    cards = settled(watch, want)
    until_shown(watch, cards, start)
    turn = dict(request=start, finished=now_ms(), cards=cards, before=before, memory=memory(watch), **watch.since(start))
    if answer.get("exitCode", 1):
        turn["error"] = f"응답 {answer.get('outcome') or answer.get('failure') or answer.get('error') or '없음'}"
    return turn


def save(path, text):
    path.write_text(text)
    return now_ms()


def script(args):
    watch, record = Watch(), Record(args)
    screen, strings = base(SCREEN), base(STRINGS)
    text = lambda i: replaced(strings, SIZE % "Size", SIZE % ("Cup size" if i % 2 else "Size"))
    kinds = args.only.split(",") if args.only else ["cold", "text", "padding", "recover", "open"]
    try:
        for i in range(args.runs if "cold" in kinds else 0):
            stop(watch)
            pristine()
            time.sleep(args.gap)
            start = now_ms()
            save(SCREEN, with_preview(screen, 40 if i % 2 else 24))
            answer = prevue("show", SCREEN, watch=watch, check=False)
            record.turn("script", "cold", i + 1, script_turn(watch, start, SCREEN, answer))
        pristine()
        top = 24
        save(SCREEN, with_preview(screen, top))
        prevue("show", SCREEN, watch=watch)
        settled(watch, SCREEN)
        if not watch.shown:
            watch.go(f"http://127.0.0.1:{watch.port}/")
            time.sleep(2)
        for kind in [k for k in kinds if k != "cold"]:
            for i in range(args.runs + 1):
                time.sleep(args.gap)
                if kind == "open":
                    prevue("show", SCREEN, watch=watch)
                    settled(watch, SCREEN)
                    time.sleep(args.gap)
                before = shas(settled(watch))
                if kind in ("padding", "recover", "body"):
                    top = 64 - top
                if kind == "recover":
                    broken_save(watch, with_preview(screen, top, broken=True))
                    time.sleep(args.gap)
                start = now_ms()
                if kind == "text":
                    save(STRINGS, text(i + 1))
                elif kind == "body":
                    save(SCREEN, body_edit(screen, top))
                elif kind in ("padding", "recover"):
                    save(SCREEN, with_preview(screen, top))
                else:
                    answer = prevue("show", OPENED_FQN, "--project", REPO, watch=watch, check=False)
                if kind != "open":
                    answer = prevue("wait", STRINGS if kind == "text" else SCREEN, watch=watch, check=False)
                turn = script_turn(watch, start, TABS if kind == "open" else SCREEN, answer, before)
                record.turn("script", kind if i else kind + "-first", i, turn)
    finally:
        stop(watch)
        pristine()
        watch.close()
    report([record.path])


def image_shas(content):
    found = []
    for block in content if isinstance(content, list) else []:
        if block.get("type") == "image" and block.get("source", {}).get("data"):
            found.append(hashlib.sha256(base64.b64decode(block["source"]["data"])).hexdigest())
    return found


def result_objects(block):
    content = block.get("content")
    for text in [content] if isinstance(content, str) else [b.get("text", "") for b in content or [] if b.get("type") == "text"]:
        try:
            answer = json.loads(text.strip().rpartition("\n")[2])
        except ValueError:
            continue
        if isinstance(answer, dict):
            yield answer


def failed_result(block):
    return bool(block.get("is_error") or any(answer.get("exitCode") for answer in result_objects(block)))


def board_completions(events, board):
    if not board:
        return set()
    return {at for at, event in events for block in blocks_of(event)
            if block.get("type") == "tool_result" and not block.get("is_error")
            for answer in result_objects(block)
            if answer.get("exitCode") == 0 and answer.get("complete") is True
            and isinstance(answer.get("file"), str) and os.path.realpath(answer["file"]) == os.path.realpath(board)}


READ_TOOLS = ["Read", "Glob", "Grep", "Edit", "Write", "Skill", "ToolSearch",
              "Bash(ls:*)", "Bash(grep:*)", "Bash(rg:*)", "Bash(cat:*)", "Bash(find:*)", "Bash(git diff:*)", "Bash(git status:*)",
              "Bash(git log:*)", "Bash(git show:*)", "Bash(git ls-files:*)", "Bash(git grep:*)"]


class Agent:
    def __init__(self, model, trace, env, cwd=None, tools=(MCP + "*",), options=None, extra=(), allowed=None, mode="acceptEdits"):
        self.trace = open(trace, "w", encoding="utf-8")
        self.events, self.ready = [], threading.Condition()
        self.reading, self.pictures = {}, {}
        self.child = subprocess.Popen(
            ["claude", "-p", "--input-format", "stream-json", "--output-format", "stream-json", "--verbose", "--model", model,
             "--setting-sources", "project", *(["--plugin-dir", str(PLUGIN)] if options is None else options), "--no-session-persistence",
             "--permission-mode", mode, "--allowedTools", ",".join([*READ_TOOLS, *tools] if allowed is None else allowed), *extra],
            cwd=cwd or REPO, env=env, stdin=subprocess.PIPE, stdout=subprocess.PIPE, text=True, start_new_session=True)
        threading.Thread(target=self.read, daemon=True).start()

    def read(self):
        for line in self.child.stdout:
            at = now_ms()
            self.trace.write(json.dumps({"at": at, "line": line.rstrip("\n")}) + "\n")
            self.trace.flush()
            with self.ready:
                event = json.loads(line)
                self.note_pictures(event)
                self.events.append((at, event))
                self.ready.notify_all()
        with self.ready:
            self.events.append((now_ms(), {"type": "closed"}))
            self.ready.notify_all()

    def note_pictures(self, event):
        for block in blocks_of(event):
            if block.get("type") == "tool_use" and block["name"] == "Read" and str(block["input"].get("file_path", "")).endswith(".png"):
                self.reading[block["id"]] = block["input"]["file_path"]
            elif block.get("type") == "tool_result" and block.get("tool_use_id") in self.reading:
                self.pictures[block["tool_use_id"]] = digest(self.reading[block["tool_use_id"]])

    def calls(self, events):
        return calls_of(events, self.pictures)

    def send(self, prompt):
        with self.ready:
            first, start = len(self.events), now_ms()
            try:
                self.child.stdin.write(json.dumps({"type": "user", "message": {"role": "user", "content": prompt}}) + "\n")
                self.child.stdin.flush()
            except (BrokenPipeError, ValueError):
                pass
            return first, start

    def until_result(self, first, timeout):
        with self.ready:
            self.ready.wait_for(lambda: any(e.get("type") in ("result", "closed") for _, e in self.events[first:]), timeout)
            return self.events[first:]

    def ask(self, prompt, timeout=300):
        first, start = self.send(prompt)
        return start, self.until_result(first, timeout)

    def kill(self):
        try:
            os.killpg(self.child.pid, signal.SIGKILL)
        except ProcessLookupError:
            pass

    def close(self):
        try:
            self.child.stdin.close()
        except (BrokenPipeError, ValueError):
            pass
        try:
            self.child.wait(10)
        except subprocess.TimeoutExpired:
            os.killpg(self.child.pid, signal.SIGTERM)
        self.trace.close()


def blocks_of(event):
    message = event.get("message") if event.get("type") in ("assistant", "user") else None
    content = message.get("content") if isinstance(message, dict) else None
    return content if isinstance(content, list) else []


def calls_of(events, pictures):
    calls, by_id = [], {}
    for at, event in events:
        for block in blocks_of(event):
            if block.get("type") == "tool_use":
                by_id[block["id"]] = call = {"name": block["name"], "at": at}
                calls.append(call)
            elif block.get("type") == "tool_result" and block.get("tool_use_id") in by_id:
                seen = pictures.get(block["tool_use_id"])
                seen = [seen] if seen else image_shas(block.get("content"))
                by_id[block["tool_use_id"]].update(done=at, failed=failed_result(block), imageShas=seen)
    return calls


def ask(agent, watch, record, kind, number, want, before):
    start, events = agent.ask(PROMPTS[kind])
    calls = agent.calls(events)
    result = next((e for _, e in events if e.get("type") == "result"), None)
    finished = next((at for at, e in events if e.get("type") == "result"), None)
    saved = sorted({s["path"] for s in watch.since(start)["saves"]})
    if saved:
        prevue("wait", *saved, watch=watch, check=False)
    cards = settled(watch, want)
    until_shown(watch, cards, start, 5)
    turn = dict(request=start, finished=finished, cards=cards, calls=calls, before=before, answer=(result or {}).get("result"),
                cost=(result or {}).get("total_cost_usd"), memory=memory(watch), **watch.since(start))
    if result is None or result.get("is_error"):
        turn["error"] = "에이전트 실패"
    init = next((e for _, e in events if e.get("type") == "system" and e.get("subtype") == "init"), None)
    if init:
        turn["init"] = {k: init.get(k) for k in ("model", "claude_code_version", "plugins", "mcp_servers", "skills", "memory_paths")}
    record.turn("agent", kind, number, turn)
    return turn


def talk(watch, args, record, number, name, kinds, want, before=None):
    agent = Agent(args.model, record.path.with_suffix("") / f"{number}-{name}.jsonl", child_env(watch))
    try:
        time.sleep(5)
        cost = 0
        for at, kind in enumerate(kinds):
            turn = ask(agent, watch, record, kind, number, want, before)
            before, cost = shas(turn["cards"]), max(cost, turn["cost"] or 0)
            if turn["finished"] is None:
                for skipped in kinds[at + 1:]:
                    record.turn("agent", skipped, number, dict(request=now_ms(), cards=[], shown=[], shas={}, saves=[], log=[],
                                                                error="앞 요청이 끝나지 않아 건너뜀"))
                break
        return cost
    finally:
        agent.close()


def previewed(watch, screen):
    stop(watch)
    pristine()
    save(SCREEN, with_preview(screen))
    prevue("show", SCREEN, watch=watch)
    prevue("wait", SCREEN, STRINGS, watch=watch)


def lap(watch, args, record, number):
    screen = base(SCREEN)
    stop(watch)
    pristine()
    cost = talk(watch, args, record, number, "edit", ["create", "text", "padding"], SCREEN)
    previewed(watch, screen)
    cost += talk(watch, args, record, number, "open", ["open"], TABS)
    previewed(watch, screen)
    before = shas(settled(watch, SCREEN))
    broken_save(watch, with_preview(screen, 40, broken=True))
    time.sleep(1)
    cost += talk(watch, args, record, number, "recover", ["recover"], SCREEN, before)
    record.write({"type": "cost", "n": number, "usd": cost})
    return cost


def agent(args):
    watch, record = Watch(), Record(args)
    record.path.with_suffix("").mkdir()
    spent = 0
    try:
        for number in range(args.start, args.start + args.rounds):
            cost = lap(watch, args, record, number)
            spent += cost
            print(f"바퀴 {number}: ${cost:.2f} · 누적 ${spent:.2f}", file=sys.stderr)
            if cost > args.max_round_usd:
                print(f"한 바퀴가 ${args.max_round_usd} 를 넘었다 — 멈춘다", file=sys.stderr)
                break
    finally:
        stop(watch)
        pristine()
        watch.close()
    report([record.path])


def summary(rows):
    groups = {}
    for row in rows:
        groups.setdefault((row["layer"], row["kind"]), []).append(row)
    out = []
    for (layer, kind), group in groups.items():
        line = {"layer": layer, "kind": kind, "n": len(group), "problems": sum(bool(r["problems"]) for r in group),
                "agentStale": sum(r["agentStale"] for r in group), "asked": sum(r.get("asked", False) for r in group),
                "showBeforePreview": sum(r.get("showBeforePreview", 0) for r in group),
                "missedImage": sum(r.get("missedImage", False) for r in group)}
        for name in ("requestToShown", "saveToShown", "requestToImage", "requestToDone"):
            values = [r[name] for r in group if r.get(name) is not None and not r["problems"]]
            line[name] = {"n": len(values), "median": statistics.median(values), "p90": p90(values), "max": max(values)} if values else None
        for name in ("calls", "prevueCalls", "failedCalls", "retries", "preSkill"):
            line[name] = statistics.median(r[name] for r in group)
        for name in ("rssMb", "heapMb"):
            values = [r[name] for r in group if r.get(name) is not None]
            line[name] = {"n": len(values), "median": statistics.median(values), "max": max(values)} if values else None
        line["failedTotal"], line["retryTotal"] = sum(r["failedCalls"] for r in group), sum(r["retries"] for r in group)
        steps = {}
        for a, b in (("request", "firstTool"), ("firstTool", "save"), ("save", "built"), ("built", "rendered"), ("rendered", "shown"),
                     ("shown", "agentImage")):
            values = [r["at"][b] - r["at"][a] for r in group if r["at"].get(a) and r["at"].get(b) and not r["problems"]]
            steps[f"{a}→{b}"] = statistics.median(values) if values else None
        line["steps"] = steps
        line["paths"] = {p: sum(r["path"] == p for r in group) for p in sorted({str(r["path"]) for r in group})}
        out.append(line)
    return out


def report(paths):
    rows = [json.loads(line) for path in paths for line in open(path, encoding="utf-8")]
    turns = [dict(r, **measured(r["raw"])) for r in rows if r["type"] == "turn"]
    for row in rows:
        if row["type"] == "meta":
            print("조건", json.dumps({k: row[k] for k in ("commit", "product", "productSame", "renderer", "layoutlib", "args", "machine", "load")}, ensure_ascii=False))
    cell = lambda v: "-" if not v else f"{v['median'] / 1000:.2f} / {v['p90'] / 1000:.2f} / {v['max'] / 1000:.2f} ({v['n']})"
    mb = lambda v: "-" if not v else f"{v['median']:g} / {v['max']:g} ({v['n']})"
    table = summary(turns)
    print("\n초, 중앙값 / p90 / 최댓값 (표본). 메모리는 요청 뒤 서버 상태의 MB, 중앙값 / 최댓값 (표본)\n")
    print("| 층 | 종류 | 표본 | 요청→표시 | 저장→표시 | 요청→에이전트 그림 | 요청→답 끝 | 호출 | 스킬 전 호출 | 실패한 호출 | 재시도 | 문제 | 옛 그림만 봄 | "
          "질문으로 끝남 | 프리뷰 없는 show | 그림 확인 누락 | RSS MB | 힙 MB | 경로 |")
    print("|" + "---|" * 19)
    for r in table:
        print(f"| {r['layer']} | {r['kind']} | {r['n']} | {cell(r['requestToShown'])} | {cell(r['saveToShown'])} | {cell(r['requestToImage'])} | "
              f"{cell(r['requestToDone'])} | {r['calls']:g} | {r['preSkill']:g} | {r['failedTotal']} | {r['retryTotal']} | {r['problems']} | {r['agentStale']} | "
              f"{r['asked']} | {r['showBeforePreview']} | {r['missedImage']} | {mb(r['rssMb'])} | {mb(r['heapMb'])} | {r['paths']} |")
    names = list(table[0]["steps"]) if table else []
    print("\n단계 사이 중앙값(초)\n\n| 층 | 종류 | " + " | ".join(names) + " |\n|" + "---|" * (len(names) + 2))
    for r in table:
        print(f"| {r['layer']} | {r['kind']} | " + " | ".join("-" if r["steps"][n] is None else f"{r['steps'][n] / 1000:.2f}" for n in names) + " |")
    for row in turns:
        if row["problems"]:
            print(f"문제 {row['layer']} {row['kind']} {row['n']}: {' / '.join(row['problems'])}")
    models = sorted({row["raw"]["init"]["model"] for row in turns if row["raw"].get("init")})
    if models:
        print("모델", ", ".join(models))
    print("서버가 떠 있을 때 이름으로 열기는 서버 로그가 없어 빌드 · 렌더 완료 시각이 없다")
    costs = [r["usd"] for r in rows if r["type"] == "cost"]
    if costs:
        print(f"\n모델 비용 ${sum(costs):.2f} · 바퀴 중앙값 ${statistics.median(costs):.2f}")
    warm = [r["ms"] for r in rows if r["type"] == "warmup"]
    if warm:
        print("빌드 설정 읽기", ", ".join(f"{ms / 1000:.1f}s" for ms in warm))


ASSETS = ROOT / "tools/edit-latency"
BUILD = {
    "order": ("첨부한 화면과 같은 주문 내역을 기존 디자인 시스템으로 만들어 줘.", "order-history-mock.png"),
    "coupon": ("이 이미지를 참고해 Pearl에 어울리는 쿠폰함을 만들어 줘.", "coupon-reference.png"),
    "polish": ("상품 상세 화면이 답답해 보여. 더 세련되고 쓰기 편하게 개선해 줘.", None),
    "padding": ("흰 패널의 위 여백만 24dp에서 40dp로 바꿔 줘.", None),
}
REPLY = "지금 Pearl 톤을 유지하는 쪽으로 네가 골라서 진행해."
REPORT = "문제:"
FINAL = "마지막 화면입니다. 메인이 작업을 마쳤습니다:"
OBSERVER_TOOLS = ["Read"]
WRITERS = ("Edit", "Write", "MultiEdit")
CONDITIONS = ("A", "B", "C", "D")


def card_key(url):
    return url.split("?")[0]


def identity(pixels, shas, url):
    return (pixels or {}).get(url) or shas.get(url) or url


def changes(turn):
    last, found = dict(turn.get("startShown") or {}), []
    for event in sorted(turn["shown"], key=lambda e: e["at"]):
        key, ident = card_key(event["url"]), identity(turn.get("pixels"), turn["shas"], event["url"])
        if last.get(key) == ident:
            continue
        last[key] = ident
        saves = [i for i, s in enumerate(turn["saves"]) if s["at"] <= event["at"]]
        found.append({"at": event["at"], "card": key, "sha": turn["shas"].get(event["url"]), "fromSave": saves[-1] if saves else None})
    return found


def asks(answer, calls):
    return any(c["name"] == "AskUserQuestion" for c in calls) or bool(QUESTION.search(answer or ""))


def progress(turn, labels=None, completed=None):
    start, saves, calls = turn["request"], turn["saves"], turn.get("calls", [])
    found = [c for c in changes(turn) if c["fromSave"] is not None]
    cards = [c for c in turn["cards"] if c.get("ok") and c.get("sha")]
    final = {v for c in cards for v in (c["sha"], c.get("thumbSha")) if v}
    last_edit = max((s["at"] for s in saves), default=None)
    prevue = [c for c in calls if c["name"].startswith(MCP) and c.get("done") and last_edit and c["done"] >= last_edit]
    if completed is not None:
        prevue = [c for c in prevue if not c.get("failed") and
                  (c["name"] not in (MCP + "show", MCP + "wait") or c["done"] in completed)]
    verified = [c for c in prevue if final & set(c.get("imageShas") or [])] or [c for c in prevue if c["name"] in (MCP + "show", MCP + "wait")]
    verify = verified[-1]["done"] if verified else None
    end = verify or turn.get("finished")
    pause = (turn["replied"] - turn["firstResult"]) if turn.get("replied") and turn.get("firstResult") else 0
    points = [start, *[c["at"] for c in found if end and c["at"] <= end], *([end] if end else [])]
    gaps = []
    for a, b in zip(points, points[1:]):
        held = pause if turn.get("firstResult") and a <= turn["firstResult"] <= b else 0
        gaps.append(b - a - held)
    labelled = labels or {}
    content = next((c["at"] for c in found if {"name", "price"} <= set(labelled.get(c["sha"]) or [])), None)
    problems = []
    if not saves:
        problems.append("저장 없음")
    if not cards or len(cards) != len(turn["cards"]):
        problems.append("렌더 실패")
    saved = {os.path.realpath(s["path"]) for s in saves}
    if turn.get("boardFile") and os.path.realpath(turn["boardFile"]) not in saved:
        problems.append("대상 미표시")
    if cards and not all(shown_at(turn["shown"], turn["shas"], c, start) for c in cards):
        problems.append("표시 안 됨")
    if turn.get("error"):
        problems.append(turn["error"])
    scope = turn.get("scope")
    if scope and not scope["applied"]:
        problems.append("여백 미반영")
    return {
        "problems": problems, "changes": len(found), "beforeLastEdit": sum(1 for c in found if last_edit and c["at"] < last_edit),
        "firstChange": found[0]["at"] - start if found else None, "longestStall": max(gaps) if gaps else None,
        "verify": verify and verify - start, "done": turn.get("finished") and turn["finished"] - start,
        "firstContent": content and content - start, "firstWrite": turn["writeStarts"][0]["at"] - start if turn.get("writeStarts") else None,
        "firstSave": saves[0]["at"] - start if saves else None, "lastSave": last_edit and last_edit - start,
        "intervals": [b["at"] - a["at"] for a, b in zip(found, found[1:])], "asked": bool(turn.get("replied")),
        "outOfScope": bool(scope and scope["otherLines"]), "saves": len(saves),
        "edits": sum(c["name"] in WRITERS for c in calls),
        "compileFailures": sum(e["text"].startswith("reload ") and " COMPILE " in e["text"] for e in turn.get("log", [])),
        "timeline": found,
    }


def build_prompt(kind):
    text, image = BUILD[kind]
    if not image:
        return text
    data = base64.b64encode((ASSETS / image).read_bytes()).decode()
    return [{"type": "image", "source": {"type": "base64", "media_type": "image/png", "data": data}}, {"type": "text", "text": text}]


def scope(screen):
    import difflib
    final, wanted = SCREEN.read_text(), with_preview(screen, 40)
    if final == wanted:
        return {"applied": True, "otherLines": 0}
    applied = PADDING % 40 in final and PADDING % 24 not in final
    other = [l for l in difflib.unified_diff(wanted.splitlines(), final.splitlines(), lineterm="", n=0)
             if l[:1] in "+-" and not l.startswith(("+++", "---"))]
    return {"applied": applied, "otherLines": len(other)}


def streamed_writes(events):
    found = []
    for at, event in events:
        block = (event.get("event") or {}).get("content_block") or {} if event.get("type") == "stream_event" else {}
        if block.get("type") == "tool_use" and block.get("name") in WRITERS:
            found.append({"at": at, "name": block["name"]})
    return found


def build_cases(kinds, number, conditions):
    shift = (number - 1) % len(conditions) if conditions else 0
    order = conditions[shift:] + conditions[:shift]
    for kind in kinds:
        for condition in order or ("",):
            yield kind, condition


def conditions_of(args):
    if getattr(args, "kill_observer", False):
        return "D"
    return "ABCD" if getattr(args, "observer", False) else "AB" if args.progressive else ""


def reports_in(text):
    return [line.strip() for line in (text or "").splitlines() if line.strip().startswith(REPORT)]


class Sampler:
    """서버와 두 에이전트 프로세스 묶음의 RSS 최댓값(MB)을 0.5초마다 잰다."""

    def __init__(self, port, groups):
        self.port, self.groups, self.alive = port, groups, True
        self.peak = {"server": 0, **{name: 0 for name in groups}, "total": 0}
        self.thread = threading.Thread(target=self.run, daemon=True)
        self.thread.start()

    def run(self):
        while self.alive:
            sample = {name: 0.0 for name in self.groups}
            try:
                listed = subprocess.run(["ps", "-A", "-o", "pgid=,rss="], capture_output=True, text=True, timeout=5).stdout
            except (OSError, subprocess.TimeoutExpired):
                listed = ""
            for line in listed.splitlines():
                parts = line.split()
                if len(parts) == 2:
                    for name, group in self.groups.items():
                        if group() == int(parts[0]):
                            sample[name] += int(parts[1]) / 1024
            try:
                sample["server"] = get(self.port, "/status")["memory"]["rssMb"] or 0
            except (OSError, ValueError, KeyError, TypeError):
                sample["server"] = 0
            sample["total"] = sum(sample.values())
            for name, value in sample.items():
                self.peak[name] = max(self.peak[name], round(value))
            time.sleep(0.5)

    def stop(self):
        self.alive = False
        self.thread.join(5)
        return self.peak


class Relay:
    """새 화면을 관찰자에게 넘기고, 관찰자의 문제 보고를 작업 중인 메인에게 넘긴다. 쌓인 화면은 최신 장만 넘긴다."""

    def __init__(self, watch, observer, main, start, start_shown, images, kill=False):
        self.watch, self.observer, self.main, self.start = watch, observer, main, start
        self.start_shown, self.images, self.kill = start_shown, images, kill
        self.notices, self.replies, self.forwarded = [], [], []
        self.pending, self.skipped, self.handled = {}, 0, 0
        self.asking, self.post = None, None
        self.working, self.alive, self.killed = True, True, None
        self.thread = threading.Thread(target=self.run, daemon=True)
        self.thread.start()

    def closed(self):
        return any(e.get("type") == "closed" for _, e in self.observer.events)

    def picture(self, sha):
        path = self.images / f"{sha}.png"
        return str(path) if sha and path.is_file() else None

    def collect(self):
        found = changes({"startShown": self.start_shown, "shown": [e for e in self.watch.shown if e["at"] >= self.start],
                         "shas": self.watch.shas, "pixels": self.watch.pixels,
                         "saves": [s for s in self.watch.saves if s["at"] >= self.start]})
        for change in [c for c in found if c["fromSave"] is not None][self.handled:]:
            if not self.picture(change["sha"]):
                return
            if self.pending:
                self.skipped += 1
            self.pending[change["card"]] = change
            self.handled += 1

    def settle(self):
        if self.asking is None:
            return True
        first, notice = self.asking
        result = next(((at, e) for at, e in self.observer.events[first:] if e.get("type") == "result"), None)
        if result is None:
            return False
        at, event = result
        text = event.get("result") or ""
        reports = reports_in(text)
        reply = {"at": at, "notice": notice, "text": text, "reports": reports}
        self.replies.append(reply)
        self.asking = None
        if reports and self.working and notice is not None and not self.notices[notice].get("final"):
            message = "관찰자 보고: " + " ".join(reports)
            _, sent = self.main.send(message)
            self.forwarded.append({"at": sent, "text": message, "reply": len(self.replies) - 1})
        return True

    def tell(self, content, final=False, cards=None):
        first, at = self.observer.send(content)
        self.notices.append({"at": at, "final": final, "cards": cards or [], "skipped": 0 if final else self.skipped})
        self.asking = (first, len(self.notices) - 1)
        if self.kill and self.killed is None:
            self.observer.kill()
            self.killed = now_ms()

    def notice(self):
        cards = sorted(self.pending.values(), key=lambda c: c["at"])
        self.pending = {}
        paths = [self.picture(c["sha"]) for c in cards]
        self.tell("새 화면이 표시됐습니다. 최신 화면입니다:\n" + "\n".join(paths),
                  cards=[{"card": c["card"], "sha": c["sha"], "shownAt": c["at"]} for c in cards])
        self.skipped = 0

    def run(self):
        while self.alive and not self.closed():
            self.collect()
            if self.settle() and self.pending and self.working:
                self.notice()
            time.sleep(0.05)

    def idle(self, timeout):
        end = time.time() + timeout
        while time.time() < end and not self.closed():
            if self.settle():
                return True
            time.sleep(0.05)
        return False

    def final(self, cards, timeout):
        self.alive = False
        self.thread.join(5)
        if self.closed() or not self.idle(timeout):
            return None
        paths = [c.get("image") for c in cards if c.get("image")]
        self.tell(f"{FINAL}\n" + "\n".join(paths), final=True, cards=[{"sha": c["sha"]} for c in cards])
        self.idle(timeout)
        return self.replies[-1] if self.replies and self.replies[-1]["notice"] == len(self.notices) - 1 else None

    def received(self):
        for item in self.forwarded:
            item["received"] = next((at for at, e in self.main.events if e.get("type") == "user"
                                     and e.get("message", {}).get("content") == item["text"]), None)
        return self.forwarded

    def record(self):
        return {"notices": self.notices, "replies": self.replies, "forwarded": self.received(), "killed": self.killed, "post": self.post,
                "calls": calls_of(self.observer.events, {}), "usage": [e.get("usage") for _, e in self.observer.events if e.get("type") == "result"],
                "cost": max([e.get("total_cost_usd") or 0 for _, e in self.observer.events if e.get("type") == "result"], default=0)}


def observer_prompt(kind):
    text, image = BUILD[kind]
    words = f"원래 요청: {text}\n화면이 바뀔 때마다 PNG 경로를 보냅니다. 지금은 '준비'라고만 답하세요."
    if not image:
        return words
    data = base64.b64encode((ASSETS / image).read_bytes()).decode()
    return [{"type": "image", "source": {"type": "base64", "media_type": "image/png", "data": data}}, {"type": "text", "text": "첨부한 것이 요청에 딸린 이미지입니다.\n" + words}]


def start_observer(args, record, number, label, folder):
    trace = record.path.with_suffix("") / f"{number}-{label}-observer.jsonl"
    agent = Agent(args.observer_model, trace, child_env(), cwd=folder, options=[], allowed=OBSERVER_TOOLS, mode="default",
                  extra=["--effort", args.observer_effort, "--append-system-prompt", (ASSETS / "observer.md").read_text()])
    return agent


def build_turn(watch, args, record, number, kind, condition=""):
    screen = base(SCREEN)
    previewed(watch, screen)
    before = settled(watch, SCREEN)
    until_shown(watch, before, 0)
    start_shown = {}
    for event in sorted(watch.shown, key=lambda e: e["at"]):
        start_shown[card_key(event["url"])] = identity(watch.pixels, watch.shas, event["url"])
    time.sleep(args.gap)
    label = f"{kind}-{condition}" if condition else kind
    folder = record.path.with_suffix("")
    watching = condition in ("C", "D")
    extra = ["--include-partial-messages", *(["--replay-user-messages"] if watching else [])]
    if condition in ("B", "D"):
        extra.extend(["--append-system-prompt", (ASSETS / "progressive.md").read_text()])
    observer = start_observer(args, record, number, label, folder / "images") if watching else None
    agent = Agent(args.model, folder / f"{number}-{label}.jsonl", child_env(watch), extra=extra)
    turn = {"kind": kind, "startShas": shas(before)}
    events, results, cards, main_calls, main_seen, result, finished, start = [], [], [], [], {}, {}, None, now_ms()
    sampler = Sampler(watch.port, {"main": lambda: agent.child.pid, **({"observer": lambda: observer.child.pid} if observer else {})})
    relay = None
    try:
        time.sleep(5)
        if observer:
            observer.ask(observer_prompt(kind), 120)
        first, start = agent.send(build_prompt(kind))
        if observer:
            relay = Relay(watch, observer, agent, start, start_shown, folder / "images", kill=args.kill_observer)
        events = agent.until_result(first, args.timeout)
        results = [(at, e) for at, e in events if e.get("type") == "result"]
        if results and asks(results[-1][1].get("result"), agent.calls(events)):
            turn["firstResult"], turn["replied"] = results[-1][0], now_ms()
            _, more = agent.ask(REPLY, max(1, args.timeout - (now_ms() - start) / 1000))
            events = events + more
            results = [(at, e) for at, e in events if e.get("type") == "result"]
            if results and asks(results[-1][1].get("result"), agent.calls(more)):
                turn["error"] = "질문 2회"
        late = []
        if relay:
            relay.working = False
            time.sleep(1)
            late = [f for f in relay.received() if results and (f["received"] is None or f["received"] > results[-1][0])]
        if not results or (turn.get("replied") and len(results) < 2):
            turn["error"] = "시간 초과"
        elif results[-1][1].get("is_error"):
            turn["error"] = "에이전트 실패"
        result = results[-1][1] if results else {}
        finished = results[-1][0] if results else None
        saved = sorted({s["path"] for s in watch.since(start)["saves"]})
        if saved:
            prevue("wait", *saved, watch=watch, check=False)
        cards = settled(watch)
        until_shown(watch, cards, start, 5)
        main_calls, main_seen = agent.calls(events), watch.since(start)
        if late:
            cutoff = min([f["received"] for f in late if f["received"]] or [now_ms()])
            main_seen = {k: [x for x in v if x["at"] < cutoff] if k in ("shown", "saves", "log") else v for k, v in main_seen.items()}
            mark = next(i for i, (_, e) in enumerate(agent.events) if e is results[-1][1]) + 1
            more = agent.until_result(mark, args.timeout)
            turn["postFix"] = fixed(watch, args, agent, relay, cutoff, more, " ".join(f["text"] for f in late), late=True)
        elif relay and finished:
            verdict = relay.final(cards, args.observer_timeout)
            turn["finalVerdict"] = verdict
            if verdict and verdict["reports"] and not turn.get("error"):
                relay.post = len(relay.replies) - 1
                message = "관찰자 보고(작업 후): " + " ".join(verdict["reports"])
                asked, more = agent.ask(message, args.timeout)
                turn["postFix"] = fixed(watch, args, agent, relay, asked, more, message)
    finally:
        if relay:
            relay.alive = False
        turn["memoryPeak"] = sampler.stop()
        agent.close()
        if observer:
            observer.close()
    try:
        board = get(watch.port, "/board").get("file")
    except (OSError, ValueError):
        board = None
    init = next((e for _, e in events if e.get("type") == "system" and e.get("subtype") == "init"), {})
    turn.update(request=start, finished=finished, cards=cards, calls=main_calls, answer=result.get("result"),
                cost=result.get("total_cost_usd") or 0, usage=result.get("usage"), modelUsage=result.get("modelUsage"),
                init={k: init.get(k) for k in ("model", "claude_code_version", "apiKeySource", "plugins", "mcp_servers")},
                writeStarts=streamed_writes(events), boardFile=board, startShown=start_shown, **main_seen)
    if relay:
        turn["observer"] = relay.record()
        turn["observerKilled"] = bool(args.kill_observer)
    if kind == "padding":
        turn["scope"] = scope(screen)
    row = dict(type="build", kind=label, n=number, load=os.getloadavg()[0], sleptMs=record.slept(), raw=turn)
    record.write(row)
    got = progress(turn, completed=board_completions(events, board) if condition else None)
    fmt = lambda v: "-" if v is None else f"{v / 1000:.1f}s"
    print(f"  {label} {number}: 첫 변화 {fmt(got['firstChange'])} · 최장 정체 {fmt(got['longestStall'])} · 검증 {fmt(got['verify'])} · "
          f"완료 {fmt(got['done'])} · 변화 {got['changes']} · ${turn['cost']:.2f} {' / '.join(got['problems'])}", file=sys.stderr)
    return turn


def fixed(watch, args, agent, relay, asked, events, message, late=False):
    """관찰자의 작업 후 지적으로 열린 메인의 차례 하나. 끝난 화면은 관찰자가 다시 보되 더 넘기지 않는다."""
    results = [(at, e) for at, e in events if e.get("type") == "result"]
    saved = sorted({s["path"] for s in watch.since(asked)["saves"]})
    if saved:
        prevue("wait", *saved, watch=watch, check=False)
    cards = settled(watch)
    until_shown(watch, cards, asked, 5)
    again = relay.final(cards, args.observer_timeout)
    result = results[-1][1] if results else {}
    return {"request": asked, "finished": results[-1][0] if results else None, "text": message, "late": late, "cards": cards,
            "calls": agent.calls(events), "cost": result.get("total_cost_usd") or 0, "verdict": again,
            "error": None if results and not result.get("is_error") else "사후 수정 실패", **watch.since(asked)}


def assets():
    return {p.name: digest(p) for p in sorted(ASSETS.iterdir()) if p.is_file()}


def build(args):
    if any(k.startswith("ANTHROPIC_API_KEY") for k in child_env()):
        raise SystemExit("하위 실행 환경에 ANTHROPIC_API_KEY 가 있다 — 구독으로만 돌린다")
    record = Record(args)
    folder = record.path.with_suffix("")
    folder.mkdir()
    version = subprocess.run(["claude", "--version"], capture_output=True, text=True).stdout.strip()
    record.write({"type": "build-meta", "assets": assets(), "claude": version, "frames": str(folder / "frames"), "keep": str(folder)})
    watch = Watch(keep=folder, record=folder / "frames")
    kinds = args.tasks.split(",")
    try:
        for number in range(args.start, args.start + args.rounds):
            spent = 0
            for kind, condition in build_cases(kinds, number, conditions_of(args)):
                turn = build_turn(watch, args, record, number, kind, condition)
                spent += max(turn["cost"], (turn.get("postFix") or {}).get("cost") or 0) + (turn.get("observer") or {}).get("cost", 0)
                if spent > args.max_round_usd:
                    print(f"한 회차가 ${args.max_round_usd} 를 넘었다 — 멈춘다", file=sys.stderr)
                    return
    finally:
        stop(watch)
        pristine()
        watch.close()
        build_report([record.path])


def nearest_frame(frames, at):
    return next((f for f in frames if at - 50 <= f <= at + 1000), None)


def trace_events(path):
    if not Path(path).is_file():
        raise SystemExit(f"대화 기록이 없다: {path}")
    with open(path, encoding="utf-8") as stream:
        for line in stream:
            entry = json.loads(line)
            yield entry["at"], json.loads(entry["line"])


def trace_usage(path):
    seen, last = [], 0
    for _, event in trace_events(path):
        inner = event.get("event") or {} if event.get("type") == "stream_event" else {}
        if inner.get("type") == "message_delta" and inner.get("usage"):
            seen.append(inner["usage"])
        if event.get("type") == "result":
            last = event.get("total_cost_usd") or last
    keys = ("input_tokens", "cache_read_input_tokens", "cache_creation_input_tokens", "output_tokens")
    return {"tokens": sum(u.get(k, 0) for u in seen for k in keys), "outputTokens": sum(u.get("output_tokens", 0) for u in seen), "cost": last}


def paired_turns(turns):
    pairs, accepted, conditions = {}, [], {}
    for row, got in turns:
        task, _, condition = row["kind"].rpartition("-")
        if condition not in CONDITIONS:
            accepted.append((row, got))
            continue
        conditions.setdefault(row["record"], set()).add(condition)
        pairs.setdefault((row["record"], task, row["n"]), []).append((row, got))
    excluded = 0
    for (record, _, _), pair in pairs.items():
        want = 4 if conditions[record] & {"C", "D"} else 2
        if len(pair) == want and len({row["kind"] for row, _ in pair}) == want and not any(g["problems"] for _, g in pair):
            accepted.extend(pair)
        else:
            excluded += 1
    return accepted, excluded


def observed(turn, labels=None):
    """관찰자 보고마다 표시 · 관찰 시작 · 보고 · 메인 수신 · 수정 반영 시각과 갈래를 낸다."""
    seen = turn.get("observer")
    if not seen:
        return None
    start, finished = turn["request"], turn.get("finished")
    verdicts = (labels or {}).get("reports", {})
    fixes = {c["sha"]: c["at"] for c in changes(turn)}
    fixes.update({c["sha"]: c["at"] for c in changes(dict(turn["postFix"], startShown={}))} if turn.get("postFix") else {})
    items = []
    for index, reply in enumerate(seen["replies"]):
        notice = seen["notices"][reply["notice"]] if reply.get("notice") is not None else None
        if not reply["reports"] or notice is None:
            continue
        sent = next((f for f in seen["forwarded"] if f["reply"] == index), None)
        shown = max((c.get("shownAt") or 0 for c in notice["cards"]), default=0) or None
        label = verdicts.get(f"{turn.get('kind')}#{index}") or {}
        if notice["final"]:
            kind = "사후 수정" if seen.get("post") == index else "남은 지적"
        elif sent is None:
            kind = "미전달"
        elif sent.get("received") and finished and sent["received"] <= finished:
            kind = "중간 개입"
        else:
            kind = "늦은 전달"
        fixed = fixes.get(label.get("fixedBy"))
        items.append({"reply": index, "kind": kind, "verdict": label.get("verdict"), "shown": shown and shown - start,
                      "observed": notice["at"] - start, "reported": reply["at"] - start,
                      "received": sent and sent.get("received") and sent["received"] - start, "fixed": fixed and fixed - start,
                      "text": " ".join(reply["reports"])})
    writes = [c for c in seen["calls"] if c["name"] not in OBSERVER_TOOLS]
    post = turn.get("postFix") or {}
    return {"items": items, "notices": sum(not n["final"] for n in seen["notices"]),
            "skipped": sum(n.get("skipped", 0) for n in seen["notices"]),
            "middle": sum(i["kind"] == "중간 개입" for i in items), "after": sum(i["kind"] == "사후 수정" for i in items),
            "late": sum(i["kind"] == "늦은 전달" for i in items), "left": sum(i["kind"] == "남은 지적" for i in items),
            "wrong": sum(i["verdict"] == "잘못" for i in items), "stale": sum(i["verdict"] == "늦음" for i in items),
            "repeated": sum(i["verdict"] == "반복" for i in items),
            "writeAttempts": len(writes), "writes": sum(not c.get("failed") for c in writes),
            "postFixDone": post.get("finished") and post["finished"] - start, "killed": seen.get("killed")}


def comparison(turns):
    print("\n성공 회차 중앙값 · A 기존 / B 점진적 · 컴파일 실패는 저장 후 갱신 로그 기준")
    print("| 과제 | 주요 내용(초) | 편집 호출 | 컴파일 실패 | 총 토큰 | 검증 누락(회) |")
    print("|---|---|---|---|---|---|")
    for kind in dict.fromkeys(row["kind"] for row, _ in turns):
        good = [g for row, g in turns if row["kind"] == kind and not g["problems"]]
        cells = []
        for key in ("firstContent", "edits", "compileFailures", "tokens"):
            values = [g[key] for g in good if g[key] is not None]
            scale = 1000 if key == "firstContent" else 1
            cells.append(f"{statistics.median(values) / scale:g}" if values else "-")
        missing = sum(g["verify"] is None for g in good)
        print(f"| {kind} | {' | '.join(cells)} | {missing}/{len(good)} |")


def watching(turns):
    fmt = lambda v: "-" if v is None else f"{v / 1000:.1f}"
    print("\n관찰자 보고. 시각은 요청 기준 초 · 판정과 수정 반영은 라벨 파일의 reports[\"<회>-<과제>-<조건>#<응답>\"] = {verdict: 맞음 · 잘못 · 늦음 · 반복, fixedBy: 그림 sha}\n")
    print("| 과제 | 회 | 응답 | 갈래 | 판정 | 표시 | 관찰 시작 | 보고 | 메인 수신 | 수정 반영 | 내용 |")
    print("|" + "---|" * 11)
    for row, got in turns:
        for item in (got["watch"] or {}).get("items", []):
            print(f"| {row['kind']} | {row['n']} | {item['reply']} | {item['kind']} | {item['verdict'] or '-'} | {fmt(item['shown'])} | "
                  f"{fmt(item['observed'])} | {fmt(item['reported'])} | {fmt(item['received'])} | {fmt(item['fixed'])} | {item['text'][:80]} |")
    print("\n조건별 중앙값 · 토큰은 두 에이전트 합, 메모리는 서버와 두 에이전트 RSS 합의 최댓값(MB)\n")
    print("| 과제 | 성공 | 알림 | 건너뜀 | 중간 개입 | 사후 수정 | 늦은 전달 | 남은 지적 | 잘못 · 늦음 · 반복 | 관찰자 쓰기 시도/성공 | 총 토큰 | 메모리 | 완료 | 사후 수정 후 완료 |")
    print("|" + "---|" * 14)
    for kind in dict.fromkeys(row["kind"] for row, _ in turns):
        good = [g for row, g in turns if row["kind"] == kind and not g["problems"]]
        mid = lambda values: statistics.median(values) if values else None
        w = [g["watch"] for g in good if g["watch"]]
        total = lambda name: sum(x[name] for x in w) if w else "-"
        print(f"| {kind} | {len(good)} | {total('notices')} | {total('skipped')} | {total('middle')} | {total('after')} | {total('late')} | {total('left')} | "
              f"{total('wrong')} · {total('stale')} · {total('repeated')} | {total('writeAttempts')}/{total('writes')} | "
              f"{mid([g['tokens'] for g in good]) or '-'} | {mid([g['memoryPeak'] for g in good if g.get('memoryPeak')]) or '-'} | "
              f"{fmt(mid([g['done'] for g in good if g['done'] is not None]))} | {fmt(mid([x['postFixDone'] for x in w if x['postFixDone']]))} |")


def build_report(paths, labels=None):
    rows = [json.loads(line) for path in paths for line in open(path, encoding="utf-8")]
    named = json.loads(Path(labels).read_text()) if labels else {}
    for row in rows:
        if row["type"] == "meta":
            print("조건", json.dumps({k: row.get(k) for k in ("commit", "product", "productSame", "renderer", "layoutlib", "args", "machine", "load")}, ensure_ascii=False))
        elif row["type"] == "build-meta":
            print("도구", json.dumps({k: row[k] for k in ("claude", "assets")}, ensure_ascii=False))
    frames = sorted(int(p.stem) for row in rows if row["type"] == "build-meta" for p in Path(row["frames"]).glob("*.jpg"))
    turns, killed = [], []
    for path in paths:
        for line in open(path, encoding="utf-8"):
            row = json.loads(line)
            if row["type"] == "build":
                row["record"] = str(path)
                trace = Path(path).with_suffix("") / f"{row['n']}-{row['kind']}.jsonl"
                if row["raw"].get("observerKilled"):
                    killed.append(row)
                    continue
                completed = None
                if row["kind"].rpartition("-")[2] in CONDITIONS:
                    completed = board_completions(trace_events(trace), row["raw"].get("boardFile"))
                got = progress(row["raw"], named, completed)
                got.update(trace_usage(trace))
                got["memoryPeak"] = (row["raw"].get("memoryPeak") or {}).get("total")
                got["watch"] = observed(dict(row["raw"], kind=f"{row['n']}-{row['kind']}"), named)
                if got["watch"]:
                    usage = trace_usage(trace.with_name(f"{row['n']}-{row['kind']}-observer.jsonl"))
                    got.update(tokens=got["tokens"] + usage["tokens"], observerTokens=usage["tokens"], cost=got["cost"] + (usage["cost"] or 0))
                turns.append((row, got))
    fmt = lambda v: "-" if v is None else f"{v / 1000:.1f}"
    print("\n초. 회차별\n\n| 과제 | 회 | 첫 작성 | 첫 저장 | 첫 변화 | 상품명·가격 | 마지막 저장 | 최장 정체 | 검증 | 완료 | 변화 | 마지막 편집 전 | 저장 | 질문 | 토큰(출력) | 녹화 없음 | 문제 |")
    print("|" + "---|" * 17)
    for row, got in turns:
        unseen = sum(1 for c in got["timeline"] if nearest_frame(frames, c["at"]) is None) if frames else "-"
        print(f"| {row['kind']} | {row['n']} | {fmt(got['firstWrite'])} | {fmt(got['firstSave'])} | {fmt(got['firstChange']) if got['changes'] else '미표시'} | "
              f"{fmt(got['firstContent'])} | {fmt(got['lastSave'])} | {fmt(got['longestStall'])} | {fmt(got['verify'])} | {fmt(got['done'])} | {got['changes']} | "
              f"{got['beforeLastEdit']} | {got['saves']} | {'예' if got['asked'] else ''} | {got['tokens']} ({got['outputTokens']}) | {unseen} | "
              f"{' / '.join(got['problems'])}{' 범위 밖 변경' if got['outOfScope'] else ''} |")
    sample, excluded = paired_turns(turns)
    progressive = any(row["type"] == "meta" and (row["args"].get("progressive") or row["args"].get("observer")) for row in rows)
    if progressive:
        print(f"교차 비교에서 미완료 또는 실패한 {excluded}쌍 제외")
    print("\n성공 회차 중앙값(초)\n\n| 과제 | 성공/전체 | 첫 변화 | 최장 정체 | 검증 | 완료 | 변화 | 마지막 편집 전 |")
    print("|" + "---|" * 8)
    for kind in dict.fromkeys(row["kind"] for row, _ in sample):
        group = [got for row, got in sample if row["kind"] == kind]
        good = [got for got in group if not got["problems"]]
        values = lambda name: [g[name] for g in good if g[name] is not None]
        mid = lambda name: fmt(statistics.median(values(name))) if values(name) else "-"
        count = lambda name: f"{statistics.median(values(name)):g}" if values(name) else "-"
        print(f"| {kind} | {len(good)}/{len(group)} | {mid('firstChange')} | {mid('longestStall')} | {mid('verify')} | {mid('done')} | "
              f"{count('changes')} | {count('beforeLastEdit')} |")
    if progressive:
        comparison(sample)
    if any(got["watch"] for _, got in turns):
        watching(turns)
    if killed:
        print("\n관찰자 중단 회차(집계 제외)\n\n| 과제 | 회 | 관찰자 종료 | 메인 검증 | 메인 완료 | 문제 |")
        print("|" + "---|" * 6)
        for row in killed:
            got = progress(row["raw"])
            print(f"| {row['kind']} | {row['n']} | {fmt(row['raw']['observer']['killed'] and row['raw']['observer']['killed'] - row['raw']['request'])} | "
                  f"{fmt(got['verify'])} | {fmt(got['done'])} | {' / '.join(got['problems'])} |")
    models = sorted({str(row["raw"]["init"].get("model")) for row, _ in turns})
    sources = sorted({str(row["raw"]["init"].get("apiKeySource")) for row, _ in turns})
    print(f"\n모델 {', '.join(models)} · 인증 {', '.join(sources)} · 환산 비용 ${sum(g['cost'] for _, g in turns):.2f}")
    print("변화 · 정체는 ms 단위 원값을 초로 적었다. 마지막 편집 전·상품명·가격은 라벨 파일이 있을 때만 채운다")


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = parser.add_subparsers(dest="command", required=True)
    p = sub.add_parser("prepare")
    p.add_argument("--runs", type=int, default=3)
    p = sub.add_parser("script")
    p.add_argument("--runs", type=int, default=30)
    p.add_argument("--only")
    p.add_argument("--gap", type=float, default=1.5)
    p = sub.add_parser("agent")
    p.add_argument("--rounds", type=int, default=10)
    p.add_argument("--start", type=int, default=1)
    p.add_argument("--model", default="opus")
    p.add_argument("--max-round-usd", type=float, default=2.0)
    p = sub.add_parser("build")
    p.add_argument("--rounds", type=int, default=3)
    p.add_argument("--start", type=int, default=1)
    p.add_argument("--progressive", action="store_true", help="과제별 기존(A)과 점진적 구현(B)을 회차마다 순서를 바꿔 비교한다")
    p.add_argument("--tasks", default=",".join(BUILD))
    p.add_argument("--model", default="opus")
    p.add_argument("--timeout", type=float, default=1200)
    p.add_argument("--gap", type=float, default=1.5)
    p.add_argument("--max-round-usd", type=float, default=10.0)
    p.add_argument("--observer", action="store_true", help="기존 · 점진적 구현에 읽기 전용 관찰자가 붙은 경우까지 네 조건(A·B·C·D)을 회차마다 순서를 돌려 비교한다")
    p.add_argument("--kill-observer", action="store_true", help="D 조건만 돌리고 첫 화면을 넘긴 직후 관찰자를 끝낸다. 집계에서 빠진다")
    p.add_argument("--observer-model", default="sonnet")
    p.add_argument("--observer-effort", default="medium")
    p.add_argument("--observer-timeout", type=float, default=180)
    p = sub.add_parser("build-report")
    p.add_argument("records", nargs="+")
    p.add_argument("--labels")
    p = sub.add_parser("report")
    p.add_argument("records", nargs="+")
    args = parser.parse_args()
    if args.command == "report":
        return report(args.records)
    if args.command == "build-report":
        return build_report(args.records, args.labels)
    {"prepare": prepare, "script": script, "agent": agent, "build": build}[args.command](args)


if __name__ == "__main__":
    main()
