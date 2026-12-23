#!/usr/bin/env python3
"""스킬 평가 한 회의 턴 · 호출 · 토큰 내역. Claude 는 plugin eval 트레이스(stream-json), Codex 는 exec --json 이벤트와 세션 기록을 읽는다.
  python3 tools/skill_eval_usage.py claude build/eval-plugin/result.json build/eval-plugin/traces
"""

import json
import os
import re
import shutil
import stat
import sys

MCP_PREFIXES = ("mcp__plugin_prevue_prevue__", "prevue/", "prevue_prevue/")
PREVUE_SHELL = re.compile(r"(?:^|[\s/;&|(\"'])prevue\s+(-{0,2}[a-z][\w-]*)")
SKILL_FILE = re.compile(r"/skills/(?:\w+/)?prevue[\w-]*/|/cli/help/|SKILL\.md|/cli\.md")
READ_CMD = re.compile(r"(?:^|[\s;&|(\"'])(cat|sed|head|tail|nl|less|rg|grep|ls|find|wc|awk)\s")
IMAGE = re.compile(r"\.png\b", re.I)
DECLARED = re.compile(r"(mcp__prevue__\w+)\(args")
KEYS = ("requests", "prevue_tool", "prevue_shell", "skill_read", "file_read", "image_read", "edit", "other_shell",
        "next_given", "next_followed", "input", "cache_read", "cache_write", "output", "first_input", "body_chars",
        "images", "waits", "tools_loaded", "tool_def_chars", "cost")


def last_json(text):
    text = (text or "").strip()
    for cand in (text, text.rpartition("\n")[2]):
        try:
            v = json.loads(cand)
        except ValueError:
            continue
        if isinstance(v, dict):
            return v
    return None


def kind_of(call):
    if call["type"] == "mcp":
        return "prevue_tool"
    if call["type"] == "edit":
        return "edit"
    if call["type"] == "skill":
        return "skill_read"
    if call["type"] == "read":
        target = call["target"]
        if IMAGE.search(target):
            return "image_read"
        return "skill_read" if SKILL_FILE.search(target) else "file_read"
    cmd = call["target"]
    if PREVUE_SHELL.search(cmd) and "prevue-mcp" not in cmd:
        return "prevue_shell"
    if READ_CMD.search(cmd):
        return "skill_read" if SKILL_FILE.search(cmd) else "file_read"
    return "other_shell"


def prevue_name(call, kind):
    if kind == "prevue_tool":
        return call["name"]
    m = PREVUE_SHELL.search(call["target"])
    return m.group(1) if m else ""


def squash(s):
    return " ".join(s.split())


def follows(want, call, kind):
    if kind == "prevue_tool":
        nc = want.get("nextCall") or {}
        if nc.get("tool") != call["name"]:
            return False
        chosen = nc.get("choose")
        args = call.get("args") or {}
        return all(args.get(k) == v for k, v in (nc.get("arguments") or {}).items() if k != chosen)
    nxt = want.get("next")
    if not isinstance(nxt, str) or not nxt.startswith("prevue "):
        return False
    rest = squash(nxt[len("prevue "):].split("<", 1)[0])
    return rest in squash(call["target"])


def measure(calls, usage):
    m = dict.fromkeys(KEYS, 0)
    m.update(usage)
    pending = None
    for call in calls:
        kind = kind_of(call)
        m[kind] += 1
        m["images"] += call.get("images", 0)
        if kind not in ("prevue_tool", "prevue_shell"):
            continue
        name = prevue_name(call, kind)
        if name in ("help", "--help", "-h") or "--help" in call.get("target", ""):
            continue
        if pending is not None:
            m["next_followed"] += follows(pending, call, kind)
            pending = None
        if name == "wait":
            m["waits"] += 1
        m["body_chars"] += call.get("chars", 0)
        out = last_json(call.get("output", ""))
        if out and (out.get("nextCall") or out.get("next")):
            m["next_given"] += 1
            pending = out
    return m


# ── Claude ──────────────────────────────────────────────────────────────────

def _content(c):
    if isinstance(c, str):
        return c, 0
    text, images = [], 0
    for b in c or []:
        if b.get("type") == "text":
            text.append(b.get("text", ""))
        elif b.get("type") == "image":
            images += 1
    return "\n".join(text), images


def def_chars(names):
    sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "src"))
    from clients.mcp import prevue_mcp
    short = {n.rpartition("__")[2] for n in names}
    return sum(len(json.dumps(t, ensure_ascii=False)) for t in prevue_mcp.TOOLS if t["name"] in short)


def claude(lines):
    uses, results, order, per_req, final = {}, {}, [], {}, {}
    loaded = set()
    for line in lines:
        try:
            e = json.loads(line)
        except ValueError:
            continue
        t = e.get("type")
        if t == "assistant":
            msg = e.get("message") or {}
            if msg.get("id"):
                per_req[msg["id"]] = msg.get("usage") or {}
            for b in msg.get("content") or []:
                if b.get("type") == "tool_use":
                    uses[b["id"]] = b
                    order.append(b["id"])
        elif t == "user":
            content = (e.get("message") or {}).get("content")
            for b in content if isinstance(content, list) else []:
                if b.get("type") != "tool_result":
                    continue
                results[b.get("tool_use_id")] = b.get("content")
                for r in b.get("content") if isinstance(b.get("content"), list) else []:
                    if r.get("type") == "tool_reference" and str(r.get("tool_name", "")).startswith(MCP_PREFIXES):
                        loaded.add(r["tool_name"])
        elif t == "result":
            final = e
    calls = []
    for uid in order:
        b, inp = uses[uid], uses[uid].get("input") or {}
        text, images = _content(results.get(uid))
        name = b.get("name", "")
        call = {"output": text, "images": images, "chars": len(text), "target": "", "args": inp}
        if name.startswith(MCP_PREFIXES):
            call.update(type="mcp", name=name[len(MCP_PREFIXES[0]):])
        elif name in ("Edit", "Write", "NotebookEdit"):
            call.update(type="edit")
        elif name == "Skill":
            call.update(type="skill")
        elif name in ("Read", "Glob", "Grep"):
            call.update(type="read", target=str(inp.get("file_path") or inp.get("pattern") or ""))
        elif name == "Bash":
            call.update(type="shell", target=str(inp.get("command", "")))
        else:
            continue
        calls.append(call)
    reqs = list(per_req.values())
    total = lambda u: u.get("input_tokens", 0) + u.get("cache_read_input_tokens", 0) + u.get("cache_creation_input_tokens", 0)
    u = final.get("usage") or {}
    usage = {"requests": len(reqs), "input": total(u), "cache_read": u.get("cache_read_input_tokens", 0),
             "cache_write": u.get("cache_creation_input_tokens", 0), "output": u.get("output_tokens", 0),
             "first_input": total(reqs[0]) if reqs else 0, "tools_loaded": len(loaded), "tool_def_chars": def_chars(loaded),
             "cost": final.get("total_cost_usd", 0) or 0}
    return measure(calls, usage)


def unseal(root):
    for d in (root, os.path.join(root, "sealed")):
        if os.path.isdir(d):
            os.chmod(d, stat.S_IRWXU)
    for dirpath, dirnames, _ in os.walk(root):
        for n in dirnames:
            p = os.path.join(dirpath, n)
            if not os.path.islink(p):
                os.chmod(p, stat.S_IRWXU)


def keep_failures(agg, rows, result_json, traces_dir):
    failed = [r for r in rows if not r["pass"]]
    if not failed:
        return
    build = os.path.dirname(os.path.dirname(os.path.abspath(result_json)))
    kept = os.path.join(build, "eval-failures", re.sub(r"[^\w-]", "-", agg["startedAt"]))
    os.makedirs(kept, exist_ok=True)
    shutil.copy(result_json, kept)
    for r in failed:
        trace = os.path.join(r["case"], "%d.jsonl" % r["run"])
        if os.path.isfile(os.path.join(traces_dir, trace)):
            os.makedirs(os.path.join(kept, r["case"]), exist_ok=True)
            shutil.copy(os.path.join(traces_dir, trace), os.path.join(kept, trace))
    print("\n실패한 회차 %d개의 기록: %s" % (len(failed), kept))


def claude_report(result_json, traces_dir):
    with open(result_json) as f:
        agg = json.load(f)
    rows = []
    for case in agg.get("cases", []):
        for i, run in enumerate((case.get("arms") or {}).get("with") or [], 1):
            path = run.get("tracePath") or ""
            detail = None
            if os.path.isfile(path):
                dest = os.path.join(traces_dir, case["name"], "%d.jsonl" % i)
                os.makedirs(os.path.dirname(dest), exist_ok=True)
                shutil.copy(path, dest)
                with open(dest, encoding="utf-8") as f:
                    detail = claude(f)
                detail["cost"] = run.get("costUsd", detail["cost"])
                root = os.path.dirname(os.path.dirname(path))
                if os.path.basename(root).startswith("e-") and os.path.isdir(os.path.join(root, "sealed")):
                    unseal(root)
                    shutil.rmtree(root, ignore_errors=True)
            rows.append({"case": case["name"], "run": i, "pass": bool(run.get("passed")),
                         "seconds": run.get("durationSeconds", 0), "detail": detail})
    with open(os.path.join(os.path.dirname(result_json), "usage.json"), "w") as f:
        json.dump(rows, f, ensure_ascii=False, indent=1)
    table(rows)
    keep_failures(agg, rows, result_json, traces_dir)


# ── Codex ───────────────────────────────────────────────────────────────────

def codex_calls(events, raw):
    calls = []
    for i, e in enumerate(events):
        t = e["tool"]
        if t == "Mcp":
            server_tool, _, args = e["input"].partition(" ")
            try:
                args = json.loads(args)
            except ValueError:
                args = {}
            r = raw.get(str(i)) or {"output": e.get("output", ""), "chars": len(e.get("output", "")), "images": 0}
            calls.append({"type": "mcp", "name": server_tool.rpartition("/")[2], "args": args, "target": "",
                          "output": r["output"], "images": r["images"], "chars": r["chars"]})
        elif t == "Bash":
            out = e.get("output", "")
            calls.append({"type": "shell", "target": e["input"], "output": out, "images": 0, "chars": len(out)})
        elif t == "Edit":
            calls.append({"type": "edit", "target": "", "output": "", "images": 0, "chars": 0})
    return calls


def rollout_usage(lines):
    reqs, declared, def_chars = [], set(), 0
    for line in lines:
        try:
            e = json.loads(line)
        except ValueError:
            continue
        p = e.get("payload") or {}
        if e.get("type") == "token_usage_record":
            reqs.append(p.get("usage") or {})
        elif p.get("type") in ("custom_tool_call_output", "function_call_output"):
            text = json.dumps(p.get("output"), ensure_ascii=False)
            names = set(DECLARED.findall(text))
            if names:
                declared |= names
                def_chars += len(text)
    return {"requests": len(reqs), "first_input": reqs[0].get("input_tokens", 0) if reqs else 0,
            "tools_loaded": len(declared), "tool_def_chars": def_chars}


def codex(trace, rollout_lines=None):
    usage = trace.get("usage") or {}
    u = {"input": usage.get("input_tokens", 0), "cache_read": usage.get("cached_input_tokens", 0),
         "cache_write": usage.get("cache_write_input_tokens", 0), "output": usage.get("output_tokens", 0)}
    if rollout_lines is not None:
        u.update(rollout_usage(rollout_lines))
    m = measure(codex_calls(trace["events"], trace.get("mcp_raw") or {}), u)
    m["other_items"] = trace.get("other_items") or {}
    return m


# ── 표 ──────────────────────────────────────────────────────────────────────

COLUMNS = (("턴", "requests"), ("prevue 도구", "prevue_tool"), ("prevue 셸", "prevue_shell"), ("스킬 읽기", "skill_read"),
           ("파일 읽기", "file_read"), ("그림 읽기", "image_read"), ("편집", "edit"), ("그 밖 셸", "other_shell"),
           ("wait", "waits"), ("입력", "input"), ("캐시 읽기", "cache_read"), ("캐시 쓰기", "cache_write"), ("출력", "output"),
           ("첫 요청 입력", "first_input"), ("응답 글자", "body_chars"), ("그림", "images"), ("도구 정의", "tools_loaded"), ("정의 글자", "tool_def_chars"))


def median(xs):
    xs = sorted(xs)
    if not xs:
        return None
    n = len(xs)
    return xs[n // 2] if n % 2 else (xs[n // 2 - 1] + xs[n // 2]) / 2


def fmt(v):
    if v is None:
        return ""
    return "%d" % v if float(v).is_integer() else "%.1f" % v


def table(rows):
    cases = {}
    for r in rows:
        if r.get("detail"):
            cases.setdefault(r["case"], []).append(r)
    if not cases:
        return
    head = ["케이스", "회", "시간"] + [c for c, _ in COLUMNS] + ["nextCall 그대로", "비용"]
    print("\n| " + " | ".join(head) + " |")
    print("|" + "---|" * len(head))
    for name, rs in cases.items():
        ds = [r["detail"] for r in rs]
        given = sum(d.get("next_given", 0) for d in ds)
        cost = median([d["cost"] for d in ds if d.get("cost")])
        cells = [name, str(len(rs)), "%ss" % fmt(median([r["seconds"] for r in rs]))]
        cells += [fmt(median([d.get(k, 0) for d in ds])) for _, k in COLUMNS]
        cells.append("%d/%d" % (sum(d.get("next_followed", 0) for d in ds), given) if given else "")
        cells.append("$%.3f" % cost if cost else "")
        print("| " + " | ".join(cells) + " |")


def main(argv):
    if len(argv) == 3 and argv[0] == "claude":
        claude_report(argv[1], argv[2])
        return 0
    print(__doc__.strip(), file=sys.stderr)
    return 2


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
