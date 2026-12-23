"""뷰어 도구를 띄울 Node 의 큰 판이 src/clients/viewer/.node-version 과 같은지 본다.

  python3 tools/lint/node_version.py [<다시 돌릴 명령…>]   → 같으면 0, 다르거나 없으면 안내를 stderr 에 찍고 1
"""

import os
import shlex
import shutil
import subprocess
import sys

REPO = os.path.normpath(os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", ".."))
PIN = "src/clients/viewer/.node-version"


def pinned():
    with open(os.path.join(REPO, PIN), encoding="utf-8") as f:
        return f.read().strip().lstrip("v")


def version(node):
    try:
        result = subprocess.run([node, "--version"], text=True, capture_output=True, timeout=10)
    except (OSError, subprocess.SubprocessError):
        return None
    found = result.stdout.strip().lstrip("v")
    return found if result.returncode == 0 and found else None


def major(found):
    return found.split(".")[0] if found else None


def check(want, path, command=()):
    """큰 판이 다르거나 node 가 없으면 안내를 담은 RuntimeError."""
    current = shutil.which("node", path=path)
    now = version(current) if current else None
    if now and major(now) == major(want):
        return
    if not current:
        state = "node 가 PATH 에 없다"
    elif not now:
        state = "node 가 판을 말하지 못한다(%s)" % current
    else:
        state = "node %s 로는 돌지 않는다(%s)" % (now, current)
    lines = ["%s — %s.x 가 필요하다(%s 는 %s)" % (state, major(want), PIN, want)]
    for folder in path.split(os.pathsep):
        node = shutil.which("node", path=folder) if folder else None
        if node and major(version(node)) == major(want):
            prefix = "PATH=%s:\"$PATH\"" % shlex.quote(folder)
            if command:
                lines.append("깔린 %s 로 다시 돌린다: %s %s" % (version(node), prefix, shlex.join(command)))
            else:
                lines.append("깔린 %s 를 쓰도록 부른 명령 앞에 붙여 다시 돌린다: %s" % (version(node), prefix))
            raise RuntimeError("\n".join(lines))
    lines.append("Node %s 를 깔고 PATH 앞에 둔 뒤 다시 돌린다" % want)
    raise RuntimeError("\n".join(lines))


if __name__ == "__main__":
    try:
        check(pinned(), os.environ.get("PATH", ""), sys.argv[1:])
    except RuntimeError as why:
        print(why, file=sys.stderr)
        sys.exit(1)
