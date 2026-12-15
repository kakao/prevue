#!/usr/bin/env python3
"""agy 스킬 평가(NFR-15 · D-55) — 공통 케이스와 가짜 prevue 를 agy -p 로 돌린다. 손으로 돌린다: python3 tools/skill-eval-agy.py [--case 이름] [--runs N]"""

import argparse
import concurrent.futures as cf
import glob
import json
import os
import re
import shutil
import sqlite3
import subprocess
import sys
import tempfile
import time

from skill_eval_common import CASES, ROOT, bake_source_client, case_names, grade, judge_prompt, fixtures, load_case, mcp_event, runs_in, summary

# agy 에만 있는 길(샌드박스 밖 실행)의 케이스. 공통 케이스는 샌드박스 권한이 이미 있다고 보고 돈다.
AGY_CASES = os.path.join(ROOT, "tests", "evals", "agy-cases")
CASE_DIRS = (CASES, AGY_CASES)
OUT = os.path.join(ROOT, "build", "eval-agy")
PLUGIN = os.path.join(OUT, "plugin")
AGY = os.environ.get("PREVUE_EVAL_AGY") or "agy"
MCP_ALLOW = "mcp(prevue_prevue/*)"


# ── 조립 ─────────────────────────────────────────────────────────────────────

def assemble(src=ROOT, mcp=True):
    """심볼릭 링크가 아니라 사본이다 — 플러그인 트리 밖을 가리키는 링크는 실리지 않는다(Claude 평가에서 실측)."""
    if os.path.isdir(PLUGIN):
        shutil.rmtree(PLUGIN)
    product = os.path.join(src, "plugin")
    os.makedirs(os.path.join(PLUGIN, ".antigravity-plugin"))
    os.makedirs(os.path.join(PLUGIN, "bin"))
    os.makedirs(os.path.join(PLUGIN, "fixtures"))
    manifest = os.path.join(PLUGIN, ".antigravity-plugin", "plugin.json")
    shutil.copy(os.path.join(product, ".antigravity-plugin", "plugin.json"), manifest)
    if not bake_source_client(src, PLUGIN):
        with open(manifest) as f:
            for skills in json.load(f)["skills"]:
                shutil.copytree(os.path.join(product, skills), os.path.join(PLUGIN, os.path.normpath(skills)))
        shutil.copytree(os.path.join(product, "cli", "help"), os.path.join(PLUGIN, "cli", "help"))
        for name in glob.glob(os.path.join(product, "cli", "*.py")):
            shutil.copy(name, os.path.join(PLUGIN, "cli", os.path.basename(name)))
        if mcp:
            shutil.copy(os.path.join(product, "bin", "prevue-mcp"), os.path.join(PLUGIN, "bin", "prevue-mcp"))
    if mcp:
        shutil.copy(os.path.join(product, "mcp_config.json"), os.path.join(PLUGIN, "mcp_config.json"))
    shutil.copy(os.path.join(ROOT, "tests", "evals", "prevue"), os.path.join(PLUGIN, "bin", "prevue"))
    os.chmod(os.path.join(PLUGIN, "bin", "prevue"), 0o755)
    fixtures(os.path.join(PLUGIN, "fixtures"))


def shadowing_plugin(listing):
    for plugin in listing:
        carries_mcp = any("mcp" in key.lower() and value for key, value in plugin.items())
        if plugin.get("name") == "prevue" and (carries_mcp or not plugin.get("enabled", True)):
            return plugin.get("path") or "prevue"
    return None


def installed_plugins():
    p = subprocess.run([AGY, "plugin", "list", "--json"], capture_output=True, text=True, timeout=60)
    try:
        listing = json.loads(p.stdout)
    except ValueError:
        raise SystemExit("agy plugin list --json 을 읽지 못했다: %s" % (p.stderr.strip() or p.stdout.strip())[:200])
    return listing if isinstance(listing, list) else []


# ── 실행 ─────────────────────────────────────────────────────────────────────

def allowed(case, mcp):
    rules = case["head"].get("agy_allow") or []
    rules = [rules] if isinstance(rules, str) else list(rules)
    return rules + [MCP_ALLOW] if mcp and MCP_ALLOW not in rules else rules


def agy_cmd(prompt, timeout, args, allow=()):
    cmd = [AGY, "-p", prompt, "--output-format", "stream-json", "--print-timeout", "%ds" % timeout]
    if allow:
        cmd += ["--settings", json.dumps({"permissions": {"allow": list(allow)}})]
    if args.model:
        cmd += ["--model", args.model]
    if args.effort:
        cmd += ["--effort", args.effort]
    return cmd


def run_one(case, i, args):
    rdir = os.path.join(OUT, "runs", case["name"])
    os.makedirs(rdir, exist_ok=True)
    ws = tempfile.mkdtemp(prefix="prevue-eval-%s-" % case["name"])
    logdir = tempfile.mkdtemp(prefix="prevue-eval-log-")
    try:
        subprocess.run(["bash", os.path.join(case["dir"], "scaffold.sh")], cwd=ws, check=True,
                       stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        subprocess.run(["git", "init", "-q"], cwd=ws, check=True)
        shutil.copytree(PLUGIN, os.path.join(ws, ".agents", "plugins", "prevue"))
        # 하네스를 agy · Codex 셸에서 띄워도 바깥 표시가 새지 않게 — 가짜 CLI 가 모든 호출을 [sandbox] 로 본다
        env = {k: v for k, v in os.environ.items() if not k.startswith("CODEX_SANDBOX") and k != "ANTIGRAVITY_AGENT"}
        env.update({k: str(v) for k, v in (case["head"].get("env") or {}).items()})
        env["EVAL_PREVUE_LOG"] = os.path.join(logdir, "prevue.log")
        env["TMPDIR"] = logdir
        if os.path.dirname(case["dir"]) == CASES:
            env["EVAL_PREVUE_PERMITTED"] = "1"
        t0 = time.time()
        timeout = int(case["head"].get("timeout_seconds") or 300)
        try:
            p = subprocess.run(agy_cmd(case["prompt"], timeout, args, allowed(case, args.mcp == "on")), cwd=ws, env=env, capture_output=True, text=True,
                               timeout=timeout + 60)
            stdout, stderr, rc = p.stdout, p.stderr, p.returncode
        except subprocess.TimeoutExpired as e:
            stdout = (e.stdout or b"").decode() if isinstance(e.stdout, bytes) else (e.stdout or "")
            stderr, rc = "TIMEOUT", -1
        secs = time.time() - t0
        with open(os.path.join(rdir, "%d.jsonl" % i), "w") as f:
            f.write(stdout)
        with open(os.path.join(rdir, "%d.stderr" % i), "w") as f:
            f.write(stderr)
        if os.path.exists(env["EVAL_PREVUE_LOG"]):
            shutil.copy(env["EVAL_PREVUE_LOG"], os.path.join(rdir, "%d.prevue.log" % i))
        trace = parse(stdout)
        try:
            with open(env["EVAL_PREVUE_LOG"], encoding="utf-8") as f:
                trace["prevue_log"] = f.read()
        except OSError:
            trace["prevue_log"] = ""
        if not trace["events"] and rc != 0:   # agy 가 뜨지도 못했다 — 채점 실패가 아니라 하네스 오류다
            raise RuntimeError("agy 실패(rc=%s): %s" % (rc, (stderr.strip().splitlines() or stdout.strip().splitlines() or ["?"])[0][:200]))
        trace.update({"seconds": round(secs, 1), "rc": rc, "workspace": ws})
        results = [grade(g, trace, lambda g, t: judge(g, t, args)) for g in case["graders"]]
        return {"case": case["name"], "run": i, "trace": trace, "grades": results,
                "pass": all(r["pass"] for r in results)}
    finally:
        shutil.rmtree(logdir, ignore_errors=True)
        if not args.keep:
            shutil.rmtree(ws, ignore_errors=True)


# ── 트레이스 ──────────────────────────────────────────────────────────────────

SKILL_READ = re.compile(r"/skills/(?:agy/)?([\w-]+)/SKILL\.md")
EDIT_TOOLS = re.compile(r"write|replace|edit")
COMMAND_OUTPUT = re.compile(r"\nCommand output:\n(.*)\Z", re.S)
EXIT_CODE = re.compile(r"Command exited with code (-?\d+)")


def _proto_strings(b, out):
    """protobuf 를 스키마 없이 걸어 UTF-8 문자열 필드를 모은다. 메시지로 읽히지 않는 바이트만 문자열로 본다."""
    i = 0

    def varint():
        nonlocal i
        v = shift = 0
        while True:
            c = b[i]
            i += 1
            v |= (c & 0x7f) << shift
            shift += 7
            if c < 0x80:
                return v

    try:
        while i < len(b):
            wire = varint() & 7
            if wire == 0:
                varint()
            elif wire == 1:
                i += 8
            elif wire == 5:
                i += 4
            elif wire == 2:
                n = varint()
                v = b[i:i + n]
                i += n
                if len(v) != n:
                    return False
                if not _proto_strings(v, out):
                    try:
                        out.append(v.decode())
                    except UnicodeDecodeError:
                        pass
            else:
                return False
    except IndexError:
        return False
    return True


# stream-json 은 질문 도구(ask_question) 단계를 내용 없는 unknown 으로 내서, agy 가 대화를 남기는 DB 에서 질문 · 선택지를 읽는다.
def asked(conversation, step):
    home = os.environ.get("ANTIGRAVITY_APP_DATA_DIR") or os.path.expanduser("~/.gemini/antigravity-cli")
    try:
        db = sqlite3.connect("file:%s?mode=ro" % os.path.join(home, "conversations", conversation + ".db"), uri=True)
        row = db.execute("select step_payload from steps where idx = ?", (step,)).fetchone()
        db.close()
    except sqlite3.Error:
        return None
    found = []
    _proto_strings(row[0] or b"" if row else b"", found)
    for text in found:
        if text.startswith('{"questions"'):
            try:
                return json.loads(text)["questions"]
            except (ValueError, KeyError):
                return None
    return None


# -p 에는 답할 사람이 없어 질문 도구가 빈 답으로 돌아오고 에이전트는 거절로 읽고 이어 간다 — 질문에서 끊어 Codex 평가처럼 답 없이 끝난 트레이스로 둔다.
def parse(jsonl):
    events, usage, last, errors, conversation, stopped = [], {}, "", [], "", False
    for line in jsonl.splitlines():
        try:
            e = json.loads(line)
        except ValueError:
            continue
        if e.get("event") == "init":
            conversation = e.get("conversation_id") or ""
            continue
        if e.get("event") == "result":
            r = e.get("result") or {}
            if not stopped:
                last = r.get("response") or ""
            u = r.get("usage") or {}
            usage = {"input_tokens": u.get("input_tokens", 0), "output_tokens": u.get("output_tokens", 0)}
            if r.get("status") != "SUCCESS":
                errors.append(json.dumps(r, ensure_ascii=False)[:300])
            continue
        su = e.get("step_update") or {}
        if stopped or su.get("state") != "DONE":
            continue
        if su.get("step_type") == "unknown":
            qs = asked(conversation, su.get("step_index"))
            if qs:
                last = "\n\n".join("%s\n%s" % (q.get("question", ""), "\n".join("- %s" % o for o in q.get("options") or []))
                                   for q in qs)
                events.append({"tool": "message", "input": last})
                stopped = True
            continue
        if su.get("step_type") != "tool":
            continue
        name = su.get("tool_name") or ""
        info = su.get("tool_info") or {}
        params = info.get("parameters") or {}
        out = info.get("output") or ""
        if name == "run_command":
            m = EXIT_CODE.search(out)
            o = COMMAND_OUTPUT.search(out)
            events.append({"tool": "Bash", "input": params.get("CommandLine", ""), "exit": int(m.group(1)) if m else None,
                           "output": o.group(1) if o else out})
        elif name == "call_mcp_tool":
            events.append(mcp_event(params.get("ServerName", ""), params.get("ToolName", ""), params.get("Arguments"), out))
        elif name in ("read_file", "view_file"):
            path = params.get("Path") or params.get("AbsolutePath") or ""
            for s in SKILL_READ.findall(path):
                events.append({"tool": "Skill", "input": '{"skill": "prevue:%s"}' % s if s.startswith("prevue") else '{"skill": "%s"}' % s})
        elif EDIT_TOOLS.search(name):
            events.append({"tool": "Edit", "input": json.dumps(params, ensure_ascii=False)})
    if last and not (events and events[-1]["tool"] == "message" and events[-1]["input"] == last):
        events.append({"tool": "message", "input": last})
    return {"events": events, "last_message": last, "usage": usage, "errors": errors}


# ── 채점 ─────────────────────────────────────────────────────────────────────

def judge(g, trace, args):
    """llm 채점기. agy 에게 트레이스를 주고 PASS/FAIL 을 받는다 — 빈 디렉터리에서 슬래시 명령 · 스킬 없이 한 번."""
    schema = json.dumps({"type": "object", "additionalProperties": False, "required": ["pass", "reason"],
                         "properties": {"pass": {"type": "boolean"}, "reason": {"type": "string"}}})
    d = tempfile.mkdtemp(prefix="prevue-eval-judge-")
    try:
        cmd = [AGY, "-p", judge_prompt(g, trace), "--output-format", "json", "--json-schema", schema,
               "--disable-slash-commands", "--print-timeout", "180s"]
        if args.model:
            cmd += ["--model", args.model]
        p = subprocess.run(cmd, cwd=d, capture_output=True, text=True, timeout=240)
        v = json.loads(p.stdout)["structured_output"]
        return {"grader": g["name"], "pass": bool(v.get("pass")), "why": v.get("reason", "")[:200]}
    except Exception as e:  # 판정이 실패하면 실패로 센다 — 통과로 넘기지 않는다
        return {"grader": g["name"], "pass": False, "why": "판정 실패: %s" % e}
    finally:
        shutil.rmtree(d, ignore_errors=True)


# ── 보고 ─────────────────────────────────────────────────────────────────────

def main(argv):
    ap = argparse.ArgumentParser(description="agy 스킬 평가")
    ap.add_argument("--case", action="append", help="케이스 이름(여러 번). 없으면 전부")
    ap.add_argument("--runs", type=int, default=3)
    ap.add_argument("--jobs", type=int, default=3)
    ap.add_argument("--model", default=os.environ.get("PREVUE_EVAL_AGY_MODEL"), help="없으면 agy 기본 모델")
    ap.add_argument("--effort", default=os.environ.get("PREVUE_EVAL_AGY_EFFORT"))
    ap.add_argument("--keep", action="store_true", help="작업 디렉터리를 지우지 않는다(디버깅)")
    ap.add_argument("--regrade", metavar="REPORT", help="모델을 다시 부르지 않고 저장된 report.json 의 트레이스를 지금 채점기로 다시 채점한다(llm 채점은 그대로 둔다)")
    ap.add_argument("--mcp", choices=("on", "off"), default="on",
                    help="on: 플러그인의 MCP 서버를 싣고 도구 허용 규칙을 준다. off: 서버 없이 셸 대비책(cli.md) 길을 잰다")
    ap.add_argument("--skills-from", metavar="CHECKOUT", default=ROOT,
                    help="스킬(plugin/skills/agy) · 도움말(plugin/cli/help)을 이 체크아웃에서 가져온다 — 다른 판과 견줄 때")
    args = ap.parse_args(argv)
    if args.regrade:
        with open(args.regrade) as f:
            results = json.load(f)
        cases = {}
        for r in results:
            c = cases.setdefault(r["case"], load_case(r["case"], CASE_DIRS))
            old = {g["grader"]: g for g in r["grades"]}
            r["grades"] = [old.get(g["name"], {"grader": g["name"], "pass": False, "why": "llm — 다시 돌려야 한다"})
                           if g.get("type") == "llm" else grade(g, r["trace"], None) for g in c["graders"]]
            r["pass"] = all(g["pass"] for g in r["grades"])
        summary(results)
        return 0 if all(r["pass"] for r in results) else 1
    shadow = shadowing_plugin(installed_plugins())
    if shadow:
        raise SystemExit("전역 prevue 플러그인(%s)이 평가를 가린다 — MCP 서버를 실었으면 가짜 CLI 대신 진짜 CLI 를 부르고, 꺼져 있으면 같은 이름의 평가 플러그인까지 꺼진다. "
                         "`agy plugin uninstall prevue` 뒤 다시 돌리고, 끝나면 다시 설치한다" % shadow)
    names = args.case or case_names(CASE_DIRS)
    cases = [c for c in (load_case(n, CASE_DIRS) for n in names) if runs_in(c, args.mcp)]
    names = [c["name"] for c in cases]
    os.makedirs(OUT, exist_ok=True)
    for n in names:   # 지난 실행의 트레이스가 이번 보고에 섞이지 않게
        shutil.rmtree(os.path.join(OUT, "runs", n), ignore_errors=True)
    assemble(os.path.abspath(args.skills_from), args.mcp == "on")
    jobs = [(c, i) for c in cases for i in range(1, args.runs + 1)]
    results = []
    with cf.ThreadPoolExecutor(max_workers=args.jobs) as ex:
        futs = {ex.submit(run_one, c, i, args): (c["name"], i) for c, i in jobs}
        for fu in cf.as_completed(futs):
            name, i = futs[fu]
            try:
                r = fu.result()
            except Exception as e:
                r = {"case": name, "run": i, "pass": False, "grades": [{"grader": "harness", "pass": False, "why": str(e)}],
                     "trace": {"events": [], "seconds": 0, "usage": {}, "last_message": "", "errors": [str(e)]}}
            results.append(r)
            print("%s #%d %s %.0fs %s" % (name, i, "PASS" if r["pass"] else "FAIL", r["trace"]["seconds"],
                                         " ".join("%s=%s" % (g["grader"], "ok" if g["pass"] else "X") for g in r["grades"])),
                  flush=True)
    results.sort(key=lambda r: (r["case"], r["run"]))
    with open(os.path.join(OUT, "report.json"), "w") as f:
        json.dump(results, f, ensure_ascii=False, indent=1)
    summary(results)
    return 0 if all(r["pass"] for r in results) else 1


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
