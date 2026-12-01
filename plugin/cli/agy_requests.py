"""File requests for the agy sandbox, scoped to a repository."""
import hashlib
import json
import os
import re
import sys
import time
import uuid
from concurrent.futures import ThreadPoolExecutor
from contextlib import suppress
from pathlib import Path

import prevue_plan

REGISTRATION = re.compile(r"daemon-([0-9]+)-([a-f0-9-]{36})")
LEASE_SECONDS = 4


class Unavailable(Exception):
    pass


class OutcomeUnknown(Exception):
    pass


class IncompleteDiscovery(Exception):
    pass


def directory(home, project):
    return Path(home) / "agy" / hashlib.sha256(os.fsencode(os.path.realpath(project))).hexdigest()


def registrations(folder):
    records = []
    for path in sorted(folder.iterdir()):
        match = REGISTRATION.fullmatch(path.name)
        if not match:
            continue
        if registration_is_live(path):
            records.append((match[1], "-".join(match.groups())))
    return records


def registration_is_live(path):
    try:
        return time.time() - path.lstat().st_mtime < LEASE_SECONDS
    except FileNotFoundError:
        return False


def exchange(folder, ticket, operation, payload, timeout):
    registration = folder / f"daemon-{ticket}"
    if not registration_is_live(registration):
        return None
    request_id = uuid.uuid4().hex
    ready = folder / f"request-{ticket}-{request_id}"
    staging = folder / f".request-{ticket}-{request_id}"
    response = folder / f"response-{ticket}-{request_id}"
    try:
        with staging.open("x", encoding="utf-8") as stream:
            json.dump({"operation": operation, "body": payload}, stream, ensure_ascii=False)
        staging.replace(ready)
    except OSError as error:
        with suppress(OSError):
            staging.unlink(missing_ok=True)
        raise Unavailable from error
    end = time.monotonic() + timeout
    try:
        while time.monotonic() < end:
            try:
                with response.open(encoding="utf-8") as stream:
                    result = json.load(stream)
                if not isinstance(result.get("code"), int) or not isinstance(result.get("body"), dict):
                    raise ValueError("Invalid preview response")
                return result
            except FileNotFoundError:
                if not registration_is_live(registration):
                    break
                time.sleep(0.025)
    except (AttributeError, OSError, ValueError) as error:
        raise OutcomeUnknown from error
    finally:
        with suppress(OSError):
            response.unlink(missing_ok=True)
    try:
        ready.unlink()
    except OSError as error:
        raise OutcomeUnknown from error
    return None


def identify(folder, port, ticket, timeout):
    try:
        result = exchange(folder, ticket, "identify", {}, timeout)
    except OutcomeUnknown:
        return None
    if result and result["code"] == 200 and str(result["body"].get("port")) == port:
        return port, ticket, result["body"], result.get("recent")
    return None


def discover(folder, install, module, only_port, timeout):
    try:
        records = [(port, ticket) for port, ticket in registrations(folder) if not only_port or port == only_port]
        with ThreadPoolExecutor(max_workers=8) as pool:
            probes = pool.map(lambda item: identify(folder, *item, timeout), records)
            results = {item[0]: item for item in probes if item}
    except OSError as error:
        raise Unavailable from error
    if set(results) != {port for port, _ in records}:
        raise IncompleteDiscovery
    lines = [port + "\t" + json.dumps(body, ensure_ascii=False) for port, _, body, _ in results.values()]
    owned = prevue_plan.own(lines, install)
    recent = next((str(value) for _, _, _, value in results.values() if value is not None), "")
    port = prevue_plan.seat(owned, module, recent=recent)
    if not port:
        raise Unavailable
    return port, results[port][1], owned


def main(args):
    action, home, project, *values = args
    folder = directory(home, project)
    if action == "directory":
        print(folder)
        return 0
    try:
        if action == "discover":
            install, module, only_port, operation = values
            port, ticket, owned = discover(folder, install, module, only_port, 2)
            selection = {"port": port, "ticket": ticket}
            if operation == "status":
                result = exchange(folder, ticket, "status", {}, 5)
                if result is None or result["code"] != 200:
                    raise IncompleteDiscovery
                status = json.dumps(result["body"], ensure_ascii=False)
                selection["status"] = prevue_plan.with_daemons(status, owned)
            print(json.dumps(selection, ensure_ascii=False))
            return 0
        ticket, operation, payload = values
        result = exchange(folder, ticket, operation, json.loads(payload), 120)
        if result is not None:
            print(json.dumps(result["body"], ensure_ascii=False))
            return 0 if result["code"] == 200 else 1
    except (Unavailable, OSError):
        return 3
    except IncompleteDiscovery:
        print('{"ok":false,"error":"Could not confirm the preview server for this project. Try prevue status again."}')
        return 1
    except OutcomeUnknown:
        print('{"ok":false,"error":"The preview server did not confirm the request. Check its status before trying again."}')
        return 1
    return 3


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
