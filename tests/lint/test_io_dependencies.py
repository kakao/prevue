from pathlib import Path
import sys
import unittest

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "tools/lint"))
from io_dependencies import agent_imports, graph_errors, surface_errors


class IoDependencies(unittest.TestCase):
    def graph(self):
        def scopes(*targets):
            return {"compileClasspath": list(targets), "runtimeClasspath": list(targets)}

        graph = {
            ":app": scopes(":inbound:http", ":core", ":inbound:watcher", ":outbound", ":json"),
            ":inbound:http": scopes(":core", ":json"),
            ":outbound": scopes(":json", ":core"),
            ":core": scopes(),
            ":json": scopes(),
            ":inbound:watcher": scopes(),
        }
        graph[":inbound:http"]["compileClasspath"] = [":core:apiSurface", ":json"]
        return graph

    def test_only_http_compiles_against_the_restricted_core(self):
        self.assertEqual([], list(graph_errors(self.graph())))
        for source, target in [
            (":inbound:http", ":outbound"), (":inbound:watcher", ":outbound"),
            (":core", ":inbound:http"), (":core", ":inbound:watcher"),
            (":inbound:http", "file:core.jar"), (":app", ":fake"), (":outbound", ":inbound:http"),
        ]:
            for scope in ("compileClasspath", "runtimeClasspath"):
                with self.subTest(source=source, target=target, scope=scope):
                    graph = self.graph()
                    graph[source][scope].append(target)
                    (owner, reason), = graph_errors(graph)
                    self.assertEqual(source, owner)
                    self.assertIn(scope, reason)
        graph = self.graph()
        graph[":inbound:http"]["compileClasspath"] = [":core", ":json"]
        self.assertTrue(list(graph_errors(graph)))

    def test_missing_module_and_unclassified_module_do_not_pass(self):
        graph = self.graph()
        graph[":new"] = graph.pop(":inbound:watcher")
        self.assertEqual({":new", ":inbound:watcher"}, {module for module, _ in graph_errors(graph)})

    def test_public_jar_excludes_ports_and_policy_classes(self):
        public = ["prevue/application/service/Tabs.class", "prevue/domain/model/Board.class",
                  "prevue/common/Clock.class", "META-INF/core.kotlin_module"]
        self.assertEqual([], list(surface_errors(public)))
        for hidden in ["prevue/application/port/Renderer.class", "prevue/domain/policy/Policy.class"]:
            self.assertIn(hidden, next(surface_errors(public + [hidden])))
        self.assertTrue(list(surface_errors([])))

    def test_agent_imports_include_local_and_aliased_imports(self):
        for text in ["import sys, mcp.job as jobs", "from mcp import prevue_mcp", "from mcp.job import Job as J",
                     "from src import mcp", "from src.mcp import job", "import mcp"]:
            with self.subTest(text=text):
                self.assertEqual([2], list(agent_imports("def run():\n    " + text)))
        self.assertEqual([], list(agent_imports("from clients.agent import commands\nfrom launcher import seats\n"
                                                "import mcp_tools\nmessage = 'import mcp'")))
