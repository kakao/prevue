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

    def respond(self, ticket, count, answer=True):
        pending = f"request-{ticket}-*"
        seen = []
        deadline = time.monotonic() + 1
        while len(seen) < count and time.monotonic() < deadline:
            for ready in self.folder.glob(pending):
                claimed = ready.with_suffix(".claimed")
                ready.replace(claimed)
                body = json.loads(claimed.read_text())["body"]
                claimed.unlink()
                seen.append(body)
                if answer:
                    response = ready.with_name(ready.name.replace("request-", "response-", 1))
                    tmp = response.with_suffix(".tmp")
                    tmp.write_text(json.dumps({"code": 200, "body": body}))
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
        self.assertEqual(agy.registrations(self.folder), {"8791": new_ticket})
        self.assertIsNone(agy.exchange(self.folder, self.ticket, "show", {}, 0.1))
        self.assertEqual(list(self.folder.glob("request-*")), [])
