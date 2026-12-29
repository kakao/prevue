"""뷰어 린트의 입구 — node 의존을 판정하고 린트를 불러 위반을 돌려준다."""

import json
import os
import shutil
import subprocess
import sys
from collections import Counter

SOURCES = "src/clients/viewer"
REPO = os.path.normpath(os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", ".."))
PACKAGES = ("typescript", "stylelint", "eslint", "typescript-eslint", "postcss", "postcss-html",
            "steiger", "@feature-sliced/filesystem", "@eslint-community/eslint-utils")
RUNNER = SOURCES + "/lint/run.mjs"
MIGRATION = SOURCES + "/lint/migration.json"
COMMENTS = SOURCES + "/lint/comments.mjs"


def _entry(package):
    exports = package.get("exports", {})
    target = exports.get(".", exports) if isinstance(exports, dict) else exports
    while isinstance(target, dict):
        target = target.get("default") or target.get("import")
    return target or package.get("main") or "index.js"


def node_deps_problem(root=REPO, which=shutil.which):
    if not which("node"):
        return "node 가 PATH 에 없다 — src/clients/viewer/.node-version 의 판을 깐다"
    for name in PACKAGES:
        folder = os.path.join(root, SOURCES, "node_modules", name)
        try:
            with open(os.path.join(folder, "package.json"), encoding="utf-8") as f:
                entry = os.path.isfile(os.path.join(folder, _entry(json.load(f))))
        except (OSError, ValueError, AttributeError, TypeError):
            entry = False
        if not entry:
            return "src/clients/viewer/node_modules 에 %s 가 없거나 덜 받혔다 — npm ci --prefix src/clients/viewer 를 먼저 돌린다" % name
    return None


def added_exceptions(previous, current):
    return [name for name, uses in current.items()
            if name not in previous or Counter(uses) - Counter(previous[name])]


def check(root=".", deps_problem=node_deps_problem, node="node", previous=None):
    """[(경로, 줄, 규칙, 처방)]. 검사를 못 하면 RuntimeError."""
    problem = deps_problem()
    if problem:
        raise RuntimeError(problem)
    result = subprocess.run([node, os.path.join(REPO, RUNNER), os.path.abspath(root)], text=True, capture_output=True)
    if result.returncode:
        raise RuntimeError("뷰어 린트를 돌리지 못했다 — node 판이 src/clients/viewer/.node-version 과 다르거나 의존이 깨졌으면 "
                           "npm ci --prefix src/clients/viewer 로 다시 받는다\n" + result.stderr.strip())
    try:
        found = [(f["path"], f["line"], f["rule"], f["advice"]) for f in json.loads(result.stdout)]
        baseline = os.path.join(root, MIGRATION)
        if previous is not None and os.path.exists(baseline):
            with open(baseline, encoding="utf-8") as f:
                added = added_exceptions(json.loads(previous), json.load(f))
            found.extend((MIGRATION, 1, "fsd/new-exception", name + " — 이전 예외는 줄일 수만 있다") for name in added)
        return found
    except (ValueError, KeyError, TypeError) as error:
        raise RuntimeError("뷰어 린트의 출력을 읽지 못했다 — %s" % error)


def stale_comments(root, files, node="node"):
    if not files:
        return []
    result = subprocess.run([node, os.path.join(REPO, COMMENTS)] + [os.path.abspath(root)] + list(files), text=True, capture_output=True)
    if result.returncode:
        raise RuntimeError("뷰어 주석 린트를 돌리지 못했다\n" + result.stderr.strip())
    try:
        return [(f["path"], f["line"], f["rule"], f["advice"]) for f in json.loads(result.stdout)]
    except (ValueError, KeyError, TypeError) as error:
        raise RuntimeError("뷰어 주석 린트의 출력을 읽지 못했다 — %s" % error)


if __name__ == "__main__":
    if sys.argv[1:] != ["--deps"]:
        print("검사를 못 했다: 쓰는 법은 python3 tools/lint/viewer.py --deps", file=sys.stderr)
        sys.exit(2)
    why = node_deps_problem()
    if why:
        print("검사를 못 했다: %s" % why, file=sys.stderr)
        sys.exit(2)
