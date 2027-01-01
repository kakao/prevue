"""스킬 평가 실행기들이 함께 쓰는 케이스 읽기 · 채점 · 보고."""

import concurrent.futures as cf
import json
import os
import re
import shutil
import struct
import subprocess
import sys
import tempfile
import traceback
import zlib

from pathlib import Path

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))

SRC = Path(ROOT) / "src"


def copy_python_client(output):
    output = Path(output)
    runtime = output / "runtime"
    (output / "bin").mkdir(parents=True, exist_ok=True)
    entry = output / "bin/prevue-mcp"
    entry.write_text('#!/bin/sh\nexec python3 "$(dirname "$0")/../runtime/mcp/prevue_mcp.py"\n')
    entry.chmod(0o755)
    for folder in ("clients/agent", "mcp", "launcher"):
        dest = runtime / folder
        dest.mkdir(parents=True, exist_ok=True)
        for script in (SRC / folder).glob("*.py"):
            shutil.copy2(script, dest / script.name)
    shutil.copytree(SRC / "mcp/help", runtime / "help", dirs_exist_ok=True)
    (runtime / "contract").mkdir()
    shutil.copy2(SRC / "contract/commands.json", runtime / "contract")


def install_fake(plugin):
    agent = os.path.join(plugin, "runtime", "clients", "agent")
    os.replace(os.path.join(agent, "commands.py"), os.path.join(agent, "real_commands.py"))
    shutil.copy(os.path.join(ROOT, "tests", "evals", "fake_commands.py"), os.path.join(agent, "commands.py"))


def bake_eval_client(source, output, manifest):
    copy_python_client(output)
    install_fake(output)
    generator = os.path.join(source, "tools/gen-agents.sh")
    help_source = os.path.join(source, "src/mcp/help")
    if os.path.isfile(generator) and os.path.isdir(help_source):
        subprocess.run(["sh", generator, "--product", os.path.abspath(os.path.join(output, "skills"))], check=True)
        if os.path.realpath(source) != os.path.realpath(ROOT):
            helps = os.path.join(output, "runtime", "help")
            shutil.rmtree(helps)
            shutil.copytree(help_source, helps)
        return
    shutil.rmtree(os.path.join(output, "runtime", "help"))
    product = os.path.join(source, "plugin") if os.path.isdir(os.path.join(source, "plugin")) else source
    with tempfile.TemporaryDirectory() as scratch:
        if os.path.isfile(os.path.join(source, "tools/bake-client.py")):
            subprocess.run([sys.executable, os.path.join(source, "tools/bake-client.py"), scratch], check=True)
            product = scratch
        with open(manifest, encoding="utf-8") as f:
            skills = json.load(f)["skills"]
        for folder in skills if isinstance(skills, list) else [skills]:
            folder = os.path.normpath(folder)
            shutil.copytree(os.path.join(product, folder), os.path.join(output, folder))
        helps = next(os.path.join(product, folder, "help") for folder in ("runtime", "cli", "bin")
                     if os.path.isdir(os.path.join(product, folder, "help")))
        shutil.copytree(helps, os.path.join(output, "runtime", "help"))


CASES = os.path.join(ROOT, "tests", "evals", "cases")


def png(path, w=412, h=915):
    raw = b"".join(b"\x00" + b"\xee\xee\xee" * w for _ in range(h))
    chunk = lambda t, d: struct.pack(">I", len(d)) + t + d + struct.pack(">I", zlib.crc32(t + d) & 0xffffffff)
    with open(path, "wb") as f:
        f.write(b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", struct.pack(">IIBBBBB", w, h, 8, 2, 0, 0, 0))
                + chunk(b"IDAT", zlib.compress(raw)) + chunk(b"IEND", b""))


DEVICES = {"phone": (1080, 2400), "tablet": (2560, 1600)}


def fixtures(d):
    png(os.path.join(d, "card.png"))
    width = int(os.environ.get("PREVUE_EVAL_THUMB") or 480)
    for name, (w, h) in DEVICES.items():
        png(os.path.join(d, name + ".png"), w, h)
        png(os.path.join(d, name + ".thumb.png"), width, max(1, round(h * width / w)))


# ── 케이스 · 채점기 읽기 ──────────────────────────────────────────────────────
# PyYAML 없이(macOS 기본 python3) 이 저장소의 케이스가 쓰는 모양만 읽는다: 스칼라 · [목록] · { 맵 } · 한 겹 들여쓴 맵.

def _scalar(v):
    v = v.strip()
    if len(v) >= 2 and v[0] == v[-1] and v[0] in "'\"":
        return v[1:-1]
    if v.startswith("[") and v.endswith("]"):
        return [_scalar(x) for x in re.findall(r"""'[^']*'|"[^"]*"|[^,\s][^,]*""", v[1:-1]) if x.strip()]
    if v.startswith("{") and v.endswith("}"):
        out = {}
        for k, x in re.findall(r"""(\w+)\s*:\s*('[^']*'|"[^"]*"|[^,}]+)""", v[1:-1]):
            out[k] = _scalar(x)
        return out
    if re.fullmatch(r"-?\d+", v):
        return int(v)
    return v


def front(text):
    """(머리 맵, 본문). --- 로 감싼 머리가 없으면 ({}, text)."""
    m = re.match(r"^---\n(.*?)\n---\n?(.*)$", text, re.S)
    if not m:
        return {}, text
    head, body, key = {}, m.group(2), None
    for line in m.group(1).splitlines():
        if not line.strip() or line.lstrip().startswith("#"):
            continue
        if line.startswith((" ", "\t")) and key is not None:
            k, _, v = line.strip().partition(":")
            if not isinstance(head.get(key), dict):
                head[key] = {}
            head[key][k.strip()] = _scalar(v)
            continue
        k, _, v = line.partition(":")
        key = k.strip()
        head[key] = _scalar(v) if v.strip() else {}
    return head, body


def case_names(case_dirs):
    return sorted(n for base in case_dirs if os.path.isdir(base)
                  for n in os.listdir(base) if os.path.isdir(os.path.join(base, n)))


def load_case(name, case_dirs):
    d = next((os.path.join(b, name) for b in case_dirs if os.path.isdir(os.path.join(b, name))), None)
    if d is None:
        raise SystemExit("케이스가 없다: %s" % name)
    with open(os.path.join(d, "prompt.md"), encoding="utf-8") as f:
        head, prompt = front(f.read())
    graders = []
    gdir = os.path.join(d, "graders")
    paths = [os.path.join(gdir, g) for g in sorted(os.listdir(gdir))]
    for path in paths + [NO_SHELL]:
        g = os.path.basename(path)
        with open(path, encoding="utf-8") as f:
            gh, gb = front(f.read())
        gh["name"], gh["body"] = g[:-3], gb.strip()
        graders.append(gh)
    return {"name": name, "dir": d, "head": head, "prompt": prompt.strip(), "graders": graders}


CALLS_LOG = ".prevue-calls.log"
NO_SHELL = os.path.join(ROOT, "tests", "evals", "no-shell.md")


def batches(cases):
    for connected in (True, False):
        group = [case for case in cases if (case["name"] != "disconnected") == connected]
        if group:
            yield connected, group


def mcp_event(server, tool, arguments, output=""):
    out = output if isinstance(output, str) else json.dumps(output, ensure_ascii=False)
    return {"tool": "Mcp", "input": "%s/%s %s" % (server, tool, json.dumps(arguments or {}, ensure_ascii=False)),
            "output": (out or "")[:4000]}


# ── 채점 ─────────────────────────────────────────────────────────────────────

def _hits(trace, tool, match):
    rx = re.compile(match) if match else None
    return [k for k, e in enumerate(trace["events"]) if e["tool"] == tool and (rx is None or rx.search(e["input"]))]


def _applies(g, trace):
    """when · unless: { target: <trace 키>, pattern: <정규식> } — 그 갈래에서만 매기는 채점기(예: 자동 리뷰가 설정 쓰기를 거부한 회차)."""
    for key, want in (("when", True), ("unless", False)):
        c = g.get(key)
        if isinstance(c, dict) and bool(re.search(str(c.get("pattern", "")), trace.get(c.get("target", "last_message"), "") or "", re.M)) != want:
            return False
    return True


def grade(g, trace, judge):
    """judge(g, trace) 가 llm 채점기를 맡는다 — 실행기마다 자기 에이전트로 판정한다."""
    if not _applies(g, trace):
        return {"grader": g["name"], "pass": True, "why": "해당 없음(when/unless)"}
    t = g.get("type")
    if t == "tool_used":
        n = len(_hits(trace, g.get("tool"), g.get("input_match")))
        lo, hi = g.get("min", 1), g.get("max")
        ok = n >= lo and (hi is None or n <= hi)
        return {"grader": g["name"], "pass": ok, "why": "%d회" % n}
    if t == "tool_order":
        b, a = g.get("before") or {}, g.get("after") or {}
        hb, ha = _hits(trace, b.get("tool"), b.get("input_match")), _hits(trace, a.get("tool"), a.get("input_match"))
        ok = bool(hb) and bool(ha) and min(hb) < max(ha)
        return {"grader": g["name"], "pass": ok, "why": "before %s · after %s" % (hb[:3], ha[:3])}
    if t == "regex":
        # match: contains(기본) · not_contains · count:N — claude plugin eval 과 같은 이름
        target = g.get("target", "last_message")
        if isinstance(target, dict) and target.get("path") != CALLS_LOG:
            path = os.path.join(trace.get("workspace") or "", str(target.get("path")))
            if not trace.get("workspace") or not os.path.isfile(path):
                return {"grader": g["name"], "pass": False, "why": "모르는 파일 채점 %s" % target.get("path")}
            with open(path, encoding="utf-8") as f:
                text = f.read()
        elif isinstance(target, dict):
            text = trace.get("prevue_log", "")
        else:
            text = trace.get(target, "") if target in ("last_message", "prevue_log") else json.dumps(trace["events"], ensure_ascii=False)
        found = re.findall(g.get("pattern", ""), text, re.M)   # ^ · $ 는 줄 단위(호출 기록 · 설정 파일)
        how = str(g.get("match", "contains"))
        if how == "not_contains":
            ok = not found
        elif how.startswith("count:"):
            ok = len(found) == int(how.split(":", 1)[1])
        else:
            ok = bool(found)
        return {"grader": g["name"], "pass": ok, "why": "%s %d건" % (how, len(found))}
    if t == "llm":
        return judge(g, trace)
    return {"grader": g["name"], "pass": False, "why": "모르는 채점기 %s" % t}


def transcript(trace, *, full_messages=False):
    """llm 판정자에게 줄 트레이스. 명령의 출력도 준다 — 없으면 "응답의 ask 를 그대로 물었나"를 판정자가 ask 를 모른 채 짐작한다(choose-app 오판정)."""
    lines = []
    for e in trace["events"]:
        if e["tool"] == "Skill":
            continue
        speaker = "assistant" if e["tool"] == "message" else e["tool"]
        content = e["input"] if full_messages and speaker == "assistant" else e["input"][:1500]
        lines.append("[%s] %s" % (speaker, content))
        if e.get("output") and "/SKILL.md" not in e["input"]:
            lines.append("[output] %s" % e["output"][:2000])
    return "\n".join(lines)


def judge_prompt(g, trace):
    return ("You are grading an AI coding agent's transcript against a rubric. Reply with JSON only.\n\n"
            "## Rubric\n%s\n\n## Transcript (in order; [Bash] = shell command the agent ran, [Edit] = file change, "
            "[assistant] = message to the user; the run ended after the last line — the user never replied)\n%s\n"
            % (g["body"], transcript(trace, full_messages=g["name"] == "no-viewer-link")))


JUDGE_SCHEMA = {"type": "object", "additionalProperties": False, "required": ["pass", "reason"],
                "properties": {"pass": {"type": "boolean"}, "reason": {"type": "string"}}}


SKILL_FAILED, HARNESS_FAILED = 1, 3


def cause(stderr):
    lines = [line.strip() for line in (stderr or "").splitlines() if line.strip()]
    named = [line for line in lines if re.match(r"error:", line, re.I)]
    return (named or lines or ["stderr 없음"])[-1][:200]


def judge_run(cmd, timeout, **kw):
    try:
        p = subprocess.run(cmd, stdin=subprocess.DEVNULL, capture_output=True, text=True, timeout=timeout, **kw)
    except subprocess.TimeoutExpired:
        raise RuntimeError("시간 초과(%d초)" % timeout)
    if p.returncode != 0:
        raise RuntimeError("종료 코드 %d: %s" % (p.returncode, cause(p.stderr)))
    return p


def judged(g, ask):
    whys = []
    for _ in range(2):
        try:
            v = ask()
            if not isinstance(v, dict) or not isinstance(v.get("pass"), bool):
                raise RuntimeError("판정 모양이 아니다: %s" % str(v)[:100])
        except Exception as e:
            whys.append(str(e) or type(e).__name__)
            continue
        out = {"grader": g["name"], "pass": v["pass"], "why": str(v.get("reason") or "")[:200]}
        return dict(out, retried=whys[0]) if whys else out
    return {"grader": g["name"], "pass": False, "harness": True, "why": "판정 실패: %s · 재시도: %s" % tuple(whys)}


def verdict(run):
    failed = [g for g in run["grades"] if not g["pass"]]
    return dict(run, **{"pass": not failed, "harness": bool(failed) and all(g.get("harness") for g in failed)})


def harness_run(name, i, why):
    return verdict({"case": name, "run": i, "grades": [{"grader": "harness", "pass": False, "harness": True, "why": why}],
                    "trace": {"events": [], "seconds": 0, "usage": {}, "last_message": "", "errors": [why]}})


def run_retrying(run, name, i):
    whys = []
    for tag in ("%d" % i, "%d.retry" % i):
        try:
            r = run(tag)
        except Exception as e:
            whys.append(str(e) or type(e).__name__)
            continue
        return dict(r, retried=whys[0]) if whys else r
    return harness_run(name, i, "%s · 재시도: %s" % tuple(whys))


def run_all(run_one, cases, args):
    results = []
    with cf.ThreadPoolExecutor(max_workers=args.jobs) as ex:
        futs = [ex.submit(run_retrying, lambda tag, c=c, i=i: run_one(c, i, args, tag), c["name"], i)
                for c in cases for i in range(1, args.runs + 1)]
        for fu in cf.as_completed(futs):
            r = fu.result()
            results.append(r)
            retried = [x["retried"] for x in [r] + r["grades"] if x.get("retried")]
            print("%s #%d %s %.0fs %s%s" % (
                r["case"], r["run"], "PASS" if r["pass"] else "HARNESS" if r["harness"] else "FAIL", r["trace"]["seconds"],
                " ".join("%s=%s" % (g["grader"], "ok" if g["pass"] else "하네스" if g.get("harness") else "X") for g in r["grades"]),
                " (재시도함: %s)" % " / ".join(retried) if retried else ""), flush=True)
    return sorted(results, key=lambda r: (r["case"], r["run"]))


def regrade(results, case_dirs, keep):
    cases, out = {}, []
    for r in results:
        old = {g["grader"]: g for g in r["grades"]}
        if "harness" in old:
            out.append(harness_run(r["case"], r["run"], old["harness"]["why"]))
            continue
        if r["case"] not in cases:
            cases[r["case"]] = load_case(r["case"], case_dirs)
        grades = [old.get(g["name"], {"grader": g["name"], "pass": False, "why": "llm — 다시 돌려야 한다"}) if keep(g)
                  else grade(g, r["trace"], None) for g in cases[r["case"]]["graders"]]
        out.append(verdict(dict(r, grades=grades)))
    return out


def exit_code(results):
    if any(not r["pass"] and not r["harness"] for r in results):
        return SKILL_FAILED
    return HARNESS_FAILED if not results or any(r["harness"] for r in results) else 0


def guarded(main, argv):
    try:
        return main(argv)
    except SystemExit as e:
        if not isinstance(e.code, str):
            raise
        print(e.code, file=sys.stderr)
    except Exception:
        traceback.print_exc()
    return HARNESS_FAILED


# ── 보고 ─────────────────────────────────────────────────────────────────────

def summary(results):
    rows = {}
    for r in results:
        rows.setdefault(r["case"], []).append(r)
    print("\n| 케이스 | 통과 | 하네스 오류 | 시간(중앙) | MCP | help | 스킬 읽기 | 입력 토큰(캐시 제외) | 출력 토큰 |")
    print("|---|---|---|---|---|---|---|---|---|")
    for name, rs in rows.items():
        ran = [r for r in rs if not r["harness"]]
        med = lambda xs: sorted(xs)[len(xs) // 2] if xs else "-"
        cmds = [sum(1 for e in r["trace"]["events"] if e["tool"] == "Mcp") for r in ran]
        helps = [sum(1 for e in r["trace"]["events"] if e["tool"] == "Mcp" and "/help " in e["input"]) for r in ran]
        skills = [sum(1 for e in r["trace"]["events"] if e["tool"] == "Skill") for r in ran]
        u = [r["trace"]["usage"] for r in ran]
        fresh = [x.get("input_tokens", 0) - x.get("cached_input_tokens", 0) for x in u]
        print("| %s | %d/%d | %d | %s | %s | %s | %s | %s | %s |" % (
            name, sum(1 for r in ran if r["pass"]), len(ran), len(rs) - len(ran), "%.0fs" % med([r["trace"]["seconds"] for r in ran]) if ran else "-", med(cmds), med(helps), med(skills),
            med(fresh), med([x.get("output_tokens", 0) for x in u])))
        for r in rs:
            for g in r["grades"]:
                if not g["pass"]:
                    print("|  ↳ %d회차 %s | %s | %s ||||||| " % (r["run"], g["grader"], "하네스 오류" if g.get("harness") else "실패", g["why"].replace("|", "/")))
    from skill_eval_usage import table
    table([{"case": r["case"], "seconds": r["trace"].get("seconds", 0), "detail": r["trace"].get("detail")} for r in results if not r["harness"]])
    ran = [r for r in results if not r["harness"]]
    passed = sum(1 for r in ran if r["pass"])
    print("\n합계 %d/%d · 스킬 실패 %d · 하네스 오류 %d" % (passed, len(ran), len(ran) - passed, len(results) - len(ran)))
