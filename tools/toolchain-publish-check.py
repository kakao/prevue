"""공유 툴체인을 다시 구워도 열려 있을 수 있는 파일을 제자리에 덮어쓰지 않는지 본다.

같은 내용의 파일은 inode · 수정 시각이 그대로여야 하고, 내용이 다른 파일만 새 inode 로 바뀌어야 한다.
임시 HOME 에 굽기 때문에 사용자의 ~/.prevue 는 건드리지 않는다. Gradle 캐시는 그대로 쓴다.

실행: python3 tools/toolchain-publish-check.py   (CI 가 아니면 --offline 으로 돈다)
"""

import hashlib
import os
import subprocess
import sys
import tempfile

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
sys.path.insert(0, os.path.join(ROOT, "tools", "lint"))
import gradle_jdk  # noqa: E402

TASKS = [":daemon:syncRuntimeLibs", ":daemon:syncCompilerJars", ":daemon:assembleLayoutlibData"]
TEMP_PREFIX = ".prevue-"


def bake(env, *extra):
    offline = [] if os.environ.get("CI") else ["--offline"]
    cmd = ["./gradlew", "-q", "--no-daemon"] + offline + list(extra) + TASKS
    r = subprocess.run(cmd, cwd=os.path.join(ROOT, "plugin", "daemon"), env=env, capture_output=True, text=True)
    if r.returncode != 0:
        sys.exit("검사를 못 했다: 굽기 실패 (%s)\n%s" % (" ".join(cmd), (r.stdout + r.stderr)[-3000:]))


def snapshot(root):
    found = {}
    for folder, _, names in os.walk(root):
        for name in names:
            path = os.path.join(folder, name)
            st = os.stat(path)
            found[os.path.relpath(path, root)] = (st.st_ino, st.st_mtime_ns, st.st_mode)
    return found


def digest(path):
    with open(path, "rb") as f:
        return hashlib.sha256(f.read()).hexdigest()


def first_file(root, folder_prefix, suffix):
    for folder, _, names in sorted(os.walk(root)):
        if os.path.relpath(folder, root).startswith(folder_prefix):
            for name in sorted(names):
                if name.endswith(suffix):
                    return os.path.join(folder, name)
    sys.exit("검사를 못 했다: %s* 아래에 %s 파일이 없다" % (folder_prefix, suffix))


def main():
    real_home = os.environ.get("HOME") or os.path.expanduser("~")
    failures = []
    with tempfile.TemporaryDirectory() as home:
        env = gradle_jdk.gradle_env(os.environ)
        env["GRADLE_USER_HOME"] = os.environ.get("GRADLE_USER_HOME") or os.path.join(real_home, ".gradle")
        env["HOME"] = home
        toolchain = os.path.join(home, ".prevue", "toolchain")

        bake(env)
        before = snapshot(toolchain)
        if not before:
            sys.exit("검사를 못 했다: %s 가 비어 있다" % toolchain)

        changed = first_file(toolchain, "lib-", ".jar")
        original = digest(changed)
        with open(changed, "r+b") as f:
            f.seek(100)
            f.write(b"overwritten in place")
        stray = os.path.join(os.path.dirname(first_file(toolchain, "compiler-", ".jar")), "stray.jar")
        with open(stray, "wb") as f:
            f.write(b"x")

        bake(env, "--rerun-tasks")
        after = snapshot(toolchain)
        changed_rel = os.path.relpath(changed, toolchain)

        rewritten = sorted(p for p in before if p != changed_rel and after.get(p) != before[p])
        if rewritten:
            failures.append("내용이 같은 파일 %d개가 다시 쓰였다(예: %s) — 열어 둔 데몬이 죽는다" % (len(rewritten), rewritten[0]))
        if after.get(changed_rel, (None,))[0] == before[changed_rel][0]:
            failures.append("내용이 다른 파일을 같은 inode 에 덮어썼다: %s" % changed_rel)
        elif digest(changed) != original:
            failures.append("내용이 다른 파일이 원본으로 돌아오지 않았다: %s" % changed_rel)
        elif after[changed_rel][2] != before[changed_rel][2]:
            failures.append("바꿔 쓴 파일의 권한이 달라졌다: %s" % changed_rel)
        if os.path.exists(stray):
            failures.append("목록에 없는 파일이 남았다: %s" % os.path.relpath(stray, toolchain))
        leftovers = sorted(p for p in after if os.path.basename(p).startswith(TEMP_PREFIX))
        if leftovers:
            failures.append("임시 파일이 남았다: %s" % leftovers[0])

        count = len(before)

    for line in failures:
        print("실패  " + line)
    if failures:
        return 1
    print("통과  공유 툴체인 다시 굽기 — 같은 내용 %d개는 제자리, 다른 내용 1개만 새 inode" % (count - 1))
    return 0


if __name__ == "__main__":
    sys.exit(main())
