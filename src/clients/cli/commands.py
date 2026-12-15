import json
import os
import re
import time

from clients.sdk.client import (
    Reply, UsageError, absolute, arguments, error, object_of, open_viewer, previews_of, respond, wait_view,
)


def positional(args):
    if not args or not args[0]:
        raise UsageError
    return args[0]


def target_path(value, only_existing=True):
    if value.startswith("/") or (only_existing and not os.path.exists(value)):
        return value
    return absolute(value, existing=False) or "/" + os.path.basename(value)


def body(fields, literals=None, by=True):
    if by:
        fields = dict(fields, by=os.environ.get("PREVUE_BY") or "cli")
    encoded = [json.dumps(fields, ensure_ascii=False)[1:-1]] if fields else []
    encoded.extend(f'{json.dumps(k)}:{value}' for k, value in (literals or {}).items())
    return "{" + ",".join(encoded) + "}"


def transformed(result, viewer="", shown=None):
    value, code = wait_view(result.text, viewer, shown)
    return respond(value, result.code or code) if isinstance(value, dict) else Reply(value, result.code or code)


def show(client, args, start_reply=None):
    target = target_path(positional(args))
    index, params, timeout = "null", {}, "30"
    for name, value in arguments(args[1:], {"--index", "--param", "--timeout"}, {"--detail"}):
        if name == "--index":
            index = value
        elif name == "--param":
            key, eq, param = value.partition("=")
            if not eq:
                return Reply("", 1)
            params[key] = param
        elif name == "--timeout":
            timeout = value.removesuffix("s")
        elif name == "--detail":
            os.environ["PREVUE_DETAIL"] = "1"
        else:
            raise UsageError
    if not re.fullmatch(r"[1-9][0-9]*", timeout):
        raise UsageError
    timeout = min(int(timeout), 110)
    if client.needs_start(target):
        return start_reply or start_for(client, args, target, timeout)
    result = client.post("/show", body({"target": target, "params": params}, {"index": index}))
    if not result.code:
        client.mark_recent()
    if result.code == 3 and os.path.isfile(target):
        return start_reply or start_for(client, args, target, timeout)
    shown = object_of(result.text)
    if start_reply and shown:
        shown["started"] = True
        if object_of(start_reply.text).get("opened") is False:
            shown["opened"] = False
        result = respond(shown, result.code)
    if result.code != 3 and shown.get("board"):
        result = client.post("/wait", body({"files": [target], "timeoutMs": timeout * 1000}, by=False))
        if result.code != 3:
            return transformed(result, client.viewer(), shown)
    return result


def start_for(client, args, target, timeout):
    reply, attempted = client.start_for(target, timeout)
    return show(client, args, start_reply=reply) if attempted else reply


def previews(client, args):
    file, of = "", ""
    for name, value in arguments(args, {"--of"}, set()):
        if name:
            of = value
        elif value.startswith("-"):
            raise UsageError
        else:
            file = value
    if of:
        for _ in range(50):
            out = client.post("/previews", body({"of": of}, by=False))
            if out.code or object_of(out.text).get("ready") is not False:
                break
            time.sleep(0.2)
        data = object_of(out.text)
        return respond(*previews_of(data, of, out.code)) if data else Reply(out.text, out.code or 1)
    return client.post("/previews", body({"file": target_path(positional([file]), False)}, by=False))


def open_command(client, args):
    if client.get("/status", 2)[2]:
        return client.unreachable()
    url = client.viewer()
    out = {"ok": True, "viewer": url}
    if not open_viewer(url, os.environ.get("NO_OPEN") == "1"):
        out.update(opened=False, message="This shell can't open a browser — give the person the viewer address as a link")
    return respond(out)


def status(client, args):
    raw, _, code = client.get("/status")
    if code:
        return client.unreachable()
    return Reply(client.with_servers(raw))


def board(client, args):
    raw, _, code = client.get("/board")
    return client.unreachable() if code else Reply(raw)


def close(client, args):
    return client.post("/close", body({"target": target_path(positional(args))}))


def card(client, args):
    index = positional(args)
    if any(arg != "--force" for arg in args[1:]):
        raise UsageError
    return client.post("/card", body({"force": "--force" in args[1:]}, {"index": index}))


def focus(client, args):
    index = positional(args)
    names = {"--size": "size", "--device": "device", "--system-ui": "systemUi", "--edge-to-edge": "edgeToEdge",
             "--orientation": "orientation"}
    data = dict.fromkeys(names.values())
    data.update(interactive=True, folded=False)
    for name, value in arguments(args[1:], names, {"--on", "--off", "--folded"}):
        if name in names:
            data[names[name]] = value
        elif name == "--folded":
            data["folded"] = True
        elif name:
            data["interactive"] = name == "--on"
        else:
            raise UsageError
    return client.post("/focus", body(data, {"index": index}))


def reload(client, args):
    return client.post("/reload", body({"files": [target_path(f, False) for f in args]}))


def wait(client, args):
    files, timeout = [], 30
    for name, value in arguments(args, {"--timeout"}, {"--detail"}):
        if name == "--timeout":
            try:
                timeout = min(int(value.removesuffix("s")), 110)
            except ValueError:
                raise UsageError from None
        elif name == "--detail":
            os.environ["PREVUE_DETAIL"] = "1"
        elif value.startswith("-"):
            raise UsageError
        else:
            files.append(target_path(value, False))
    return transformed(client.post("/wait", body({"files": files, "timeoutMs": timeout * 1000}, by=False)))


def render(client, args):
    fresh, at = False, "null"
    for name, value in arguments(args, {"--at"}, {"--fresh"}):
        if name == "--at":
            at = value.removesuffix("ms")
        elif name:
            fresh = True
        else:
            raise UsageError
    return client.post("/render", body({"fresh": fresh}, {"at": at}))


def touch(client, args):
    action, settle, at, thumb, coordinates = "tap", True, "", False, []
    for name, value in arguments(args, {"--at"}, {"--no-settle", "--thumb"}):
        if name == "--at":
            at = value
        elif name == "--no-settle":
            settle = False
        elif name == "--thumb":
            thumb = True
        elif value in {"tap", "press", "drag", "release", "long"}:
            action = value
        else:
            coordinates.append(value)
    data = {"type": action, "settle": settle}
    if at:
        if coordinates or thumb:
            raise UsageError
        return client.post("/touch", body(dict(data, at=at)), conflict=2)
    if len(coordinates) != 2:
        raise UsageError
    return client.post("/touch", body(dict(data, thumb=thumb), dict(zip(("x", "y"), coordinates))))


def scroll(client, args):
    data, amount = {"horizontal": False, "at": None, "until": None}, None
    for name, value in arguments(args, {"--at", "--until"}, {"--horizontal"}):
        if name:
            if name == "--until" and not value:
                raise UsageError
            data[name[2:]] = value
        elif amount is None and re.fullmatch(r"-?((0|[1-9][0-9]*)(\.[0-9]*)?|\.[0-9]+)", value):
            amount = re.sub(r"^(-?)\.", r"\g<1>0.", value)
            if amount.endswith("."):
                amount += "0"
        else:
            raise UsageError
    return client.post("/scroll", body(data, {"screens": amount} if amount is not None else {}), conflict=2)


def type_text(client, args):
    if len(args) != 1:
        raise UsageError
    return client.post("/type", body({"text": args[0]}))


def selection(client, args):
    if any(arg != "--ref" for arg in args):
        raise UsageError
    raw, status, code = client.get("/selection", fail=False)
    if code:
        return error(f"Couldn't reach the server ({client.base})", 3)
    if status != "200":
        return Reply(raw, 1)
    return Reply(object_of(raw)["ref"] if args else raw)


COMMANDS = {name: handler for name, handler in [
    ("show", show), ("previews", previews), ("open", open_command), ("status", status), ("board", board),
    ("close", close), ("card", card), ("focus", focus), ("reload", reload), ("wait", wait), ("render", render),
    ("touch", touch), ("scroll", scroll), ("type", type_text), ("selection", selection),
]}
