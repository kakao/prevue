#!/usr/bin/env python3
"""Android CLI 와 Prevue 로 같은 편집을 하고 새 결과를 받기까지의 시간을 나란히 잰다(수동 계측).

  python3 tools/android_cli_latency.py prepare              # 도구마다 Pearl 복사본 하나 · 최신 Android CLI · 공식 android-cli 스킬
  python3 tools/android_cli_latency.py script [--runs 30]   # 저장 → 결과를 쓸 수 있을 때. 모델을 부르지 않는다
  python3 tools/android_cli_latency.py agent [--rounds 10]  # 실제 Claude 에이전트. 모델 비용이 든다
  python3 tools/android_cli_latency.py target <spec.json>   # 다른 저장소의 한 화면. 그 저장소의 Gradle 을 돌리고 파일을 고쳤다 되돌린다
  python3 tools/android_cli_latency.py report <기록.jsonl>…

먼저 python3 tools/setup-offline.py 로 build/plugin 을 굽고 ANDROID_HOME 을 준비한다. 측정 자리는
Prevue 가 ~/.cache/prevue-compare-latency, Android CLI 가 ~/.cache/android-cli-latency 다 — 경로에 남의 도구 이름이 보이지 않게 나눈다.
Android CLI 는 그 안의 ANDROID_USER_HOME 에 최신판을 받아 쓰고 설치된 판은 건드리지 않는다.
끝점은 새 결과를 받은 때다 — 명령이 끝나 PNG · 트리를 쓸 수 있거나, 에이전트가 그 PNG · 트리를 읽은 때다.
받은 결과가 같은 소스를 새 렌더러로 다시 그린 것과 같을 때만 센다. agent 의 Prevue 만은 그 서버가 정착한 보드와 대조한다 —
요청 사이에 서버를 내리면 다음 요청의 조건이 바뀐다. 재는 동안 Mac 이 잠들었으면 그 표본은 문제로 센다.

target 은 같은 두 상태를 오간다. 빌드 캐시를 켠 저장소에서는 Gradle 이 그 컴파일을 캐시에서 꺼내므로 처음 보는 수정보다 짧게 나온다.
target 의 spec: {"repo", "module", "file", "fqn", "resourcesFrom"?, "edits": {"<이름>": ["<지금 글>", "<바꿀 글>"]}}
"""

import argparse
import hashlib
import json
import os
import re
import shutil
import signal
import statistics
import subprocess
import sys
import tempfile
import time
from pathlib import Path

os.environ.setdefault("EDIT_LATENCY_HOME", str(Path.home() / ".cache/prevue-compare-latency"))
sys.path.insert(0, str(Path(__file__).resolve().parent))
import edit_latency as E  # noqa: E402

PLACE = Path(os.environ.get("ANDROID_LATENCY_HOME") or Path.home() / ".cache/android-cli-latency")
HOME, COPY, SHIM = PLACE / "home", PLACE / "pearl", PLACE / "bin"
CALLS, VERSION = PLACE / "calls.jsonl", PLACE / "state.json"
MODULE = ":feature:pearl"
SCREEN, TABS, STRINGS = (COPY / p.relative_to(E.REPO) for p in (E.SCREEN, E.TABS, E.STRINGS))
PACKAGE = "com.example.pearl.feature.pearl."
FQN = PACKAGE + "DrinkDetailScreenKt.DrinkDetailScreenPreview"
CONDITIONS = {
    "daemon": {"daemon": True},
    "no-daemon": {"daemon": False},
    "list": {"daemon": True, "list": True},
    "tree": {"daemon": True, "tree": True},
}
EDITS = ("text", "padding", "recover", "new-string")
LABELS = ("Size", "Cup size")
TREE_MARKS = ('"sourceLocation"', '"bounds"')
TOOLS = ("Bash(android:*)", "Bash(jq:*)", "Bash(head:*)", "Bash(tail:*)", "Bash(wc:*)", "Bash(sort:*)", "Bash(mkdir:*)", "Bash(echo:*)", "Bash(mktemp:*)", "Bash(which:*)", "Bash(file:*)", "Bash(open:*)")
FOLDERS = [str(HOME), "/tmp", "/private/tmp", tempfile.gettempdir()]


def android_binary():
    found = shutil.which("android", path=os.pathsep.join(p for p in os.environ["PATH"].split(os.pathsep) if p != str(SHIM)))
    if not found:
        raise SystemExit("android 명령이 없다 — Android CLI 를 설치한다")
    return found


def android_env(**more):
    sdk = os.environ.get("ANDROID_HOME") or str(Path.home() / "Library/Android/sdk")
    return dict(E.child_env(), ANDROID_USER_HOME=str(HOME), ANDROID_HOME=sdk, **more)


def renderers():
    found = subprocess.run(["pgrep", "-f", f"{HOME}/cli/packs/.*/preview/renderer"], capture_output=True, text=True).stdout
    return sorted(int(p) for p in found.split())


def tree_digest(path):
    try:
        return hashlib.sha256(json.dumps(json.loads(Path(path).read_text()), sort_keys=True).encode()).hexdigest()
    except (OSError, ValueError):
        return None


def build_log(text):
    """Gradle 기록에서 걸린 시간, 실행한 작업 수, 실제로 돈 작업을 뽑는다."""
    took = re.search(r"completed in ([\d.]+)(ms|s)\b", text)
    minutes = re.search(r"completed in (?:(\d+)h )?(\d+)m\b(?: ([\d.]+)s)?", text)
    gradle = None
    if minutes:
        hours, whole, rest = minutes.groups()
        gradle = (int(hours or 0) * 3600 + int(whole) * 60 + float(rest or 0)) * 1000
    elif took:
        gradle = float(took.group(1)) * (1 if took.group(2) == "ms" else 1000)
    tasks = re.search(r"(\d+) actionable tasks?: (.*)", text)
    counts = {name: int(n) for n, name in re.findall(r"(\d+) (executed|up-to-date|from cache)", tasks.group(2))} if tasks else {}
    ran = [m.group(1) for m in re.finditer(r"^> Task (\S+)(?: FROM-CACHE| FAILED)?$", text, re.M)]
    return {"gradleMs": gradle, "executed": counts.get("executed", 0) if tasks else None, "tasks": int(tasks.group(1)) if tasks else None,
            "ran": ran, "ok": "BUILD SUCCESSFUL" in text}


def outputs(text, since):
    """명령이 알려 준 PNG 와 트리의 해시. 이번 호출 전에 만든 파일은 뺀다."""
    images, trees = {}, {}
    named = re.findall(r'"(?:imagePath|componentTreePath)": ("(?:[^"\\]|\\.)*")', text)
    plain = [line.strip() for line in text.splitlines() if re.fullmatch(r"\s*/.*\.(?:png|json)\s*", line)]
    for name in {*map(json.loads, named), *plain}:
        path = Path(name)
        if not path.is_file() or path.stat().st_mtime * 1000 < since - 1000:
            continue
        if name.endswith(".png"):
            images[name] = E.digest(path)
        elif (value := tree_digest(path)):
            trees[name] = value
    return images, trees


def android(args, cwd, env=None):
    before, at = renderers(), E.now_ms()
    done = subprocess.run([android_binary(), *map(str, args)], cwd=cwd, env=env or android_env(), stdin=subprocess.DEVNULL,
                          capture_output=True, text=True)
    finished, after = E.now_ms(), renderers()
    said = done.stdout + "\n" + done.stderr
    log = re.search(r"Build log: (\S+)", said)
    try:
        built = build_log(Path(log.group(1)).read_text(errors="replace")) if log else {}
    except OSError:
        built = {}
    images, trees = outputs(said, at)
    call = {"args": list(map(str, args)), "cwd": str(cwd), "at": at, "done": finished, "code": done.returncode, "images": images, "trees": trees,
            "renderers": [before, after], "reused": "--daemon" in args and bool(set(before) & set(after)), **built}
    return call, done


def shim(args):
    call, done = android(args, os.getcwd())
    sys.stdout.write(done.stdout)
    sys.stderr.write(done.stderr)
    with open(CALLS, "a", encoding="utf-8") as stream:
        stream.write(json.dumps(call, ensure_ascii=False) + "\n")
    raise SystemExit(done.returncode)


def render(cwd, module, fqns, daemon=True, tree=False, image=True):
    with tempfile.TemporaryDirectory(dir=PLACE) as out:
        flags = [*(["--daemon"] if daemon else []), *(["--component-tree"] if tree else []), *([] if image else ["--no-image"])]
        call, done = android(["preview", "render", module, *flags, *(f"--fqn={f}" for f in fqns), "--format=json", f"--output={out}"], cwd)
    call["said"] = (done.stdout + done.stderr)[-1500:] if done.returncode else None
    return call


def release(cwd):
    android(["preview", "release"], cwd)
    end = time.time() + 10
    while renderers() and time.time() < end:
        time.sleep(0.1)
    if renderers():
        raise SystemExit("Android CLI 렌더러가 내려가지 않았다")


def reference(cwd, module, fqns):
    """새 렌더러 프로세스로 지금 소스를 그린 것 — 옛 결과를 가리는 기준이다."""
    call = render(cwd, module, fqns, daemon=False, tree=True)
    if call["code"] or not call["images"]:
        return {"images": [], "trees": [], "said": call["said"]}
    return {"images": sorted(call["images"].values()), "trees": sorted(call["trees"].values())}


def restore(repo, commit):
    git = lambda *a: subprocess.run(["git", *a], cwd=repo, capture_output=True, text=True, check=True).stdout
    git("restore", "--source", commit, "--staged", "--worktree", ".")
    for name in git("ls-files", "--others", "--exclude-standard", "-z").split("\0"):
        if name:
            (Path(repo) / name).unlink()


def android_state():
    if not VERSION.is_file():
        raise SystemExit("측정 자리가 없다 — prepare 를 먼저 돌린다")
    return json.loads(VERSION.read_text())


def pristine():
    restore(COPY, android_state()["copy"])


class Record(E.Record):
    def __init__(self, args):
        super().__init__(args)
        self.write({"type": "android-meta", **(android_state() if VERSION.is_file() else {})})

    def sample(self, layer, tool, condition, kind, number, **raw):
        row = dict(type="sample", layer=layer, tool=tool, condition=condition, kind=kind, n=number, load=os.getloadavg()[0], sleptMs=self.slept(), **raw)
        if layer == "script" and tool == "prevue":
            row["client"] = "sdk-subprocess"
        self.write(row)
        seen = judged(row)
        took = "-" if seen["requestToResult"] is None else f"{seen['requestToResult'] / 1000:.2f}s"
        print(f"  {layer} {tool} {condition} {kind} {number}: {took} {' / '.join(seen['problems'])}", file=sys.stderr)
        return seen


def prepare(args):
    E.prepare(argparse.Namespace(command="prepare", runs=1))
    if COPY.exists():
        shutil.rmtree(COPY)
    HOME.mkdir(parents=True, exist_ok=True)
    subprocess.run(["git", "clone", "-q", str(E.REPO), str(COPY)], check=True)
    installed, done = android(["skills", "add", "android-cli", "--agent=claude-code", f"--project={COPY}"], COPY)
    if installed["code"] or not (COPY / ".claude/skills/android-cli/SKILL.md").is_file():
        raise SystemExit(f"공식 스킬을 설치하지 못했다: {done.stdout[-400:]} {done.stderr[-400:]}")
    git = ["git", "-c", "user.name=prevue", "-c", "user.email=prevue@localhost", "-c", "core.hooksPath=/dev/null"]
    for command in (["add", "-A"], ["commit", "-qm", "android-cli skill"]):
        subprocess.run(git + command, cwd=COPY, check=True)
    commit = subprocess.run(["git", "rev-parse", "HEAD"], cwd=COPY, capture_output=True, text=True, check=True).stdout.strip()
    _, said = android(["--version"], COPY)
    version = said.stdout.strip().splitlines()[-1]
    VERSION.write_text(json.dumps({"android": version, "copy": commit, "skill": E.digest(COPY / ".claude/skills/android-cli/SKILL.md")}))
    SHIM.mkdir(exist_ok=True)
    (SHIM / "android").write_text(f'#!/bin/sh\nexec "{sys.executable}" "{Path(__file__).resolve()}" shim "$@"\n')
    (SHIM / "open").write_text("#!/bin/sh\nexit 0\n")
    for name in ("android", "open"):
        (SHIM / name).chmod(0o755)
    first = reference(COPY, MODULE, [PACKAGE + "TabScreensKt.OrdersScreenPreview"])
    if not first["images"]:
        raise SystemExit(f"Android CLI 가 Pearl 을 그리지 못했다: {first['said']}")
    print("Android CLI", version, file=sys.stderr)


def strings_with(text, label, new=None):
    line = E.SIZE % LABELS[0]
    extra = f'\n    <string name="{new}">{LABELS[1]}</string>' if new else ""
    return E.replaced(text, line, E.SIZE % label + extra)


def screen_with(text, top, broken=False, new=None):
    text = E.with_preview(text, top, broken)
    return E.replaced(text, "R.string.pearl_size)", f"R.string.{new})") if new else text


class Side:
    """한 도구의 복사본에 같은 편집을 넣는다. 상태는 문구와 위 여백이다."""

    def __init__(self, screen, strings):
        self.files = (screen, strings)
        self.texts = (E.base(E.SCREEN), E.base(E.STRINGS))
        self.label, self.top = LABELS[0], 24

    def put(self, broken=False, new=None):
        (screen, strings), (code, values) = self.files, self.texts
        wanted = ((strings, strings_with(values, self.label, new)), (screen, screen_with(code, self.top, broken, new)))
        for path, text in wanted:
            if path.read_text() != text:
                E.save(path, text)
        return E.now_ms()

    def turn(self, kind, number):
        """편집 전 준비가 필요하면 먼저 하고, 잴 저장을 하는 함수를 돌려준다."""
        if kind == "text":
            self.label = LABELS[self.label == LABELS[0]]
        elif kind in ("padding", "recover"):
            self.top = 64 - self.top
        new = f"pearl_size_{number}_{int(time.time())}" if kind == "new-string" else None
        return lambda: self.put(new=new)

    def state(self, kind):
        return (LABELS[1] if kind == "new-string" else self.label, self.top)


def android_sample(record, side, table, condition, kind, number, gap):
    options = CONDITIONS[condition]
    tree = bool(options.get("tree"))
    draw = lambda: render(COPY, MODULE, [FQN], daemon=options["daemon"], tree=tree, image=not tree)
    if kind == "new-string" and side.label != LABELS[0]:
        side.label = LABELS[0]
    if kind == "new-string":
        side.put()
        draw()
    before = table[side.state("now")]
    change = side.turn(kind, number)
    if kind == "recover":
        side.put(broken=True)
        broken = draw()
        if not broken["code"]:
            raise SystemExit("오류 저장이 실패로 끝나지 않았다")
    time.sleep(gap)
    request = E.now_ms()
    saved = change()
    calls = []
    if options.get("list"):
        calls.append(android(["preview", "list", MODULE, "--format=json"], COPY)[0])
    calls.append(draw())
    record.sample("script", "android", condition, kind, number, request=request, save=saved, finished=E.now_ms(), calls=calls,
                  reference=table[side.state(kind)], before=before)
    if kind == "new-string":
        side.put()
        draw()


def answer_images(answer):
    return [value for card in answer.get("cards") or [] if (value := E.digest(card.get("image")))]


def prevue_steps(steps, watch=None):
    calls, answer = [], {}
    for name, arguments in steps:
        at = E.now_ms()
        answer = E.prevue(name, **arguments, watch=watch, check=False)
        calls.append({"args": [name, json.loads(json.dumps(arguments, default=os.fspath))], "at": at, "done": E.now_ms(),
                      "code": answer.get("exitCode", 1), "outcome": answer.get("outcome"),
                      "images": {str(i): v for i, v in enumerate(answer_images(answer))}, "trees": {}})
        if answer.get("exitCode", 1):
            break
    return calls


def prevue_start(path, resources):
    return [("warmup", {"file": path, **({"resourcesFrom": resources} if resources else {})}), ("show", {"target": path})]


def prevue_fresh(watch, path, resources):
    """빌드 설정을 다시 읽고 새로 띄운 서버로 지금 소스를 그린 것. 서버만 다시 띄우면 꺼진 동안 바뀐 문자열 값이 빠진다."""
    E.prevue("stop", project=E.REPO, check=False)
    calls = prevue_steps(prevue_start(path, resources), watch)
    images = sorted(calls[-1]["images"].values())
    if calls[-1]["code"] or not images:
        raise SystemExit(f"기준 그림을 만들지 못했다: {path} {calls[-1]['outcome']}")
    return {"images": images, "trees": []}


def prevue_references(watch, side):
    table = {}
    for side.label in LABELS:
        for side.top in (24, 40):
            side.put()
            table[side.label, side.top] = prevue_fresh(watch, E.SCREEN, ":app")
    if len({v["images"][0] for v in table.values()}) != 4:
        raise SystemExit("편집이 그림을 바꾸지 않는다")
    side.label, side.top = LABELS[0], 24
    side.put()
    if prevue_fresh(watch, E.SCREEN, ":app") != table[side.label, side.top]:
        raise SystemExit("같은 소스를 다시 그린 그림이 다르다")
    return table


def prevue_sample(record, watch, side, table, kind, number, gap):
    if kind == "new-string":
        side.label = LABELS[0]
        side.put()
        E.prevue("wait", files=[E.STRINGS, E.SCREEN], watch=watch, check=False)
    E.settled(watch, E.SCREEN)
    before = table[side.state("now")]
    change = side.turn(kind, number)
    if kind == "recover":
        side.put(broken=True)
        if E.prevue("wait", files=[E.SCREEN], watch=watch, check=False).get("outcome") != "CompileFailed":
            raise SystemExit("오류 저장이 실패로 끝나지 않았다")
    time.sleep(gap)
    request = E.now_ms()
    saved = change()
    edited = {"text": [E.STRINGS], "new-string": [E.STRINGS, E.SCREEN]}.get(kind, [E.SCREEN])
    calls = prevue_steps([("wait", {"files": edited})], watch)
    if kind == "new-string" and calls[-1]["code"]:
        calls += prevue_steps(prevue_start(E.SCREEN, ":app"), watch)
    finished = E.now_ms()
    if calls[-1]["code"]:
        time.sleep(1)
        E.prevue("wait", files=edited, watch=watch, check=False)
    prevue_record(record, watch, kind, number, request, saved, finished, calls, table[side.state(kind)], before)


def prevue_record(record, watch, kind, number, request, saved, finished, calls, fresh, before):
    cards = E.settled(watch, E.SCREEN)
    E.until_shown(watch, cards, request)
    seen = watch.since(request)
    shown = [E.shown_at(watch.shown, watch.shas, c, request) for c in cards if c["sha"]]
    record.sample("script", "prevue", "server", kind, number, request=request, save=saved, finished=finished, calls=calls,
                  reference=fresh, before=before, settled=E.shas(cards),
                  shown=max(shown) if shown and all(shown) else None, log=[e["text"] for e in seen["log"]])


def open_prevue(watch, side):
    side.put()
    E.prevue("show", target=E.SCREEN, watch=watch)
    E.settled(watch, E.SCREEN)
    if not watch.shown:
        watch.go(f"http://127.0.0.1:{watch.port}/")
        time.sleep(2)


def cold(record, watch, tables, number, gap):
    empty = {"images": [], "trees": []}
    side = Side(E.SCREEN, E.STRINGS)
    side.top = 40 if number % 2 else 24
    E.stop(watch)
    E.pristine()
    time.sleep(gap)
    request = E.now_ms()
    saved = side.put()
    calls = prevue_steps([("show", {"target": E.SCREEN})], watch)
    prevue_record(record, watch, "cold", number, request, saved, E.now_ms(), calls, tables[0][side.state("cold")], empty)
    E.stop(watch)
    side = Side(SCREEN, STRINGS)
    side.top = 40 if number % 2 else 24
    pristine()
    render(COPY, MODULE, [PACKAGE + "TabScreensKt.OrdersScreenPreview"])
    release(COPY)
    time.sleep(gap)
    request = E.now_ms()
    saved = side.put()
    call = render(COPY, MODULE, [FQN])
    finished = E.now_ms()
    record.sample("script", "android", "daemon", "cold", number, request=request, save=saved, finished=finished, calls=[call],
                  reference=tables[1][side.state("cold")], before=empty)


def references(side):
    table = {}
    for side.label in LABELS:
        for side.top in (24, 40):
            side.put()
            table[side.label, side.top] = found = reference(COPY, MODULE, [FQN])
            if not found["images"] or not found["trees"]:
                raise SystemExit(f"기준 그림을 만들지 못했다: {found.get('said')}")
    if len({v["images"][0] for v in table.values()}) != 4 or len({v["trees"][0] for v in table.values()}) != 4:
        raise SystemExit("편집이 그림이나 트리를 바꾸지 않는다")
    side.label, side.top = LABELS[0], 24
    side.put()
    return table


def script(args):
    record = Record(args)
    watch = E.Watch()
    kinds = args.only.split(",") if args.only else ["cold", *EDITS]
    conditions = list(CONDITIONS)
    try:
        E.pristine()
        pristine()
        mine, theirs = Side(E.SCREEN, E.STRINGS), Side(SCREEN, STRINGS)
        fresh, table = prevue_references(watch, mine), references(theirs)
        record.write({"type": "references", "prevue": {f"{k}": v for k, v in fresh.items()}, "android": {f"{k}": v for k, v in table.items()}})
        for number in range(1, args.runs + 1 if "cold" in kinds else 1):
            cold(record, watch, (fresh, table), number, args.gap)
        render(COPY, MODULE, [FQN])
        open_prevue(watch, mine)
        for group in (("text", "padding", "recover"), ("new-string",)):
            for number in range(args.runs + 1):
                for kind in [k for k in group if k in kinds]:
                    turns = [lambda: prevue_sample(record, watch, mine, fresh, kind, number, args.gap)]
                    shift = number % len(conditions)
                    for condition in conditions[shift:] + conditions[:shift]:
                        turns.append(lambda condition=condition: android_sample(record, theirs, table, condition, kind, number, args.gap))
                    for run in turns if number % 2 else turns[::-1]:
                        run()
    finally:
        E.stop(watch)
        E.pristine()
        pristine()
        release(COPY)
        watch.close()
    report([record.path])


def result_text(block):
    content = block.get("content")
    return content if isinstance(content, str) else "\n".join(b.get("text", "") for b in content or [] if b.get("type") == "text")


def detailed_calls(events, pictures):
    """도구 호출에 입력과, 응답에 트리 내용이 실렸는지를 더한다."""
    uses, results = [], {}
    for _, event in events:
        for block in E.blocks_of(event):
            if block.get("type") == "tool_use":
                uses.append(block)
            elif block.get("type") == "tool_result":
                results[block.get("tool_use_id")] = result_text(block)
    calls = E.calls_of(events, pictures)
    for call, use in zip(calls, uses):
        call["input"] = json.dumps(use.get("input", {}), ensure_ascii=False)[:1500]
        call["tree"] = not call.get("failed") and reads_tree(call["name"], call["input"], results.get(use["id"], ""))
    return calls


def reads_tree(name, given, said):
    if name not in ("Bash", "Read", "Grep") or not said.strip():
        return False
    if any(mark in said for mark in TREE_MARKS):
        return True
    paths = all(re.fullmatch(r'"?/.*\.(?:png|json)"?,?', line.strip()) for line in said.strip().splitlines())
    if name != "Bash" or paths or '"componentTreePath"' in said or '"imagePath"' in said:
        return False
    outside = re.sub(r"(?:--(?:format|output)|-o)[= ]\S+", "", given)
    return ".json" in outside and bool(re.search(r"\b(?:jq|cat|grep|rg|head|tail|sed)\b", outside))


def read_trees(call, commands, since):
    """호출이 읽은 트리의 해시. 입력에 파일이 보이면 그 파일, 아니면 바로 앞에 그린 것이다. 저장 전에 그린 것은 뺀다."""
    drawn = [c for c in commands if c["trees"] and c["done"] <= call["done"]]
    named = [(c, value) for c in drawn for path, value in c["trees"].items() if str(path) in (call.get("input") or "")]
    return {value for c, value in named or [(c, v) for c in drawn[-1:] for v in c["trees"].values()] if c["done"] >= since}


def evidence(row):
    """새 결과를 처음 받은 때와 그것이 그림인지 트리인지."""
    since = row["save"] or row["request"]
    images, trees = set(row["reference"]["images"]), set(row["reference"]["trees"])
    found, old = [], False
    if row["layer"] == "script":
        last = row["calls"][-1]
        if last["code"] == 0:
            got = {"image": (set(last["images"].values()), images), "tree": (set(last["trees"].values()), trees)}
            found = [(last["done"], kind) for kind, (given, fresh) in got.items() if given and given <= fresh]
            old = not found
        return found, old
    for call in row["calls"]:
        if call.get("done") is None or call["done"] < since:
            continue
        if call.get("imageShas"):
            fresh = bool(images & set(call["imageShas"]))
            old = old or not fresh
            found += [(call["done"], "image")] if fresh else []
        if call.get("tree"):
            fresh = bool(trees & read_trees(call, row["commands"], since))
            old = old or not fresh
            found += [(call["done"], "tree")] if fresh else []
    return found, old


def judged(row):
    found, old = evidence(row)
    at, how = min(found) if found else (None, None)
    problems = []
    if not row["reference"]["images"]:
        problems.append("렌더 실패")
    if at is None:
        problems.append("옛 결과를 받음" if old else "새 결과를 못 받음")
    if row["kind"] in (*E.EDITS, *EDITS) and row["save"] is None:
        problems.append("저장 없음")
    if row["reference"]["images"] and row["reference"]["images"] == row["before"]["images"]:
        problems.append("그림이 안 바뀜")
    if row.get("error"):
        problems.append(row["error"])
    if row.get("sleptMs", 0) > 1000:
        problems.append("재는 동안 잠듦")
    commands = row.get("commands") or row["calls"]
    gradle = [c["gradleMs"] for c in commands if c.get("gradleMs") is not None]
    since = lambda start, end: None if problems or start is None or end is None else end - start
    return {"requestToResult": since(row["request"], at), "saveToResult": since(row["save"], at), "requestToSave": since(row["request"], row["save"]),
            "requestToDone": since(row["request"], row["finished"]), "saveToShown": since(row["save"], row.get("shown")), "evidence": how,
            "kinds": sorted({kind for _, kind in found}), "problems": problems, "gradle": sum(gradle) if gradle else None,
            "executed": sum(c.get("executed") or 0 for c in commands) if gradle else None,
            "reused": [c["reused"] for c in commands if "reused" in c and "render" in c["args"]]}


def prevue_row(row):
    """edit_latency 의 에이전트 요청을 같은 판정에 넣는다."""
    turn = row["raw"]
    saves = [s["at"] for s in turn["saves"]]
    cards = [c for c in turn["cards"] if c.get("ok") and c.get("sha")]
    return dict(type="sample", layer="agent", tool="prevue", condition="server", kind=row["kind"], n=row["n"], load=row["load"],
                request=turn["request"], save=max(saves, default=None), finished=turn.get("finished"), calls=turn.get("calls", []), commands=[],
                reference={"images": [v for c in cards for v in (c["sha"], c.get("thumbSha")) if v], "trees": []},
                before={"images": [], "trees": []} if turn.get("before") != [c["sha"] for c in turn["cards"]]
                else {"images": [v for c in cards for v in (c["sha"], c.get("thumbSha")) if v], "trees": []},
                sleptMs=row.get("sleptMs", 0), shown=row["at"]["shown"], cost=turn.get("cost"),
                error=turn.get("error") or ("렌더 실패" if len(cards) != len(turn["cards"]) else None))


def android_calls(since):
    if not CALLS.is_file():
        return []
    return [c for line in CALLS.read_text().splitlines() if (c := json.loads(line))["at"] >= since]


def last_save(root, since):
    times = []
    for top, folders, files in os.walk(root):
        folders[:] = [f for f in folders if f != "build" and not f.startswith(".")]
        times += [stamp for f in files if f.endswith((".kt", ".kts", ".xml", ".toml", ".properties")) and (stamp := Path(top, f).stat().st_mtime * 1000) >= since]
    return max(times, default=None)


def previews_in(path):
    names = re.findall(r"@Preview[^\n]*(?:\n(?!fun |private fun |internal fun )[^\n]*)*\n(?:private |internal )?fun (\w+)", path.read_text())
    return [PACKAGE + path.stem + "Kt." + name for name in dict.fromkeys(names)]


def android_talk(args, record, number, name, kinds, target, before=None):
    trace = record.path.with_suffix("") / f"{number}-android-{name}.jsonl"
    env = android_env()
    env["PATH"] = f"{SHIM}:{env['PATH']}"
    agent = E.Agent(args.model, trace, env, cwd=COPY, tools=TOOLS, options=["--add-dir", *FOLDERS])
    cost = 0
    before = before or {"images": [], "trees": []}
    try:
        time.sleep(5)
        for turn, kind in enumerate(kinds):
            start, events = agent.ask(E.PROMPTS[kind].replace(str(E.REPO), str(COPY)))
            calls = detailed_calls(events, agent.pictures)
            result = next((e for _, e in events if e.get("type") == "result"), None)
            finished = next((at for at, e in events if e.get("type") == "result"), None)
            commands, save = android_calls(start), last_save(COPY, start)
            fqns = previews_in(target) if target == SCREEN else [E.OPENED_FQN]
            found = reference(COPY, MODULE, fqns) if fqns else {"images": [], "trees": []}
            init = next((e for _, e in events if e.get("type") == "system" and e.get("subtype") == "init"), {})
            record.sample("agent", "android", "agent", kind, number, request=start, save=save, finished=finished, calls=calls, commands=commands,
                          reference=found, before=before, cost=(result or {}).get("total_cost_usd"),
                          denied=[d.get("tool_input") for d in (result or {}).get("permission_denials") or []],
                          error="에이전트 실패" if result is None or result.get("is_error") else None,
                          init={k: init.get(k) for k in ("model", "claude_code_version", "skills", "mcp_servers")} if init else None)
            before, cost = found, max(cost, (result or {}).get("total_cost_usd") or 0)
            if finished is None:
                for skipped in kinds[turn + 1:]:
                    record.sample("agent", "android", "agent", skipped, number, request=E.now_ms(), save=None, finished=None, calls=[], commands=[],
                                  reference={"images": [], "trees": []}, before={"images": [], "trees": []}, error="앞 요청이 끝나지 않아 건너뜀")
                break
        return cost
    finally:
        agent.close()


def android_lap(args, record, number):
    pristine()
    render(COPY, MODULE, [PACKAGE + "TabScreensKt.OrdersScreenPreview"])
    release(COPY)
    cost = android_talk(args, record, number, "edit", ["create", "text", "padding"], SCREEN)
    cost += android_talk(args, record, number, "open", ["open"], TABS)
    pristine()
    side = Side(SCREEN, STRINGS)
    side.put()
    before = reference(COPY, MODULE, [FQN])
    render(COPY, MODULE, [FQN])
    side.top = 40
    side.put(broken=True)
    if not render(COPY, MODULE, [FQN])["code"]:
        raise SystemExit("오류 저장이 실패로 끝나지 않았다")
    time.sleep(1)
    cost += android_talk(args, record, number, "recover", ["recover"], SCREEN, before)
    record.write({"type": "cost", "tool": "android", "n": number, "usd": cost})
    return cost


def agent(args):
    record = Record(args)
    watch = E.Watch()
    record.path.with_suffix("").mkdir()
    laps = {"prevue": lambda n: E.lap(watch, args, record, n), "android": lambda n: android_lap(args, record, n)}
    try:
        for number in range(args.start, args.start + args.rounds):
            for tool in args.tools.split(",") if number % 2 else args.tools.split(",")[::-1]:
                cost = laps[tool](number)
                print(f"바퀴 {number} {tool}: ${cost:.2f}", file=sys.stderr)
                if cost > args.max_round_usd:
                    print(f"한 바퀴가 ${args.max_round_usd} 를 넘었다 — 멈춘다", file=sys.stderr)
                    return
    finally:
        E.stop(watch)
        E.pristine()
        pristine()
        release(COPY)
        watch.close()
        report([record.path])


class Borrowed:
    """남의 파일 하나를 고쳤다 되돌린다. 원본은 바이트로 따로 남기고, 내가 쓴 글이 아니면 덮지 않는다."""

    def __init__(self, path):
        self.path, self.origin = path, path.read_bytes()
        self.last = self.origin
        PLACE.mkdir(parents=True, exist_ok=True)
        self.backup = PLACE / f"backup-{int(time.time())}-{path.name}"
        self.backup.write_bytes(self.origin)

    def put(self, data):
        if self.path.read_bytes() != self.last:
            raise SystemExit(f"재는 동안 {self.path} 가 바뀌어 덮지 않고 멈춘다. 원본: {self.backup}")
        self.path.write_bytes(data)
        self.last = data
        return E.now_ms()

    def give_back(self):
        """되돌렸으면 True. 남이 고친 글이면 그대로 두고 False."""
        try:
            self.put(self.origin)
        except SystemExit:
            return False
        return True


def edited(origin, edits):
    found = {}
    for name, (old, new) in edits.items():
        old, new = old.encode(), new.encode()
        if origin.count(old) != 1:
            raise SystemExit(f"{name}: 한 번만 있어야 한다: {old!r} ({origin.count(old)})")
        found[name] = [origin, origin.replace(old, new)]
    return found


def target(args):
    spec = json.loads(Path(args.spec).read_text())
    repo = Path(spec["repo"]).resolve()
    path, module, fqn = repo / spec["file"], spec["module"], spec["fqn"]
    E.REPO = repo
    if "prevue" in args.tools and E.prevue("status", project=repo, check=False).get("exitCode") != 3:
        raise SystemExit("이 저장소의 Prevue 서버가 이미 떠 있다 — 남의 서버와 섞이지 않게 멈춘다")
    signal.signal(signal.SIGTERM, lambda *_: sys.exit(143))
    file = Borrowed(path)
    edits = edited(file.origin, spec["edits"])
    record = Record(args)
    record.write({"type": "target", "module": module, "fqn": fqn, "edits": spec["edits"], "backup": str(file.backup)})
    print("원본", file.backup, file=sys.stderr)
    sides = {"android": lambda: target_android(args, record, repo, module, fqn, file, edits),
             "prevue": lambda: target_prevue(args, record, path, spec.get("resourcesFrom"), file, edits)}
    try:
        for tool in args.tools.split(","):
            sides[tool]()
            file.put(file.origin)
    finally:
        kept = file.give_back()
        E.prevue("stop", project=repo, check=False)
        release(repo)
        report([record.path])
        if not kept:
            print(f"재는 동안 {path} 가 바뀌어 되돌리지 않았다. 원본: {file.backup}", file=sys.stderr)


def target_table(file, edits, draw):
    table = {}
    for name, texts in edits.items():
        for at, text in enumerate(texts):
            file.put(text)
            table[name, at] = draw()
        if not all(table[name, at]["images"] for at in (0, 1)) or table[name, 0]["images"] == table[name, 1]["images"]:
            raise SystemExit(f"{name}: 편집 전후의 기준 그림이 없거나 같다: {[table[name, at].get('said') for at in (0, 1)]}")
        file.put(texts[0])
    return table


def target_turns(args, edits):
    return [(number, name, texts[at], at) for number in range(args.runs + 1) for name, texts in edits.items() for at in (1, 0)]


def target_android(args, record, repo, module, fqn, file, edits):
    first = render(repo, module, [fqn])
    record.write({"type": "target-first", "tool": "android", "call": first})
    print(f"첫 빌드 {(first['done'] - first['at']) / 1000:.0f}s 코드 {first['code']} {first['said'] or ''}", file=sys.stderr)
    if first["code"]:
        return
    table = target_table(file, edits, lambda: reference(repo, module, [fqn]))
    render(repo, module, [fqn])
    for number, name, text, at in target_turns(args, edits):
        time.sleep(args.gap)
        record.clock = time.time(), time.monotonic()
        request = E.now_ms()
        saved = file.put(text)
        call = render(repo, module, [fqn])
        if at:
            record.sample("script", "android", "daemon", name, number, request=request, save=saved, finished=E.now_ms(), calls=[call],
                          reference=table[name, 1], before=table[name, 0])
    release(repo)


def target_prevue(args, record, path, resources, file, edits):
    first = prevue_steps(prevue_start(path, resources))
    record.write({"type": "target-first", "tool": "prevue", "calls": first})
    print("첫 준비", [(c["outcome"], round((c["done"] - c["at"]) / 1000)) for c in first], file=sys.stderr)
    if first[-1]["code"]:
        return
    if len(first[-1]["images"]) != 1:
        raise SystemExit(f"Prevue 가 카드 {len(first[-1]['images'])}장을 그린다 — 프리뷰가 하나인 파일로 잰다")
    table = target_table(file, edits, lambda: prevue_fresh(None, path, resources))
    for number, name, text, at in target_turns(args, edits):
        time.sleep(args.gap)
        record.clock = time.time(), time.monotonic()
        request = E.now_ms()
        saved = file.put(text)
        call = prevue_steps([("wait", {"files": [path]})])[0]
        if at:
            record.sample("script", "prevue", "server", name, number, request=request, save=saved, finished=E.now_ms(), calls=[call],
                          reference=table[name, 1], before=table[name, 0])


def spread(values):
    values = [v for v in values if v is not None]
    return f"{statistics.median(values) / 1000:.2f} / {E.p90(values) / 1000:.2f} / {max(values) / 1000:.2f} ({len(values)})" if values else "-"


def middle(values, scale=1):
    values = [v for v in values if v is not None]
    return f"{statistics.median(values) / scale:.4g}" if values else "-"


def grouped(rows):
    groups = {}
    for row in rows:
        if not (row["layer"] == "script" and row["n"] == 0):
            groups.setdefault((E.layer_name(row), row["kind"], row["tool"], row["condition"]), []).append((row, judged(row)))
    return dict(sorted(groups.items()))


def load(paths):
    found = [json.loads(line) for path in paths for line in open(path, encoding="utf-8")]
    return found, [r if r["type"] == "sample" else prevue_row(r) for r in found if r["type"] in ("sample", "turn")]


def report(paths):
    found, rows = load(paths)
    for row in found:
        if row["type"] in ("meta", "android-meta"):
            print("조건", json.dumps({k: row[k] for k in ("commit", "product", "productSame", "renderer", "args", "machine", "load", "android", "skill") if k in row},
                                   ensure_ascii=False))
    groups = grouped(rows)
    print("\n초, 중앙값 / p90 / 최댓값 (표본). 문제가 난 표본은 시간에서 뺀다\n")
    print("| 층 | 종류 | 도구 | 조건 | 표본 | 문제 | 저장→새 결과 | 요청→새 결과 | 저장→브라우저 표시 | Gradle | 실행한 작업 | 렌더러 재사용 |")
    print("|" + "---|" * 12)
    for (layer, kind, tool, condition), group in groups.items():
        seen = [j for _, j in group]
        reused = [r for j in seen for r in j["reused"]]
        good = [j for j in seen if not j["problems"]]
        shown = "해당 없음" if tool == "android" else spread(j["saveToShown"] for j in seen)
        print(f"| {layer} | {kind} | {tool} | {condition} | {len(seen)} | {len(seen) - len(good)} | {spread(j['saveToResult'] for j in seen)} | "
              f"{spread(j['requestToResult'] for j in seen)} | {shown} | {middle([j['gradle'] for j in good], 1000)} | {middle([j['executed'] for j in good])} | "
              f"{f'{sum(reused)}/{len(reused)}' if reused else '-'} |")
    agents = {k: v for k, v in groups.items() if k[0] == "agent"}
    if agents:
        print("\n| 종류 | 도구 | 요청→저장 | 요청→답 끝 | 호출 | 실패한 호출 | 거부 | 첫 확인 그림 / 트리 | 트리를 읽은 요청 |\n|" + "---|" * 9)
        for (_, kind, tool, _), group in agents.items():
            seen = [j for _, j in group]
            print(f"| {kind} | {tool} | {spread(j['requestToSave'] for j in seen)} | {spread(j['requestToDone'] for j in seen)} | "
                  f"{middle([len(r['calls']) for r, _ in group])} | {sum(bool(c.get('failed')) for r, _ in group for c in r['calls'])} | "
                  f"{sum(len(r.get('denied') or []) for r, _ in group)} | {sum(j['evidence'] == 'image' for j in seen)} / {sum(j['evidence'] == 'tree' for j in seen)} | "
                  f"{sum(any(c.get('tree') for c in r['calls']) for r, _ in group)} |")
        print("\n부른 순서(요청마다)")
        for (_, kind, tool, _), group in agents.items():
            for row, _ in group:
                print(f"- {kind} {tool} {row['n']}: {' → '.join(named(c) for c in row['calls'])}")
    for group in groups.values():
        for row, seen in group:
            if seen["problems"]:
                print(f"문제 {row['layer']} {row['tool']} {row['condition']} {row['kind']} {row['n']}: {' / '.join(seen['problems'])}")
    costs = {}
    for row in found:
        if row["type"] == "cost":
            costs.setdefault(row.get("tool", "prevue"), []).append(row["usd"])
    for tool, values in costs.items():
        print(f"모델 비용 {tool} ${sum(values):.2f} · 바퀴 중앙값 ${statistics.median(values):.2f}")


def named(call):
    if call["name"].startswith(E.MCP):
        return call["name"][len(E.MCP):]
    given = call.get("input") or ""
    if call["name"] == "Bash" and (found := re.search(r"\bandroid (?:(?:preview|docs|studio) [\w-]+|help|describe|build|(?=--help))", given)):
        flags = [f for f in ("--daemon", "--component-tree", "--no-image", "--help") if f in given]
        return " ".join([found.group().strip(), *flags])
    if call["name"] == "Read" and given.rstrip('"}').split('"')[-1].endswith(".png"):
        return "Read(png)"
    return call["name"]


def main():
    if sys.argv[1:2] == ["shim"]:
        return shim(sys.argv[2:])
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = parser.add_subparsers(dest="command", required=True)
    sub.add_parser("prepare")
    p = sub.add_parser("script")
    p.add_argument("--runs", type=int, default=30)
    p.add_argument("--only")
    p.add_argument("--gap", type=float, default=1.5)
    p = sub.add_parser("agent")
    p.add_argument("--rounds", type=int, default=10)
    p.add_argument("--start", type=int, default=1)
    p.add_argument("--model", default="opus")
    p.add_argument("--tools", default="prevue,android")
    p.add_argument("--max-round-usd", type=float, default=2.0)
    p = sub.add_parser("target")
    p.add_argument("spec")
    p.add_argument("--runs", type=int, default=10)
    p.add_argument("--gap", type=float, default=1.5)
    p.add_argument("--tools", default="android,prevue")
    p = sub.add_parser("report")
    p.add_argument("records", nargs="+")
    args = parser.parse_args()
    if args.command == "report":
        return report(args.records)
    {"prepare": prepare, "script": script, "agent": agent, "target": target}[args.command](args)


if __name__ == "__main__":
    main()
