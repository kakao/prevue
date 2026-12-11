#!/usr/bin/env python3
import argparse
import json
import os
import subprocess
import sys
import xml.etree.ElementTree as ET

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DAEMON_DIR = os.path.join(ROOT, "plugin", "daemon")
XML_PATH = os.path.join(DAEMON_DIR, "daemon", "build", "test-results", "integrationTest", "TEST-prevue.daemon.MotionProbe.xml")
PREFIX = "MOTION_PROBE_JSON:"


def gradle_jdk():
    script = os.path.join(ROOT, "tools", "lint", "gradle_jdk.py")
    out = subprocess.check_output([sys.executable, script], cwd=ROOT, text=True).strip()
    return out or os.environ.get("JAVA_HOME", "")


def main():
    parser = argparse.ArgumentParser(description="데몬 안 탭·크기 바꾸기 모션 N프레임 정착 계측")
    parser.add_argument("--frames", type=int, default=60, help="계측 프레임 수(기본 60)")
    parser.add_argument("--scenario", default=None, help="특정 테스트 메서드 이름 필터")
    args = parser.parse_args()

    test_filter = "prevue.daemon.MotionProbe"
    if args.scenario:
        test_filter = f"{test_filter}.{args.scenario}"

    env = os.environ.copy()
    jdk = gradle_jdk()
    if jdk:
        env["JAVA_HOME"] = jdk

    cmd = [
        "./gradlew",
        ":daemon:integrationTest",
        "-Pmanual",
        "--tests",
        test_filter,
        f"-Dprevue.probe.frames={args.frames}",
        "--rerun",
        "--console=plain",
    ]
    proc = subprocess.run(cmd, cwd=DAEMON_DIR, env=env, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True)
    lines = proc.stdout.splitlines()
    if os.path.isfile(XML_PATH):
        tree = ET.parse(XML_PATH)
        for node in tree.getroot().iter("system-out"):
            if node.text:
                lines.extend(node.text.splitlines())

    results = []
    for line in lines:
        if PREFIX in line:
            payload = line.split(PREFIX, 1)[1].strip()
            results.append(json.loads(payload))

    if proc.returncode != 0 or not results:
        print(proc.stdout, file=sys.stderr)
        sys.exit(proc.returncode or 1)

    for row in results:
        print(json.dumps(row, ensure_ascii=False))


if __name__ == "__main__":
    main()
