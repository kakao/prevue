import io
import re
import tokenize
from collections import Counter

import kotlin_source

GENERATED = re.compile(r"^\s*(?://|/\*|#)\s*생성물이다")
EXTERNAL = re.compile(r"^(?://|#)\s*외부:")
KOTLIN_DIRECTIVE = re.compile(r"^//\s*(?:noinspection\b|language=|@formatter:)")
SCRIPT_DIRECTIVE = re.compile(r"^#\s*(?:noqa\b|type:|pragma\b|shellcheck\b)")
ENCODING = re.compile(r"^#.*coding[:=]")
STALE_ADVICE = "고친 파일에 남은 주석 — 지운다. 이유는 이름 · 테스트로 옮긴다. 코드 밖 사실(라이브러리 · 플랫폼)이면 `// 외부:` 한 줄"
SCRIPT_STALE_ADVICE = STALE_ADVICE.replace("`// 외부:`", "`# 외부:`")
NEW_ADVICE = "새 주석 — 이유는 이름 · 테스트로 옮긴다. 코드 밖 사실(라이브러리 · 플랫폼)이면 `# 외부:` 한 줄"


def generated(text):
    first = next((ln for ln in text.split("\n") if ln.strip()), "")
    return bool(GENERATED.match(first))


def consecutive_runs(lines):
    runs = []
    for ln in sorted(lines):
        if runs and runs[-1][-1] == ln - 1:
            runs[-1].append(ln)
        else:
            runs.append([ln])
    return runs


def kotlin_stale(text, skip=frozenset()):
    if generated(text):
        return []
    starts = {}
    _, lines = kotlin_source.mask(text, starts)
    raw = text.split("\n")
    said = {ln: raw[ln - 1][col:].strip() for ln, col in starts.items()}
    out = []
    for run in consecutive_runs(lines - set(skip)):
        if len(run) == 1 and (EXTERNAL.match(said.get(run[0], "")) or KOTLIN_DIRECTIVE.match(said.get(run[0], ""))):
            continue
        out.append(run[0])
    return out


HEREDOC = re.compile(r"<<(-?)\s*(['\"]?)([A-Za-z_]\w*)\2")
WORD_BREAK = set(" \t;|&()`")


def shell_comments(text):
    out = {}
    stack = [["code", 0]]
    pending, heredoc = [], None
    for n, line in enumerate(text.split("\n"), 1):
        if heredoc:
            strip, word = heredoc
            if (line.lstrip("\t") if strip else line) == word:
                heredoc = pending.pop(0) if pending else None
            continue
        i = 0
        while i < len(line):
            c = line[i]
            top = stack[-1]
            if top[0] == "'":
                if c == "'":
                    stack.pop()
            elif c == "\\":
                i += 1
            elif line.startswith("$(", i):
                stack.append(["code", 0])
                i += 2
                continue
            elif top[0] == '"':
                if c == '"':
                    stack.pop()
            elif c in "'\"":
                stack.append([c, 0])
            elif c == "(":
                top[1] += 1
            elif c == ")" and len(stack) > 1:
                if top[1]:
                    top[1] -= 1
                else:
                    stack.pop()
            elif c == "#" and (i == 0 or line[i - 1] in WORD_BREAK):
                out[n] = line[i:].strip()
                break
            elif c == "<" and not line.startswith("<<<", i) and (i == 0 or line[i - 1] != "<"):
                m = HEREDOC.match(line, i)
                if m:
                    pending.append((m.group(1) == "-", m.group(3)))
                    i = m.end()
                    continue
            i += 1
        if pending and len(stack) == 1:
            heredoc = pending.pop(0)
    return out


def python_comments(text):
    out = {}
    try:
        for tok in tokenize.generate_tokens(io.StringIO(text).readline):
            if tok.type == tokenize.COMMENT:
                out[tok.start[0]] = tok.string.strip()
    except (tokenize.TokenError, IndentationError, SyntaxError) as error:
        raise ValueError(str(error))
    return out


def script_comments(path, text):
    return python_comments(text) if path.endswith(".py") and not text.startswith("#!/bin/sh") else shell_comments(text)


def script_violations(said_at):
    found = set()
    for line, said in said_at.items():
        if line == 1 and said.startswith("#!") or line <= 2 and ENCODING.match(said) or SCRIPT_DIRECTIVE.match(said):
            continue
        if EXTERNAL.match(said) and line - 1 not in said_at and line + 1 not in said_at:
            continue
        found.add(line)
    return found


def script_stale(path, text, skip=frozenset()):
    if generated(text):
        return []
    return [run[0] for run in consecutive_runs(script_violations(script_comments(path, text)) - set(skip))]


def new_script_comments(path, text, changed, old_text):
    said_at = script_comments(path, text)
    violations = script_violations(said_at)
    old = Counter(script_comments(path, old_text).values()) if old_text else Counter()
    found = []
    for line in sorted(set(changed) & set(said_at)):
        said = said_at[line]
        if old[said] > 0:
            old[said] -= 1
        elif line in violations:
            found.append(line)
    return found
