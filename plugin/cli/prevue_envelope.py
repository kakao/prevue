import json
import os
import sys

LOOP = ("show", "wait", "reload", "render", "card", "warmup", "setup")


def outcome(d, rc):
    if d.get("outcome"):
        return d["outcome"]
    slot = d.get("nextCall") if isinstance(d.get("nextCall"), dict) else {}
    if d.get("needsEscalation"):
        return "NeedsEscalation"
    if slot.get("choose") or d.get("need") == "choose":
        return "NeedsChoice"
    if d.get("ask"):
        return "NeedsApproval"
    if d.get("tell") or d.get("networkBlocked"):
        return "Blocked"
    if rc == 3:
        return "NoDaemon"
    if d.get("failure") == "COMPILE" or (d.get("compile") or {}).get("ok") is False:
        return "CompileFailed"
    if d.get("pending"):
        return "Pending"
    if d.get("skipped"):
        return "Skipped"
    return "Done" if rc == 0 and d.get("ok") is not False else "Failed"


def envelope(cmd, rc, text):
    body = text.strip()
    lead, _, last = body.rpartition("\n")
    for before, part in (("", body), (lead, last)):
        try:
            d = json.loads(part)
        except ValueError:
            continue
        if not isinstance(d, dict):
            break
        head = {"ok": d.pop("ok")} if "ok" in d else {}
        if cmd in LOOP:
            head["outcome"] = outcome(dict(d, **head), rc)
            d.pop("outcome", None)
        head["exitCode"] = rc
        return (before + "\n" if before else "") + json.dumps(dict(head, **d), ensure_ascii=False) + "\n"
    return text


if __name__ == "__main__":
    command, code, path = sys.argv[1], int(sys.argv[2]), sys.argv[3]
    with open(path, encoding="utf-8", errors="replace") as f:
        text = f.read()
    try:
        wrapped = envelope(command, code, text)
    except Exception:
        wrapped = text
    sys.stdout.write(wrapped)
    os.unlink(path)
