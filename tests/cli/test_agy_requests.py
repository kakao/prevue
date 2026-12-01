import json
import os
import sys
import tempfile
import time
import unittest
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "plugin" / "cli"))

import agy_requests as agy


class FileRequestsTest(unittest.TestCase):
    def setUp(self):
        home = tempfile.TemporaryDirectory()
        self.addCleanup(home.cleanup)
        self.folder = Path(home.name)
        self.ticket = "8791-10000000-0000-0000-0000-000000000001"
        self.register(self.ticket)

    def register(self, ticket):
        path = self.folder / f"daemon-{ticket}"
        path.touch()
        return path

    def respond(self, ticket, count, answer=True, identity=None, recent=None):
        pending = f"request-{ticket}-*"
        seen = []
        deadline = time.monotonic() + 1
        while len(seen) < count and time.monotonic() < deadline:
            for ready in self.folder.glob(pending):
                claimed = ready.with_suffix(".claimed")
                ready.replace(claimed)
                request = json.loads(claimed.read_text())
                claimed.unlink()
                seen.append(request["body"])
                body = identity if request["operation"] == "identify" else request["body"]
                if answer:
                    response = ready.with_name(ready.name.replace("request-", "response-", 1))
                    tmp = response.with_suffix(".tmp")
                    tmp.write_text(json.dumps({"code": 200, "body": body, "recent": recent}))
                    tmp.replace(response)
            time.sleep(0.005)
        return seen

    def test_parallel_calls_get_their_own_response(self):
        with ThreadPoolExecutor() as pool:
            worker = pool.submit(self.respond, self.ticket, 2)
            calls = [pool.submit(agy.exchange, self.folder, self.ticket, "show", {"target": name}, 1)
                     for name in ("one", "two")]
            self.assertEqual([call.result()["body"]["target"] for call in calls], ["one", "two"])
            self.assertCountEqual(worker.result(), [{"target": "one"}, {"target": "two"}])

    def test_unclaimed_request_is_cancelled_before_fallback(self):
        self.assertIsNone(agy.exchange(self.folder, self.ticket, "show", {}, 0.05))
        self.assertEqual(list(self.folder.glob("request-*")), [])

    def test_claimed_request_without_response_cannot_fallback(self):
        with ThreadPoolExecutor() as pool:
            worker = pool.submit(self.respond, self.ticket, 1, answer=False)
            with self.assertRaises(agy.OutcomeUnknown):
                agy.exchange(self.folder, self.ticket, "show", {}, 0.15)
            self.assertEqual(worker.result(), [{}])

    def test_restarted_server_never_claims_old_ticket(self):
        old = self.folder / f"daemon-{self.ticket}"
        stale = time.time() - agy.LEASE_SECONDS - 1
        os.utime(old, (stale, stale))
        new_ticket = "8791-20000000-0000-0000-0000-000000000002"
        self.register(new_ticket)
        self.assertEqual(agy.registrations(self.folder), [("8791", new_ticket)])
        self.assertIsNone(agy.exchange(self.folder, self.ticket, "show", {}, 0.1))
        self.assertEqual(list(self.folder.glob("request-*")), [])


    def installation(self):
        install = self.folder / "plugin"
        install.mkdir()
        (install / "VERSION").write_text("1")
        return install

    def identity(self, install, port, module):
        return {"port": port, "root": str(install), "version": "1", "module": module, "modules": [module]}

    def test_restart_picks_responding_daemon_with_both_registrations_fresh(self):
        install = self.installation()
        new_ticket = "8791-00000000-0000-0000-0000-000000000000"
        self.register(new_ticket)
        with ThreadPoolExecutor() as pool:
            worker = pool.submit(self.respond, new_ticket, 1, True, self.identity(install, 8791, ":app"))
            port, ticket, _ = agy.discover(self.folder, install, ":app", "", 0.3)
            self.assertEqual((port, ticket), ("8791", new_ticket))
            self.assertEqual(worker.result(), [{}])

    def test_wait_does_not_select_another_app_when_target_is_unconfirmed(self):
        install = self.installation()
        reported = "8792-00000000-0000-0000-0000-000000000000"
        self.register(reported)
        with ThreadPoolExecutor() as pool:
            worker = pool.submit(self.respond, reported, 1, True, self.identity(install, 8792, ":other"), 8791)
            with self.assertRaises(agy.IncompleteDiscovery):
                agy.discover(self.folder, install, "", "", 0.3)
            self.assertEqual(worker.result(), [{}])

    def test_selection_uses_identification_without_waiting_for_full_status(self):
        install = self.installation()
        recent = "8792-00000000-0000-0000-0000-000000000000"
        self.register(recent)
        with ThreadPoolExecutor() as pool:
            first = pool.submit(self.respond, self.ticket, 1, True, self.identity(install, 8791, ":app"), 8792)
            second = pool.submit(self.respond, recent, 1, True, self.identity(install, 8792, ":other"), 8792)
            port, ticket, _ = agy.discover(self.folder, install, "", "", 0.3)
            self.assertEqual((port, ticket), ("8792", recent))
            self.assertEqual(first.result(), [{}])
            self.assertEqual(second.result(), [{}])
