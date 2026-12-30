import json
from pathlib import Path
import tempfile
import unittest
from unittest import mock

import cli_source  # noqa: F401
from clients.agent import commands
from clients.agent.contract import validate
from clients.agent.discovery import Target, discover
from launcher import prevue_plan as plan
from launcher.lifecycle import Launcher
from launcher.locations import ROOT
from launcher.seats import Seats, repo_key


class Repositories(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.home = Path(folder.name).resolve()
        (self.home / "servers").mkdir()
        self.one, self.two = self.repository("one"), self.repository("two")
        self.live, self.asked, self.rejected = {}, [], set()
        for patched in (mock.patch.dict("os.environ", {"PREVUE_HOME": str(self.home), "PREVUE_PORT": "", "NO_OPEN": "1", "CODEX_SANDBOX": "", "ANTIGRAVITY_AGENT": ""}),
                        mock.patch.object(Seats, "request", self.request), mock.patch.object(Seats, "unauthenticated", return_value=[]),
                        mock.patch.object(Seats, "alive", side_effect=lambda ports=None, clean=False: [(port, "server") for port in self.live])):
            patched.start()
            self.addCleanup(patched.stop)

    def repository(self, name):
        root = self.home / name
        for module in ("app", "lib"):
            source = root / module / "src/main/kotlin"
            source.mkdir(parents=True)
            (root / module / "build.gradle.kts").touch()
            (source / "Card.kt").write_text(f"package {module}\n@Preview\nfun CardPreview() {{}}\n")
        (root / "settings.gradle.kts").write_text('include(":app", ":lib")')
        (root / "gradlew").touch(0o755)
        return root

    def serve(self, port, root, module=":app"):
        self.live[port] = json.dumps({"overlay": f"/h/.prevue/projects/{repo_key(root)}/server/o", "root": str(ROOT), "repo": str(root),
                                      "version": plan.checkout_version(str(ROOT)), "module": module, "modules": [module]})
        (self.home / "servers" / f"server-{port}.pid").write_text("1")

    def request(self, port, path, _timeout, _body=None, fail=False):
        self.asked.append((str(port), path))
        if port in self.rejected:
            return "", "401", 22
        if port not in self.live:
            return "", "000", 7
        return (self.live[port] if path == "/status" else '{"ok":true,"outcome":"BoardDone","exitCode":0,"tab":"opened","cards":[]}'), "200", 0

    def card(self, root, module="app"):
        return str(root / module / "src/main/kotlin/Card.kt")


class Discovery(Repositories):
    def find(self, command, port="", cwd="/", **given):
        launcher = Launcher(commands.call_of(cwd, {})._replace(port_base=8791))
        found = discover(launcher, command, validate(command, given), port)
        return found if isinstance(found, Target) else json.loads(found.text)

    def test_each_repository_gets_its_own_server(self):
        self.serve("9101", self.one)
        self.serve("9201", self.two)
        for root, port in ((self.one, "9101"), (self.two, "9201")):
            for given in ({"project": str(root)}, {"cwd": str(root)}):
                with self.subTest(given):
                    self.assertEqual(self.find("board", **given), Target(port, repo_key(root)))
            self.assertEqual(self.find("show", target=self.card(root)), Target(port, repo_key(root)))

    def test_an_explicit_port_asks_no_server_and_carries_no_repository(self):
        self.serve("9101", self.one)
        self.assertEqual(self.find("show", "9300", target=self.card(self.one)), Target("9300", "", True))
        self.assertEqual(self.asked, [])

    def test_a_module_another_server_draws_gets_a_free_seat(self):
        self.serve("9101", self.one)
        target = self.find("show", target=self.card(self.one, "lib"))
        self.assertEqual(target.key, repo_key(self.one))
        self.assertNotIn(target.port, self.live)

    def test_without_a_repository_only_a_single_server_is_taken(self):
        self.assertIn("No running server", self.find("board")["error"])
        self.serve("9101", self.one)
        self.assertEqual(self.find("board"), Target("9101"))
        self.serve("9201", self.two)
        self.assertEqual([server["port"] for server in self.find("board")["servers"]], [9101, 9201])

    def test_a_project_that_is_no_repository_never_falls_back(self):
        self.serve("9101", self.one)
        self.assertIn("No Gradle repository", self.find("stop", project=str(self.home))["error"])
        self.assertEqual(self.asked, [])


class ShowTarget(Repositories):
    def show(self, port="", **given):
        with mock.patch.object(Launcher, "start_for", return_value=({"ok": False, "missing": ["dump"]}, 3, None)) as start:
            answer = commands.run("show", validate("show", given), commands.call_of("/", {}), port)
        return answer, start

    def shows(self):
        return [port for port, path in self.asked if path == "/show"]

    def test_a_running_server_is_asked_once_and_nothing_starts(self):
        self.serve("9101", self.one)
        self.serve("9201", self.two)
        answer, start = self.show(target=self.card(self.two))
        self.assertEqual((self.shows(), answer.data["viewer"]), (["9201"], "http://127.0.0.1:9201/"))
        start.assert_not_called()

    def test_another_module_starts_without_asking_the_server_that_draws_something_else(self):
        self.serve("9101", self.one)
        for port, explicit in (("", ""), ("9101", "9101")):
            with self.subTest(port=port):
                _, start = self.show(port, target=self.card(self.one, "lib"), index=2)
                self.assertNotIn("9101", self.shows())
                self.assertEqual((start.call_count, start.call_args.kwargs["explicit_port"], start.call_args.kwargs["index"]), (1, explicit, 2))

    def test_a_name_that_matches_several_previews_starts_nothing(self):
        answer, start = self.show(target="CardPreview", project=str(self.one))
        self.assertEqual(sorted(answer.data["candidates"]), ["app.CardKt.CardPreview", "lib.CardKt.CardPreview"])
        start.assert_not_called()

    def test_a_rejected_authentication_starts_nothing_and_asks_no_other_server(self):
        self.serve("9101", self.one)
        self.serve("9201", self.two)
        self.rejected = {"9101"}
        for given in ({"target": self.card(self.one)}, {"target": "app.CardKt.CardPreview", "project": str(self.one)}):
            with self.subTest(given):
                answer, start = self.show("9101", **given)
                self.assertEqual((answer.data["authenticationFailed"], answer.code), (True, 3))
                start.assert_not_called()
        self.assertEqual({port for port, _ in self.asked}, {"9101"})


if __name__ == "__main__":
    unittest.main()
