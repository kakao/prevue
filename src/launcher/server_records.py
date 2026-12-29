"""서버 기록(<PREVUE_HOME>/servers/server-<포트>.pid)이 살아 있는 서버를 가리키는가. 실행기가 부르고, 단위 테스트는 관찰을 주입해 state 를 부른다.

기록은 서버가 끝나도 남는다. pid 는 재부팅하면 처음부터 다시 나눠 주고 같은 부팅에서도 돌아오므로, 기록의 pid 가 지금은 남의 프로세스일 수 있다 —
kill -0 만 보면 그것을 산 서버로 읽는다(실측 2026-10-05: 재부팅 뒤 기록의 pid 419 가 root 의 systemsoundserverd 라 EPERM,
다른 기록의 pid 68030 은 같은 사용자의 Chrome 헬퍼라 성공. 끝나고 거두기 전의 좀비에도 성공한다). 그래서 그 pid 의 명령줄이 그 포트의 서버인지 본다.
Codex 샌드박스는 ps 실행을 막고 밖의 프로세스에 kill -0 을 EPERM 으로 거부해 무엇인지 알 수 없다(실측) — 그때만 기록을 쓴 시각이
이번 부팅 전인지 본다. 그래도 모르면 죽었다고 단정하지 않는다 — 산 서버를 죽은 것으로 보면 같은 자리에 둘째 서버를 띄워
힙 두 벌이 겹치고 로그를 덮어쓴다. macOS 기본 python3(3.9)에서 돈다.
"""

import os
import re
import sys

if not __package__:
    sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
from launcher import host

SERVER_MAIN = "prevue.server.MainKt"
BOOT_SLACK = 60
RECORD = re.compile(r"^server-(\d+)\.pid$")


def before_boot(mtime, boot):
    return boot is not None and mtime is not None and mtime < boot - BOOT_SLACK


def ours(command, port):
    """그 명령줄이 그 포트의 서버인가. 포트까지 본다 — 끝난 서버의 pid 를 다른 자리의 서버가 물려받을 수 있다.
    실행기가 --port 를 늘 넘기고 Respawn 도 인자를 그대로 잇는다. 좀비는 <defunct> 라 여기서 걸러진다.
    포트는 수로 견준다 — --port 08792 도 8792 자리다(서버는 toInt, curl 도 10진으로 읽는다). 글자로 견주면 그 산 서버가 죽은 것이 된다."""
    words = command.split()
    return SERVER_MAIN in words and any(a == "--port" and b.isdecimal() and int(b) == port for a, b in zip(words, words[1:]))


def record_identity(text):
    words = text.split()
    if not words or len(words) > 2 or not all(len(word) <= limit and word.isdecimal()
                                                for word, limit in zip(words, (10, 19))):
        return None, None
    pid = int(words[0])
    return (pid, int(words[1]) if len(words) == 2 else None) if 0 < pid <= 0xffffffff else (None, None)


def state(pid_text, port, mtime, boot, kill=host.processes.signal0, command=host.command_of):
    """기록 하나 — "server"(그 포트의 서버임을 명령줄로 봤다) · "unknown"(프로세스는 있는데 무엇인지 못 봤다) ·
    "gone"(죽었다 — pid 가 없거나 남의 것) · "stale"(무엇인지 못 봤지만 이번 부팅 전에 쓴 기록이다).
    명령줄을 읽을 수 있으면 그것이 답이다. 쓴 시각은 시계를 고치거나 NFS 처럼 다른 시계로 찍히면 어긋나 마지막에만 본다."""
    pid, recorded_start = record_identity(pid_text)
    if pid is None:
        return "gone"
    if kill(pid) == "esrch":
        return "gone"
    if recorded_start is not None:
        started = host.process_start(pid)
        if started is not None and started != recorded_start:
            return "gone"
    cmd = command(pid)
    if cmd is not None:
        return "server" if ours(cmd, port) else "gone"
    if kill(pid) == "esrch":
        return "gone"
    return "stale" if before_boot(mtime, boot) else "unknown"


def sweep(path, boot):
    """부팅 전에 쓴 죽은 기록을 지운다. 옆으로 옮긴 뒤 다시 본다 — 그 사이 같은 자리에 서버를 띄워 새로 썼으면
    (start 의 echo · 서버의 Respawn.writePid) 되돌린다. 산 서버의 기록은 지우지 않는다."""
    aside = "%s.%d.gone" % (path, os.getpid())
    try:
        os.rename(path, aside)
    except OSError:
        return
    try:
        fresh = not before_boot(os.stat(aside).st_mtime, boot)
    except OSError:
        fresh = True
    if fresh:
        try:
            os.link(aside, path)
        except FileExistsError:
            pass
        except OSError:
            if not os.path.exists(path):
                try:
                    os.rename(aside, path)
                except OSError:
                    pass
                return
    try:
        os.unlink(aside)
    except OSError:
        pass


def scan(server_dir, ports=None, boot=None, kill=host.processes.signal0, command=host.command_of, clean=False):
    """[(포트, 상태)] — 살아 있는 서버를 가리킬 수 있는 기록(server · unknown)만. ports(문자열 집합)를 주면 그 포트만 본다.
    포트는 기록 이름의 글자 그대로다 — 실행기가 기록 이름으로 포트를 찾는다(08792 를 8792 로 주면 못 찾는다).
    clean 이면 부팅 전에 쓴 기록 중 죽은 것이 확실한 것(gone)을 지운다 — 쌓인 기록마다 실행기가 서버에 연결한다(실측 57개에 2초).
    pid 를 못 봐 시각으로만 죽었다고 본 것(stale)은 남긴다 — 그 판정은 시계에 기댄다."""
    out = []
    try:
        names = sorted(os.listdir(server_dir))
    except OSError:
        return out
    for name in names:
        m = RECORD.match(name)
        if not m or (ports is not None and m.group(1) not in ports):
            continue
        port, path = int(m.group(1)), os.path.join(server_dir, name)
        try:
            mtime = os.stat(path).st_mtime
            text = host.read_pid_file(path)
        except OSError:
            continue
        try:
            s = state(text, port, mtime, boot, kill, command)
        except Exception:
            s = "unknown"
        if s in ("server", "unknown"):
            out.append((m.group(1), s))
        elif clean and s == "gone" and before_boot(mtime, boot):
            sweep(path, boot)
    return out
