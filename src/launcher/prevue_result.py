import json

LOOP = ("show", "wait", "reload", "render", "card", "warmup", "setup")
DRAWS = ("show", "wait", "board", "card", "reload", "render", "focus", "touch", "scroll", "type", "start")
IMAGE = ("rendered", "fresh")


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
        return "NoServer"
    return "Done" if rc == 0 and d.get("ok") is not False else "Failed"


def sealed(cmd, rc, text):
    body = text.strip()
    lead, _, last = body.rpartition("\n")
    for before, part in (("", body), (lead, last)):
        try:
            d = json.loads(part)
        except ValueError:
            continue
        if not isinstance(d, dict):
            break
        judged = cmd not in DRAWS or all(key in d for key in IMAGE)
        if d.get("exitCode") == rc and judged:
            return before, d
        head = {"ok": d.pop("ok")} if "ok" in d else {}
        if cmd in LOOP:
            head["outcome"] = outcome(dict(d, **head), rc)
            d.pop("outcome", None)
        d.pop("exitCode", None)
        image = {key: d.pop(key, None) for key in IMAGE} if cmd in DRAWS else {}
        return before, dict(head, exitCode=rc, **image, **d)
    return text, None


def envelope(cmd, rc, text):
    lead, data = sealed(cmd, rc, text)
    return lead if data is None else (lead + "\n" if lead else "") + json.dumps(data, ensure_ascii=False) + "\n"


def exit_code(data, status):
    return data["exitCode"] if "exitCode" in data else int(status != "200")


def placed(data, **more):
    cards = {"cards": data["cards"]} if "cards" in data else {}
    return {**{key: value for key, value in data.items() if key != "cards" and key not in more}, **more, **cards}
